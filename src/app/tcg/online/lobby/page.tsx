/**
 * Khela Hobe TCG — Online lobby: pick a 3-fighter team from the online
 * collection, join the ranked 1v1 queue, wait with elapsed time, leave
 * the queue, and enter the battle when matched. Reconnect: if the server
 * says a battle is already in progress, offer "Resume battle".
 *
 * Polling uses ONE guarded effect with cleanup — no leaked intervals.
 * 2v2/4v4 are shown honestly as "arriving next" (the server returns
 * `unsupported_mode` for them) and can never be joined from here.
 */
'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  elapsedSeconds,
  getCollection,
  getMatchmakingStatus,
  joinMatchmaking,
  leaveMatchmaking,
  validateTeam,
  type OnlineCardInstance,
} from '../../../../game/tcg/onlineApi';
import { useOnlineSession } from '../../../../game/tcg/onlineSession';
import { ApiErrorBox, AuthPanel, ModeBanner } from '../../../../components/tcg/OnlineShared';

type QueuePhase = 'idle' | 'waiting' | 'matched';

export default function OnlineLobbyPage() {
  const hydrate = useOnlineSession((s) => s.hydrate);
  const hydrated = useOnlineSession((s) => s.hydrated);
  const user = useOnlineSession((s) => s.user);
  const router = useRouter();

  const [collection, setCollection] = useState<OnlineCardInstance[]>([]);
  const [team, setTeam] = useState<string[]>([]);
  const [phase, setPhase] = useState<QueuePhase>('idle');
  const [battleId, setBattleId] = useState<string | null>(null);
  const [opponent, setOpponent] = useState<string | null>(null);
  const [joinedAt, setJoinedAt] = useState<string | null>(null);
  // Ticker clock for the waiting-time display; the displayed seconds are
  // derived during render from joinedAt + nowMs (no setState in effects,
  // and no Date.now() during render — 0 means "not ticking yet").
  const [nowMs, setNowMs] = useState(0);
  const waitSeconds = phase === 'waiting' && nowMs > 0 ? elapsedSeconds(joinedAt ?? undefined, nowMs) : 0;
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const pollInFlight = useRef(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Initial load: online collection + current queue/battle status.
  useEffect(() => {
    if (!hydrated || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const [col, status] = await Promise.all([getCollection(), getMatchmakingStatus()]);
        if (cancelled) return;
        setCollection(col.collection);
        if (status.status === 'waiting') {
          setPhase('waiting');
          setJoinedAt(status.joinedAt ?? null);
        } else if (status.status === 'matched' && status.battleId) {
          setPhase('matched');
          setBattleId(status.battleId);
        }
      } catch (e) {
        if (!cancelled) setError(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, user]);

  // Single guarded poller while waiting: every 2s, skip if a poll is
  // already in flight. Cleanup clears the interval on unmount/phase change.
  const pollStatus = useCallback(async () => {
    if (pollInFlight.current) return;
    pollInFlight.current = true;
    try {
      const status = await getMatchmakingStatus();
      if (status.status === 'matched' && status.battleId) {
        setPhase('matched');
        setBattleId(status.battleId);
      } else if (status.status === 'idle') {
        setPhase('idle');
        setJoinedAt(null);
      } else if (status.status === 'waiting') {
        setJoinedAt(status.joinedAt ?? null);
      }
    } catch (e) {
      setError(e);
    } finally {
      pollInFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (phase !== 'waiting') return;
    const t = setInterval(() => void pollStatus(), 2000);
    return () => clearInterval(t);
  }, [phase, pollStatus]);

  // Waiting-time ticker (display only), with cleanup.
  useEffect(() => {
    if (phase !== 'waiting') return;
    const t = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(t);
  }, [phase]);

  // Auto-enter the battle once matched.
  useEffect(() => {
    if (phase === 'matched' && battleId) {
      const t = setTimeout(() => router.push(`/tcg/online/battle/${battleId}`), 1200);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [phase, battleId, router]);

  if (!hydrated) return <p className="text-muted">Loading…</p>;
  if (!user) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-extrabold">Ranked 1v1 lobby</h1>
        <ModeBanner mode="online" />
        <AuthPanel />
      </div>
    );
  }
  if (loading) return <p className="text-muted">Loading…</p>;

  const validation = validateTeam(team, collection);
  const uniqueChars = [...new Map(collection.map((c) => [c.characterId, c])).values()];

  const togglePick = (instanceId: string) => {
    setTeam((t) =>
      t.includes(instanceId) ? t.filter((x) => x !== instanceId) : t.length >= 3 ? t : [...t, instanceId],
    );
  };

  const join = async () => {
    if (!validation.valid) {
      setError(new Error(validation.errors.join(' ')));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const res = await joinMatchmaking(team);
      if (res.matched && res.battleId) {
        setPhase('matched');
        setBattleId(res.battleId);
        setOpponent(res.opponent ?? null);
      } else {
        setPhase('waiting');
        setJoinedAt(new Date().toISOString());
      }
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const leave = async () => {
    setBusy(true);
    setError(null);
    try {
      await leaveMatchmaking();
      setPhase('idle');
      setJoinedAt(null);
      setBattleId(null);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Ranked 1v1 lobby</h1>
        <p className="mt-2 text-sm text-muted">
          Logged in as <span className="font-bold text-ink">{user.username}</span>. Elo matchmaking — the server
          pairs you with a nearby rating (±100, widening the longer someone waits). Winner snatches one card from the loser.
        </p>
        <div className="mt-3">
          <ModeBanner mode="online" />
        </div>
      </section>

      <ApiErrorBox error={error} />

      {phase === 'waiting' && (
        <div className="rounded-2xl border border-amber/40 bg-amber/10 p-5" role="status" aria-live="polite">
          <h2 className="font-display text-lg font-bold">Searching for an opponent…</h2>
          <p className="mt-1 text-sm text-muted">
            Waiting {waitSeconds}s in the ranked queue. The queue polls the server every 2 seconds — you can leave
            and come back; your place is kept while you wait.
          </p>
          <button
            onClick={leave}
            disabled={busy}
            className="mt-3 h-11 rounded-xl border border-line bg-bg px-5 text-sm font-bold disabled:opacity-40"
          >
            Leave queue
          </button>
        </div>
      )}

      {phase === 'matched' && battleId && (
        <div className="rounded-2xl border border-accent/50 bg-accent/10 p-5" role="status">
          <h2 className="font-display text-lg font-bold">Match found! 🎉</h2>
          <p className="mt-1 text-sm text-muted">
            {opponent ? `Your opponent is ${opponent}. ` : ''}Entering the battle…
          </p>
          <Link href={`/tcg/online/battle/${battleId}`} className="mt-3 inline-block h-11 rounded-xl bg-accent px-5 py-2.5 text-sm font-bold text-white">
            Enter battle now →
          </Link>
        </div>
      )}

      {phase === 'idle' && (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="font-display text-lg font-bold">Pick your team — 3 fighters</h2>
          <p className="mt-1 text-sm text-muted">
            Three distinct characters from your online collection. The first fighter (fastest) moves first.
          </p>
          {collection.length === 0 ? (
            <p className="mt-3 text-sm text-muted">
              No online cards yet — open your starter pack from the{' '}
              <Link href="/tcg/online/collection" className="font-bold text-accent underline">
                online collection
              </Link>
              .
            </p>
          ) : (
            <div className="mt-4 space-y-2">
              {uniqueChars.map((c) => {
                const copies = collection.filter((x) => x.characterId === c.characterId);
                const picked = copies.find((x) => team.includes(x.instanceId));
                return (
                  <button
                    key={c.characterId}
                    onClick={() => togglePick(copies[0].instanceId)}
                    aria-pressed={Boolean(picked)}
                    className={`flex w-full flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm ${
                      picked ? 'border-accent bg-accent/15 font-bold' : 'border-line bg-bg'
                    }`}
                  >
                    <span className="flex-1">
                      {c.name} <span className="font-normal text-muted">· {c.rarity} · {copies.length} cop{copies.length === 1 ? 'y' : 'ies'}</span>
                    </span>
                    <span className="text-xs text-muted tabular-nums">
                      {c.hp ?? '—'} HP · {c.attack ?? '—'} ATK · {c.defence ?? '—'} DEF · {c.speed ?? '—'} SPD
                    </span>
                    {picked && <span className="text-xs font-bold text-accent">Picked ✓</span>}
                  </button>
                );
              })}
            </div>
          )}
          {!validation.valid && team.length > 0 && (
            <p className="mt-2 text-xs text-muted">{validation.errors.join(' ')}</p>
          )}
          <button
            onClick={join}
            disabled={busy || !validation.valid}
            className="mt-4 h-12 w-full rounded-xl bg-accent text-sm font-bold text-white disabled:opacity-40 sm:w-auto sm:px-8"
          >
            {busy ? 'Joining…' : validation.valid ? 'Join ranked queue' : `Pick ${3 - team.length} more fighter(s)`}
          </button>
          <p className="mt-2 text-xs text-muted">
            Joining from this device only — a second player needs their own account and device to match with you.
          </p>
        </section>
      )}

      <section className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="font-display text-lg font-bold">2v2 — arriving next</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Team battles are not live on the server yet. When they arrive, each winner takes one card from their
            direct opponent. Not playable today — the server returns <code>unsupported_mode</code>.
          </p>
        </div>
        <div className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="font-display text-lg font-bold">4v4 — arriving next</h2>
          <p className="mt-1 text-sm leading-relaxed text-muted">
            Same story: planned, not built. The lobby only ever offers ranked 1v1 until the server supports more.
          </p>
        </div>
      </section>

      <p className="text-xs text-muted">
        If a match is in progress for your account, the <Link href="/tcg/online" className="font-bold text-accent underline">online hub</Link> offers
        “Resume battle” — the server always returns the stored battle state, so a refresh never loses the match.
      </p>
    </div>
  );
}
