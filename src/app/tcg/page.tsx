/**
 * Khela Hobe TCG — home. Starter status, quick actions, daily login,
 * missions, and the Phase 4 roadmap notice (online ranked with
 * card-snatching arrives in the next phase).
 */
'use client';

import Link from 'next/link';
import { useTcgStore } from '../../game/tcg/store';
import { useOnlineSession } from '../../game/tcg/onlineSession';
import { todaysMissions, missionDef } from '../../game/tcg/economy';
import { ECONOMY } from '../../game/tcg/config';

export default function TcgHome() {
  const data = useTcgStore((s) => s.data);
  const onlineUser = useOnlineSession((s) => s.user);
  const loginReward = useTcgStore((s) => s.loginReward);
  const claimMissionReward = useTcgStore((s) => s.claimMissionReward);
  const openFreeStarterPack = useTcgStore((s) => s.openFreeStarterPack);
  const lastPack = useTcgStore((s) => s.lastPack);

  if (!data) {
    return <p className="text-muted">Loading your collection…</p>;
  }

  const missions = todaysMissions(data);
  const owned = data.card_instances.length;
  const unique = new Set(data.card_instances.map((c) => c.cardId)).size;

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">
          Collect. Battle. <span className="text-accent">Khela Hobe.</span>
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-muted sm:text-base">
          The same 60 politicians from the voting game — now as a trading card
          game. Open packs, build a 20-card deck, fight rival bots and climb
          the local ladder. Editions are cosmetic only: a Holographic card
          plays exactly like a Standard one.
        </p>
      </section>

      {loginReward !== null && (
        <div className="rounded-2xl border border-amber/40 bg-amber/10 p-4" role="status">
          <p className="text-sm font-bold text-amber">Daily login reward: +{loginReward} coins 🪙</p>
          <p className="mt-1 text-xs text-muted">Login streak: {data.user.loginStreak} day(s). Come back tomorrow for more.</p>
        </div>
      )}

      {!data.starterPackOpened && (
        <div className="rounded-2xl border border-accent/50 bg-accent/10 p-5">
          <h2 className="font-display text-lg font-bold">Your free starter pack is waiting</h2>
          <p className="mt-1 text-sm text-muted">
            Every new player gets 1 free starter pack and a playable starter deck. Open it now.
          </p>
          <button
            onClick={openFreeStarterPack}
            className="mt-3 h-11 rounded-xl bg-accent px-5 text-sm font-bold text-white hover:bg-[#6A4DF0]"
          >
            Open free starter pack
          </button>
          {lastPack && lastPack.pack === 'basic' && (
            <p className="mt-2 text-xs text-muted">Opened — see the cards in your Collection.</p>
          )}
        </div>
      )}

      <section className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          [onlineUser ? 'Coins (online)' : 'Coins', String(onlineUser ? onlineUser.coins : data.user.coins)],
          ['Cards owned', `${owned} (${unique}/60 unique)`],
          ['Decks', String(data.decks.length)],
          ['Ranked rating', String(data.ratings.rating)],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl border border-line bg-surface p-4">
            <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{label}</div>
            <div className="mt-1 font-display text-xl font-extrabold tabular-nums">{value}</div>
          </div>
        ))}
      </section>

      <section className="rounded-2xl border border-accent/50 bg-accent/10 p-5">
        <h2 className="font-display text-lg font-bold">Play online — ranked 1v1 is live</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Ranked matches against real players, with card-snatching: the winner takes one card from the loser,
          permanently. Your online cards, coins and rating live on the server — separate from the bot-play collection
          on this device. 2v2 and 4v4 are arriving next.
        </p>
        <div className="mt-3 flex flex-wrap gap-2">
          <Link href="/tcg/online" className="rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
            Play online →
          </Link>
          <Link href="/tcg/online/rankings" className="rounded-xl border border-line bg-bg px-4 py-2.5 text-sm font-bold">
            Ranked ladder
          </Link>
        </div>
      </section>

      <section className="grid gap-3 sm:grid-cols-3">
        {[
          { href: '/tcg/packs', title: 'Open packs', body: 'Basic, Premium, Legendary and Special Event packs — rates shown up front.' },
          { href: '/tcg/collection', title: 'Your collection', body: 'Search, filter by rarity and edition, inspect every card.' },
          { href: '/tcg/battle', title: 'Battle bots', body: 'Normal Fight, 20-card Deck Fight, and the local ranked ladder.' },
        ].map((c) => (
          <Link key={c.href} href={c.href} className="rounded-2xl border border-line bg-surface p-5 transition hover:border-accent">
            <h2 className="font-display text-lg font-bold">{c.title}</h2>
            <p className="mt-1 text-sm leading-relaxed text-muted">{c.body}</p>
          </Link>
        ))}
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Today&apos;s missions</h2>
        <ul className="mt-3 space-y-2">
          {missions.map((m) => {
            const def = missionDef(m.missionId);
            const done = m.progress >= m.target;
            return (
              <li key={m.missionId} className="flex flex-wrap items-center gap-2 text-sm">
                <span className="flex-1">
                  {def?.label} — {m.progress}/{m.target}
                </span>
                <span className="text-amber">+{def?.reward} 🪙</span>
                {done && !m.claimed && (
                  <button
                    onClick={() => claimMissionReward(m.missionId)}
                    className="rounded-lg bg-accent px-3 py-1.5 text-xs font-bold text-white"
                  >
                    Claim
                  </button>
                )}
                {m.claimed && <span className="text-xs font-bold text-muted">Claimed</span>}
              </li>
            );
          })}
        </ul>
        <p className="mt-3 text-xs text-muted">
          Daily caps: {ECONOMY.dailyBattleCoinCap} coins from battles, {ECONOMY.dailyMissionCoinCap} from missions — so farming has a limit.
        </p>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Online ranked is live — Phase 6</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Ranked 1v1 against real players is live from the <Link href="/tcg/online" className="font-bold text-accent underline">online hub</Link>,
          with server-authoritative battles and permanent card-snatching for the winner. 2v2 and 4v4 are still
          arriving next. Ranked here on this page stays a local ladder against bots, and no card ever leaves your
          bot-play collection.
        </p>
        <Link href="/" className="mt-3 inline-block rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
          Play the original voting game →
        </Link>
      </section>
    </div>
  );
}
