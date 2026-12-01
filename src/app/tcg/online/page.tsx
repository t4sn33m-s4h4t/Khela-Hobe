/**
 * Khela Hobe TCG — Online hub. Account, server profile snapshot, daily
 * login + missions (server-side), resume an in-progress battle, and
 * links into the lobby, rankings and online collection.
 */
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  claimDailyLogin,
  claimMission,
  getMatchmakingStatus,
  getMe,
  getMissions,
  type MeResult,
  type OnlineMission,
} from '../../../game/tcg/onlineApi';
import { useOnlineSession } from '../../../game/tcg/onlineSession';
import { ApiErrorBox, AuthPanel, ModeBanner } from '../../../components/tcg/OnlineShared';

export default function OnlineHubPage() {
  const hydrate = useOnlineSession((s) => s.hydrate);
  const hydrated = useOnlineSession((s) => s.hydrated);
  const user = useOnlineSession((s) => s.user);
  const logout = useOnlineSession((s) => s.logout);
  const router = useRouter();
  const [me, setMe] = useState<MeResult | null>(null);
  const [missions, setMissions] = useState<OnlineMission[]>([]);
  const [resumeBattleId, setResumeBattleId] = useState<string | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    if (!hydrated || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const [meRes, missionRes, status] = await Promise.all([
          getMe(),
          getMissions(),
          getMatchmakingStatus(),
        ]);
        if (cancelled) return;
        setMe(meRes);
        setMissions(missionRes);
        if (status.status === 'matched' && status.battleId) setResumeBattleId(status.battleId);
      } catch (e) {
        if (!cancelled) setError(e);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, user]);

  if (!hydrated) return <p className="text-muted">Loading…</p>;

  const doDailyLogin = async () => {
    setBusy(true);
    setError(null);
    try {
      const res = await claimDailyLogin();
      setNotice(
        res.alreadyClaimed
          ? 'Daily login already claimed today.'
          : `Daily login claimed: +${res.granted} coins (streak ${res.streak} day(s)).`,
      );
      const fresh = await getMe();
      setMe(fresh);
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  const doClaimMission = async (missionId: string) => {
    setBusy(true);
    setError(null);
    try {
      const res = await claimMission(missionId);
      setNotice(`Mission claimed: +${res.granted} coins.`);
      setMissions(await getMissions());
      setMe(await getMe());
    } catch (e) {
      setError(e);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Play Online</h1>
        <p className="mt-2 text-sm text-muted">
          Ranked 1v1 against real players. Winner takes one card from the loser — a permanent, server-side transfer.
          2v2 and 4v4 are arriving next and are not playable yet.
        </p>
        <div className="mt-3">
          <ModeBanner mode="online" />
        </div>
      </section>

      {!user ? (
        <AuthPanel />
      ) : (
        <>
          {resumeBattleId && (
            <div className="rounded-2xl border border-amber/40 bg-amber/10 p-5" role="status">
              <h2 className="font-display text-lg font-bold">You have a battle in progress</h2>
              <p className="mt-1 text-sm text-muted">Your ranked match is still live on the server. Jump back in.</p>
              <button
                onClick={() => router.push(`/tcg/online/battle/${resumeBattleId}`)}
                className="mt-3 h-11 rounded-xl bg-accent px-5 text-sm font-bold text-white"
              >
                Resume battle →
              </button>
            </div>
          )}

          <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            {[
              ['Coins (online)', String(me?.user.coins ?? user.coins)],
              ['Online rating', String(me?.rating ?? '—')],
              ['Ranked record', me ? `${me.wins}W – ${me.losses}L` : '—'],
              ['Online collection', me ? `${me.collectionSize} cards` : '—'],
            ].map(([label, value]) => (
              <div key={label} className="rounded-2xl border border-line bg-surface p-4">
                <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{label}</div>
                <div className="mt-1 font-display text-xl font-extrabold tabular-nums">{value}</div>
              </div>
            ))}
          </section>

          {notice && (
            <p className="rounded-xl bg-accent/15 p-3 text-sm font-semibold" role="status">
              {notice}
            </p>
          )}
          <ApiErrorBox error={error} />

          <section className="grid gap-3 sm:grid-cols-2">
            <Link href="/tcg/online/lobby" className="rounded-2xl border border-accent/50 bg-accent/10 p-5 transition hover:border-accent">
              <h2 className="font-display text-lg font-bold">Ranked 1v1 lobby →</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Pick 3 fighters from your online collection and join the queue. Elo matchmaking, winner snatches a card.
              </p>
            </Link>
            <Link href="/tcg/online/rankings" className="rounded-2xl border border-line bg-surface p-5 transition hover:border-accent">
              <h2 className="font-display text-lg font-bold">Ranked ladder →</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">Live leaderboard from the server — 1v1 only for now.</p>
            </Link>
            <Link href="/tcg/online/collection" className="rounded-2xl border border-line bg-surface p-5 transition hover:border-accent">
              <h2 className="font-display text-lg font-bold">Online collection &amp; packs →</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Open packs with your online coins, browse your server collection, build 20-card decks.
              </p>
            </Link>
            <div className="rounded-2xl border border-line bg-surface p-5">
              <h2 className="font-display text-lg font-bold">2v2 / 4v4 — arriving next</h2>
              <p className="mt-1 text-sm leading-relaxed text-muted">
                Team modes are not live on the server yet. The server returns <code>unsupported_mode</code> for them,
                so they are shown here honestly as coming soon — never faked.
              </p>
            </div>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h2 className="font-display text-lg font-bold">Daily login (online)</h2>
              <button
                onClick={doDailyLogin}
                disabled={busy}
                className="h-11 rounded-xl bg-accent px-5 text-sm font-bold text-white disabled:opacity-40"
              >
                Claim daily login
              </button>
            </div>
            <p className="mt-1 text-sm text-muted">100 coins + 10 per streak day (max +50). Once per day, tracked server-side.</p>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-bold">Missions (online)</h2>
            {missions.length === 0 ? (
              <p className="mt-1 text-sm text-muted">No missions loaded yet.</p>
            ) : (
              <ul className="mt-3 space-y-2">
                {missions.map((m) => {
                  const done = m.progress >= m.target;
                  return (
                    <li key={m.missionId} className="flex flex-wrap items-center gap-2 text-sm">
                      <span className="flex-1">
                        {m.label} — {m.progress}/{m.target} ({m.period})
                      </span>
                      <span className="text-amber">+{m.reward} 🪙</span>
                      {done && !m.claimed && (
                        <button
                          onClick={() => doClaimMission(m.missionId)}
                          disabled={busy}
                          className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
                        >
                          Claim
                        </button>
                      )}
                      {m.claimed && <span className="text-xs font-bold text-muted">Claimed</span>}
                    </li>
                  );
                })}
              </ul>
            )}
            <p className="mt-3 text-xs text-muted">Mission rewards are capped at 200 coins/day on the server.</p>
          </section>

          <section className="rounded-2xl border border-line bg-surface p-5">
            <h2 className="font-display text-lg font-bold">Account</h2>
            <p className="mt-1 text-sm text-muted">
              Logged in as <span className="font-bold text-ink">{user.username}</span> · online player since{' '}
              {user.createdAt.slice(0, 10)} · login streak {user.loginStreak} day(s).
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <Link href="/tcg/profile" className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
                View full online profile
              </Link>
              <button
                onClick={async () => {
                  await logout();
                  setMe(null);
                  setMissions([]);
                  setResumeBattleId(null);
                }}
                className="rounded-xl border border-line bg-bg px-4 py-2.5 text-sm font-bold"
              >
                Log out
              </button>
            </div>
          </section>
        </>
      )}
    </div>
  );
}
