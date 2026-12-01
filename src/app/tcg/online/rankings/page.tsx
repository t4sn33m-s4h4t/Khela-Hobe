/**
 * Khela Hobe TCG — Ranked ladder (online). Served from GET /rankings
 * (1v1 only for now — the server has no other live mode). Public: no
 * login needed to view. Your own row is highlighted when logged in.
 */
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { getRankings, type RankingRow } from '../../../../game/tcg/onlineApi';
import { useOnlineSession } from '../../../../game/tcg/onlineSession';
import { ApiErrorBox, ModeBanner } from '../../../../components/tcg/OnlineShared';

export default function OnlineRankingsPage() {
  const hydrate = useOnlineSession((s) => s.hydrate);
  const user = useOnlineSession((s) => s.user);
  const [rows, setRows] = useState<RankingRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const res = await getRankings('1v1', 50);
        if (!cancelled) setRows(res.rankings);
      } catch (e) {
        if (!cancelled) setError(e);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Ranked ladder — 1v1</h1>
        <p className="mt-2 text-sm text-muted">
          Live from the server. Elo (K=24): beating a higher-rated player gains more. Only 1v1 is ranked today.
        </p>
        <div className="mt-3">
          <ModeBanner mode="online" />
        </div>
      </section>

      <ApiErrorBox error={error} />

      {loading ? (
        <p className="text-muted">Loading the ladder…</p>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-line bg-surface p-5">
          <p className="text-sm text-muted">
            No ranked battles yet — be the first on the ladder.
          </p>
          <Link href="/tcg/online/lobby" className="mt-3 inline-block rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
            Join the queue →
          </Link>
        </div>
      ) : (
        <section className="overflow-x-auto rounded-2xl border border-line bg-surface">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs uppercase tracking-wide text-muted">
                <th className="px-4 py-3">#</th>
                <th className="px-4 py-3">Player</th>
                <th className="px-4 py-3">Rating</th>
                <th className="px-4 py-3">W</th>
                <th className="px-4 py-3">L</th>
                <th className="px-4 py-3">Win %</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const total = r.wins + r.losses;
                const isMe = user?.username === r.username;
                return (
                  <tr key={r.userId} className={`border-b border-line/60 ${isMe ? 'bg-accent/15 font-bold' : ''}`}>
                    <td className="px-4 py-2 tabular-nums">{r.rank}</td>
                    <td className="px-4 py-2">
                      {r.username}
                      {isMe && <span className="ml-2 text-xs font-bold uppercase text-accent">You</span>}
                    </td>
                    <td className="px-4 py-2 tabular-nums">{r.rating}</td>
                    <td className="px-4 py-2 tabular-nums">{r.wins}</td>
                    <td className="px-4 py-2 tabular-nums">{r.losses}</td>
                    <td className="px-4 py-2 tabular-nums">
                      {total > 0 ? `${Math.round((r.wins / total) * 100)}%` : '—'}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </section>
      )}

      <p className="text-xs text-muted">
        2v2 and 4v4 ladders do not exist yet — the server returns <code>unsupported_mode</code> for those modes.
      </p>
    </div>
  );
}
