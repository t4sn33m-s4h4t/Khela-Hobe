import { useEffect, useRef, useState } from 'react';
import { useGameStore } from '../game/store';
import { parseRoomCode, roomLink } from '../game/net';
import { TeamPickScreen } from './TeamPickScreen';
import { IconCopy, IconUsers } from './icons';

/**
 * Online multiplayer setup: create a room (host) or join one by code or
 * share link. The lobby shows who has joined; in team mode the teams are
 * picked in seating order before the host starts the game.
 */
export function LobbyScreen() {
  const room = useGameStore((s) => s.room);
  const settings = useGameStore((s) => s.settings);
  const setSettings = useGameStore((s) => s.setSettings);
  const createRoom = useGameStore((s) => s.createRoom);
  const joinRoom = useGameStore((s) => s.joinRoom);
  const leaveRoom = useGameStore((s) => s.leaveRoom);
  const lobbyPickTeam = useGameStore((s) => s.lobbyPickTeam);
  const startLobbyGame = useGameStore((s) => s.startLobbyGame);
  const setUi = useGameStore((s) => s.setUi);

  const [name, setName] = useState(settings.displayName);
  const [teamMode, setTeamMode] = useState(settings.teamMode);
  const [codeInput, setCodeInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const autoJoined = useRef(false);

  // A shared link (?room=KH-XXXX) auto-fills the code and joins.
  useEffect(() => {
    if (autoJoined.current) return;
    if (typeof window === 'undefined') return;
    const params = new URLSearchParams(window.location.search);
    const raw = params.get('room');
    if (!raw) return;
    const clean = parseRoomCode(raw);
    if (!clean) return;
    autoJoined.current = true;
    setCodeInput(clean);
    setBusy(true);
    joinRoom(clean, settings.displayName).finally(() => setBusy(false));
    // Run once on mount — the display name is read from settings at that point.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const saveName = (value: string) => {
    setName(value);
    setSettings({ displayName: value.trim() || 'You' });
  };

  const copyLink = async () => {
    if (!room) return;
    try {
      await navigator.clipboard.writeText(roomLink(room.code));
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — the link is shown in full below.
    }
  };

  const doCreate = async () => {
    setBusy(true);
    await createRoom(name.trim() || 'You', teamMode);
    setBusy(false);
  };

  const doJoin = async () => {
    const clean = parseRoomCode(codeInput);
    if (!clean) return;
    setBusy(true);
    await joinRoom(clean, name.trim() || 'You');
    setBusy(false);
  };

  const isHost = room?.mode === 'host';
  const allPicked =
    !room?.lobby.teamMode || room.lobby.teamPicks.every((p) => p !== null);
  const canStart = isHost && room.lobby.players.length >= 2 && allPicked;

  if (room) {
    return (
      <div className="w-full rounded-2xl border border-line bg-surface p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <IconUsers />
          <h2 className="font-display text-lg font-extrabold text-ink">
            Room {room.code}
          </h2>
          <span
            className={`ml-auto rounded-full px-2.5 py-1 text-[11px] font-bold uppercase tracking-wide ${
              room.connected ? 'bg-accent/20 text-accent' : 'bg-amber/20 text-amber'
            }`}
          >
            {room.connected ? 'Connected' : 'Connecting…'}
          </span>
        </div>

        <p className="mt-2 text-sm text-muted">
          Share this link with your friends — opening it joins the room:
        </p>
        <div className="mt-2 flex items-center gap-2">
          <code className="min-w-0 flex-1 truncate rounded-xl border border-line bg-ink/[0.04] px-3 py-2.5 text-[13px] text-ink">
            {roomLink(room.code)}
          </code>
          <button
            onClick={copyLink}
            className="flex h-11 shrink-0 items-center gap-2 rounded-xl border border-line px-4 text-sm font-bold text-ink/85 transition hover:bg-ink/5"
          >
            <IconCopy /> {copied ? 'Copied!' : 'Copy link'}
          </button>
        </div>

        {room.error && (
          <p className="mt-3 rounded-xl bg-danger/10 px-3 py-2 text-sm font-semibold text-danger">
            {room.error}
          </p>
        )}

        <h3 className="mt-5 text-xs font-bold uppercase tracking-[0.15em] text-muted">
          Players ({room.lobby.players.length}/10)
        </h3>
        <ul className="mt-2 space-y-1.5">
          {room.lobby.players.map((p) => (
            <li
              key={p.peerId}
              className="flex items-center gap-2 rounded-xl border border-line bg-ink/[0.03] px-3 py-2 text-sm text-ink"
            >
              <span className="font-bold">{p.name}</span>
              {p.seat === 0 && (
                <span className="rounded-full bg-amber/20 px-2 py-0.5 text-[10px] font-bold uppercase text-amber">
                  Host
                </span>
              )}
              {p.seat === room.mySeat && (
                <span className="rounded-full bg-accent/20 px-2 py-0.5 text-[10px] font-bold uppercase text-accent">
                  You
                </span>
              )}
              {room.lobby.teamMode && room.lobby.teamPicks[p.seat] && (
                <span className="ml-auto text-xs font-semibold text-muted">
                  Team {room.lobby.teamPicks[p.seat]}
                </span>
              )}
            </li>
          ))}
          {room.lobby.players.length === 0 && (
            <li className="text-sm text-muted">Waiting for players to join…</li>
          )}
        </ul>

        {room.lobby.teamMode && (
          <div className="mt-5">
            <h3 className="mb-2 text-xs font-bold uppercase tracking-[0.15em] text-muted">
              Pick your teams
            </h3>
            <TeamPickScreen
              picks={room.lobby.teamPicks}
              playerNames={room.lobby.players.map((p) => p.name)}
              mySeat={room.mySeat}
              onPick={lobbyPickTeam}
            />
          </div>
        )}

        <div className="mt-5 flex flex-col gap-2 sm:flex-row">
          {isHost ? (
            <button
              onClick={startLobbyGame}
              disabled={!canStart}
              className="h-14 flex-1 rounded-2xl bg-accent font-display text-lg font-extrabold text-ink shadow-[0_8px_30px_rgba(124,92,255,0.45)] transition hover:bg-[#6A4DF0] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {room.lobby.players.length < 2
                ? 'Waiting for at least 2 players…'
                : !allPicked
                  ? 'Waiting for everyone to pick a team…'
                  : 'Start the game'}
            </button>
          ) : (
            <p className="flex h-14 flex-1 items-center justify-center rounded-2xl border border-line text-sm font-semibold text-muted">
              Waiting for the host to start the game…
            </p>
          )}
          <button
            onClick={leaveRoom}
            className="h-14 rounded-2xl border border-line px-5 text-sm font-bold text-ink/85 transition hover:bg-ink/5"
          >
            Leave room
          </button>
        </div>

        <button
          onClick={() => setUi({ showRules: true })}
          className="mt-3 w-full text-center text-xs font-semibold text-muted underline hover:text-ink"
        >
          How to play
        </button>
      </div>
    );
  }

  return (
    <div className="w-full rounded-2xl border border-line bg-surface p-5 sm:p-6">
      <label className="text-xs font-bold uppercase tracking-[0.15em] text-muted">
        Your name
      </label>
      <input
        value={name}
        onChange={(e) => saveName(e.target.value)}
        maxLength={24}
        placeholder="Your name"
        className="mt-2 h-12 w-full rounded-xl border border-line bg-ink/[0.04] px-3 text-sm text-ink placeholder:text-ink/40 focus:outline-2 focus:outline-accent"
      />

      <label className="mt-5 flex cursor-pointer items-center gap-3">
        <input
          type="checkbox"
          checked={teamMode}
          onChange={(e) => {
            setTeamMode(e.target.checked);
            setSettings({ teamMode: e.target.checked });
          }}
          className="h-5 w-5 accent-[#7C5CFF]"
        />
        <span className="text-sm font-semibold text-ink">
          Team mode — play as one of 10 teams of 6 politicians
        </span>
      </label>

      <div className="mt-5 grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-ink/[0.03] p-4">
          <h3 className="font-display text-base font-extrabold text-ink">Create a room</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            You host. Share the link, friends join, you start when 2–10 players are in.
          </p>
          <button
            onClick={doCreate}
            disabled={busy}
            className="mt-3 h-12 w-full rounded-xl bg-accent text-sm font-bold text-ink transition hover:bg-[#6A4DF0] disabled:opacity-50"
          >
            {busy ? 'Creating…' : 'Create room'}
          </button>
        </div>
        <div className="rounded-2xl border border-line bg-ink/[0.03] p-4">
          <h3 className="font-display text-base font-extrabold text-ink">Join a room</h3>
          <p className="mt-1 text-xs leading-relaxed text-muted">
            Paste the room code (KH-XXXX) or the full share link.
          </p>
          <input
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            placeholder="KH-XXXX"
            maxLength={32}
            className="mt-3 h-12 w-full rounded-xl border border-line bg-ink/[0.04] px-3 text-sm font-bold uppercase tracking-widest text-ink placeholder:text-ink/40 focus:outline-2 focus:outline-accent"
          />
          <button
            onClick={doJoin}
            disabled={busy || !parseRoomCode(codeInput)}
            className="mt-3 h-12 w-full rounded-xl border border-accent bg-accent/15 text-sm font-bold text-ink transition hover:bg-accent/25 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {busy ? 'Joining…' : 'Join room'}
          </button>
        </div>
      </div>

      <p className="mt-4 text-center text-xs leading-relaxed text-muted">
        Online play uses PeerJS with the free public PeerServer cloud — no
        account needed. The host owns the game state and shares it with
        everyone in the room.
      </p>
    </div>
  );
}
