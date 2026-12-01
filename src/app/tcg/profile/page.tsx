/**
 * Khela Hobe TCG — Profile. Coin balance + reward history, progression
 * (rating, wins/losses, battles), missions, and account controls.
 */
'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useTcgStore } from '../../../game/tcg/store';
import { todaysMissions, missionDef } from '../../../game/tcg/economy';
import { battleResultLine, getPublicProfile, onlineErrorMessage, type PublicProfile } from '../../../game/tcg/onlineApi';
import { useOnlineSession } from '../../../game/tcg/onlineSession';

export default function ProfilePage() {
  const data = useTcgStore((s) => s.data);
  const claimMissionReward = useTcgStore((s) => s.claimMissionReward);
  const resetAll = useTcgStore((s) => s.resetAll);
  const [confirmReset, setConfirmReset] = useState(false);
  const hydrateOnline = useOnlineSession((s) => s.hydrate);
  const onlineUser = useOnlineSession((s) => s.user);
  const [onlineProfile, setOnlineProfile] = useState<PublicProfile | null>(null);
  const [onlineError, setOnlineError] = useState<string | null>(null);

  useEffect(() => {
    hydrateOnline();
  }, [hydrateOnline]);

  useEffect(() => {
    if (!onlineUser) return;
    let cancelled = false;
    getPublicProfile(onlineUser.username)
      .then((p) => {
        if (!cancelled) setOnlineProfile(p);
      })
      .catch((e) => {
        if (!cancelled) setOnlineError(onlineErrorMessage(e));
      });
    return () => {
      cancelled = true;
    };
  }, [onlineUser]);

  if (!data) return <p className="text-muted">Loading…</p>;

  const missions = todaysMissions(data);
  const unique = new Set(data.card_instances.map((c) => c.cardId)).size;
  const wins = data.battles.filter((b) => b.result === 'win').length;

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Profile</h1>
        <p className="mt-2 text-sm text-muted">
          Player since {data.user.createdAt.slice(0, 10)} · login streak {data.user.loginStreak} day(s)
        </p>
      </section>

      <section className="rounded-2xl border border-accent/50 bg-accent/10 p-5">
        <h2 className="font-display text-lg font-bold">Online profile</h2>
        {onlineUser ? (
          onlineProfile ? (
            <>
              <p className="mt-1 text-sm text-muted">
                {onlineProfile.username} · rating {onlineProfile.rating} · {onlineProfile.wins}W –{' '}
                {onlineProfile.losses}L
                {onlineProfile.winRate !== null && ` · win rate ${onlineProfile.winRate}%`} · online collection{' '}
                {onlineProfile.collectionSize} cards. Synced from the server, not this device.
              </p>
              {onlineProfile.battles.length > 0 && (
                <ul className="mt-3 space-y-1 text-sm">
                  {onlineProfile.battles.map((b) => {
                    const line =
                      b.opponent && (b.result === 'win' || b.result === 'loss')
                        ? battleResultLine(
                            b.result === 'win' ? onlineProfile.username : b.opponent,
                            b.result === 'win' ? b.opponent : onlineProfile.username,
                          )
                        : null;
                    return (
                      <li key={b.battleId} className="flex flex-wrap gap-2">
                        <span className={b.result === 'win' ? 'font-bold text-amber' : 'text-muted'}>
                          {line ?? (b.result === 'win' ? 'Win' : b.result)}
                        </span>
                        <span className="text-muted">
                          {b.mode} · {b.playedAt.slice(0, 10)}
                        </span>
                        <Link href={`/tcg/online/battle/${b.battleId}`} className="font-bold text-accent underline">
                          View
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-3 flex flex-wrap gap-2">
                <Link href="/tcg/online" className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
                  Online hub
                </Link>
                <Link href="/tcg/online/rankings" className="rounded-xl border border-line bg-bg px-4 py-2.5 text-sm font-bold">
                  Ranked ladder
                </Link>
              </div>
            </>
          ) : (
            <p className="mt-1 text-sm text-muted">
              {onlineError ?? `Loading ${onlineUser.username}'s server profile…`}
            </p>
          )
        ) : (
          <p className="mt-1 text-sm text-muted">
            Not logged in online.{' '}
            <Link href="/tcg/online" className="font-bold text-accent underline">
              Log in or register →
            </Link>
          </p>
        )}
      </section>

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ['Coins', String(data.user.coins)],
          ['Collection', `${unique}/60`],
          ['Battles won', `${wins}/${data.battles.length}`],
          ['Ranked rating', String(data.ratings.rating)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-line bg-surface p-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{label}</div>
            <div className="mt-1 font-display text-xl font-extrabold tabular-nums">{value}</div>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Missions &amp; progression</h2>
        <ul className="mt-3 space-y-2">
          {missions.map((m) => {
            const def = missionDef(m.missionId);
            const done = m.progress >= m.target;
            return (
              <li key={m.missionId} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1">
                  {def?.label} — {m.progress}/{m.target} ({m.period})
                </span>
                <span className="text-amber">+{def?.reward} 🪙</span>
                {done && !m.claimed && (
                  <button onClick={() => claimMissionReward(m.missionId)} className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white">
                    Claim
                  </button>
                )}
                {m.claimed && <span className="text-xs font-bold text-muted">Claimed</span>}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-muted">
          Ranked record (local ladder): {data.ratings.wins}W – {data.ratings.losses}L. Weekly challenge: win 5 battles
          for +300 coins.
        </p>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Reward &amp; coin history</h2>
        {data.transactions.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No transactions yet.</p>
        ) : (
          <ul className="mt-2 max-h-80 space-y-1 overflow-y-auto text-sm">
            {data.transactions.slice(0, 50).map((tx) => (
              <li key={tx.txId} className="flex flex-wrap justify-between gap-2 border-b border-line/60 pb-1">
                <span className="text-muted">
                  {tx.note} <span className="text-xs">· {tx.at.slice(0, 10)}</span>
                </span>
                <span className={`font-bold tabular-nums ${tx.amount >= 0 ? 'text-amber' : 'text-danger'}`}>
                  {tx.amount >= 0 ? '+' : ''}{tx.amount} 🪙
                </span>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Your cards at a glance</h2>
        <p className="mt-1 text-sm text-muted">
          {data.card_instances.length} copies across {unique} unique cards. Rarest owned:{' '}
          {data.card_instances.some((c) => c.rarity === 'Mythic')
            ? 'Mythic'
            : data.card_instances.some((c) => c.rarity === 'Legendary')
              ? 'Legendary'
              : data.card_instances.some((c) => c.rarity === 'Epic')
                ? 'Epic'
                : 'Rare'}
          .
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/tcg/collection" className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
            View collection
          </Link>
          <Link href="/tcg/dev" className="rounded-xl border border-line bg-bg px-4 py-2.5 text-sm font-bold">
            Dev panel
          </Link>
        </div>
      </section>

      <section className="rounded-2xl border border-danger/40 bg-danger/5 p-5">
        <h2 className="font-display text-lg font-bold text-danger">Danger zone</h2>
        <p className="mt-1 text-sm text-muted">
          Reset wipes your TCG save on this device (cards, coins, decks, rating) and grants a fresh starter pack and deck.
        </p>
        {confirmReset ? (
          <div className="mt-3 flex gap-2">
            <button onClick={resetAll} className="h-11 rounded-xl bg-danger px-5 text-sm font-bold text-white">
              Yes, reset everything
            </button>
            <button onClick={() => setConfirmReset(false)} className="h-11 rounded-xl border border-line px-5 text-sm font-bold">
              Cancel
            </button>
          </div>
        ) : (
          <button onClick={() => setConfirmReset(true)} className="mt-3 h-11 rounded-xl border border-danger px-5 text-sm font-bold text-danger">
            Reset TCG save
          </button>
        )}
      </section>
    </div>
  );
}
