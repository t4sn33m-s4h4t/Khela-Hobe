import { useState } from 'react';
import { useGameStore } from '../game/store';
import { getCard } from '../game/cards';
import { BOT_NAMES } from '../game/engine';
import { pickTeam, nextPicker } from '../game/teams';
import { sfx } from '../game/sound';
import type { Difficulty } from '../game/engine';
import { IconBook, IconGrid, IconTrophy } from './icons';
import { TeamPickScreen } from './TeamPickScreen';
import { LobbyScreen } from './LobbyScreen';

/** Setup / home screen: mode, player count, difficulty, team mode, start. */
export function SetupScreen() {
  const settings = useGameStore((s) => s.settings);
  const setSettings = useGameStore((s) => s.setSettings);
  const stats = useGameStore((s) => s.stats);
  const startGame = useGameStore((s) => s.startGame);
  const setUi = useGameStore((s) => s.setUi);
  // A shared link (?room=KH-XXXX) opens the online mode.
  const [mode, setMode] = useState<'bots' | 'online'>(() =>
    typeof window !== 'undefined' && new URLSearchParams(window.location.search).get('room')
      ? 'online'
      : 'bots',
  );
  const [playerCount, setPlayerCount] = useState(settings.playerCount);
  const [difficulty, setDifficulty] = useState<Difficulty>(settings.difficulty);
  const [teamMode, setTeamMode] = useState(settings.teamMode);
  // Team picking (bot mode): one pick per seat, in order. The human picks
  // first; the bots pick for themselves (see TeamPickScreen).
  const [picking, setPicking] = useState(false);
  const [picks, setPicks] = useState<(string | null)[]>([]);

  const favCard = stats.favouriteCardId ? getCard(stats.favouriteCardId) : null;
  const botNames = ['You', ...BOT_NAMES.slice(0, playerCount - 1)];
  const allPicked = picking && nextPicker(picks) === null;

  const start = () => {
    sfx.init();
    sfx.click();
    setSettings({ playerCount, difficulty, teamMode });
    if (teamMode && !picking) {
      setPicks(Array.from({ length: playerCount }, () => null));
      setPicking(true);
      return;
    }
    startGame(playerCount, difficulty, teamMode ? { teamPicks: picks } : undefined);
  };

  const recordPick = (teamId: string) => {
    setPicks((prev) => {
      const picker = nextPicker(prev);
      if (picker === null) return prev;
      return pickTeam(prev, picker, teamId) ?? prev;
    });
  };

  return (
    <main className="mx-auto flex w-full max-w-[720px] flex-col items-center px-4 pb-10 pt-8 sm:pt-14">
      <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-accent font-display text-2xl font-extrabold text-ink shadow-[0_0_36px_rgba(124,92,255,0.5)]">
        KH
      </div>
      <h1 className="mt-4 text-center font-display text-4xl font-extrabold tracking-tight text-ink sm:text-5xl">
        KHELA HOBE
      </h1>
      <p className="mt-2 max-w-[520px] text-center text-[15px] leading-relaxed text-muted">
        The Bangladesh politics card game. Play a politician, win the duel,
        take the round — and let the vote decide who is the most powerful.
      </p>

      {/* mode toggle */}
      <div className="mt-6 grid w-full grid-cols-2 gap-2" role="group" aria-label="Game mode">
        <button
          onClick={() => setMode('bots')}
          className={`h-12 rounded-xl border text-sm font-bold transition ${
            mode === 'bots'
              ? 'border-accent bg-accent/20 text-ink'
              : 'border-line bg-ink/[0.03] text-muted hover:bg-ink/[0.06]'
          }`}
        >
          Play vs bots
        </button>
        <button
          onClick={() => setMode('online')}
          className={`h-12 rounded-xl border text-sm font-bold transition ${
            mode === 'online'
              ? 'border-accent bg-accent/20 text-ink'
              : 'border-line bg-ink/[0.03] text-muted hover:bg-ink/[0.06]'
          }`}
        >
          Play with friends (online)
        </button>
      </div>

      {mode === 'online' ? (
        <div className="mt-4 w-full">
          <LobbyScreen />
        </div>
      ) : picking ? (
        <div className="mt-4 w-full rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <TeamPickScreen
            picks={picks}
            playerNames={botNames}
            mySeat={0}
            onPick={recordPick}
            autoPickBots
          />
          <div className="mt-5 flex flex-col gap-2 sm:flex-row">
            <button
              onClick={start}
              disabled={!allPicked}
              className="h-14 flex-1 rounded-2xl bg-accent font-display text-lg font-extrabold text-ink shadow-[0_8px_30px_rgba(124,92,255,0.45)] transition hover:bg-[#6A4DF0] active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
            >
              {allPicked ? 'Start the team game' : 'Pick your team to continue'}
            </button>
            <button
              onClick={() => setPicking(false)}
              className="h-14 rounded-2xl border border-line px-5 text-sm font-bold text-ink/85 transition hover:bg-ink/5"
            >
              Back
            </button>
          </div>
        </div>
      ) : (
        <div className="mt-4 w-full rounded-2xl border border-line bg-surface p-5 sm:p-6">
          <label className="text-xs font-bold uppercase tracking-[0.15em] text-muted">
            Players (2–10)
          </label>
          <div className="mt-2 flex items-center justify-center gap-4">
            <button
              onClick={() => setPlayerCount(Math.max(2, playerCount - 1))}
              disabled={playerCount <= 2}
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-line text-xl font-bold text-ink transition hover:bg-ink/10 disabled:opacity-30"
              aria-label="Fewer players"
            >
              −
            </button>
            <span className="w-16 text-center font-display text-4xl font-extrabold tabular-nums text-ink">
              {playerCount}
            </span>
            <button
              onClick={() => setPlayerCount(Math.min(10, playerCount + 1))}
              disabled={playerCount >= 10}
              className="flex h-12 w-12 items-center justify-center rounded-xl border border-line text-xl font-bold text-ink transition hover:bg-ink/10 disabled:opacity-30"
              aria-label="More players"
            >
              +
            </button>
          </div>
          <p className="mt-1 text-center text-xs text-muted">
            You + {playerCount - 1} computer player{playerCount - 1 === 1 ? '' : 's'} · 6 cards each · 6 rounds
          </p>

          <label className="mt-6 block text-xs font-bold uppercase tracking-[0.15em] text-muted">
            Bot difficulty
          </label>
          <div className="mt-2 grid grid-cols-3 gap-2" role="group" aria-label="Bot difficulty">
            {(['easy', 'normal', 'hard'] as Difficulty[]).map((d) => (
              <button
                key={d}
                onClick={() => setDifficulty(d)}
                className={`h-12 rounded-xl border text-sm font-bold capitalize transition ${
                  difficulty === d
                    ? 'border-accent bg-accent/20 text-ink'
                    : 'border-line bg-ink/[0.03] text-muted hover:bg-ink/[0.06]'
                }`}
              >
                {d}
              </button>
            ))}
          </div>

          <label className="mt-6 flex cursor-pointer items-center gap-3">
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

          <button
            onClick={start}
            className="mt-6 h-14 w-full rounded-2xl bg-accent font-display text-lg font-extrabold text-ink shadow-[0_8px_30px_rgba(124,92,255,0.45)] transition hover:bg-[#6A4DF0] active:scale-[0.99]"
          >
            {teamMode ? 'Pick your team' : 'Start the game'}
          </button>

          <div className="mt-3 grid grid-cols-2 gap-2">
            <button
              onClick={() => setUi({ showRules: true })}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold text-ink/85 hover:bg-ink/5"
            >
              <IconBook /> How to play
            </button>
            <button
              onClick={() => setUi({ showCollection: true })}
              className="flex h-12 items-center justify-center gap-2 rounded-xl border border-line text-sm font-semibold text-ink/85 hover:bg-ink/5"
            >
              <IconGrid /> Browse 60 cards
            </button>
          </div>

          <a
            href="/tcg"
            className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-amber/50 bg-amber/10 text-sm font-bold text-amber hover:bg-amber/15"
          >
            🃏 Play the TCG — collect packs, build a deck, battle bots
          </a>
        </div>
      )}

      {/* stats footer */}
      <div className="mt-5 flex w-full flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-muted">
        <span className="flex items-center gap-1.5">
          <IconTrophy /> {stats.gamesPlayed} game{stats.gamesPlayed === 1 ? '' : 's'} played · {stats.wins} won
        </span>
        <span>{stats.roundsWon} rounds won</span>
        {favCard && <span>Favourite card: {favCard.name}</span>}
      </div>

      <p className="mt-8 max-w-[560px] text-center text-xs leading-relaxed text-ink/40">
        A work of satire. The cards are real photos and illustrated portraits
        of public figures for a game of opinion — no stats, no claims, just the
        vote. The humour is about slogans, speeches and election drama, never
        about real wrongdoing. Played for fun, never for money. Photo credits
        are in the card collection.
      </p>
    </main>
  );
}
