/**
 * Khela Hobe TCG — Battle.
 *
 * Three modes vs bots in v1:
 *  - Normal Fight: pick any 3 owned characters, one active at a time.
 *    Switching costs 2 energy; damage stays on benched fighters.
 *  - Deck Fight: exactly 20-card decks, starting hand 5, draw 1 per turn.
 *    The deck builder below validates max 3 copies of one card.
 *  - Ranked: local ladder vs bots with a rating and a leaderboard.
 *    NO card-snatching in v1 — it is a permanent transfer and must be
 *    server-authoritative (see the notice on this page).
 */
'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { getCard } from '../../../game/cards';
import { BATTLE_RULES, DECK_RULES } from '../../../game/tcg/config';
import { useTcgStore } from '../../../game/tcg/store';
import { getTcgCharacter } from '../../../game/tcg/roles';
import { validateDeck } from '../../../game/tcg/decks';
import { TcgCard } from '../../../components/tcg/TcgCard';
import type { BattleState } from '../../../game/tcg/battle';

type Mode = 'normal' | 'deck' | 'ranked';

/** Fixed local rivals for the v1 ladder (bots only). */
const RIVALS = [
  { name: 'Rival Bot — Sajib', rating: 1150 },
  { name: 'Rival Bot — Nusrat', rating: 1080 },
  { name: 'Rival Bot — Tanvir', rating: 1020 },
  { name: 'Rival Bot — Mithila', rating: 960 },
  { name: 'Rival Bot — Arif', rating: 900 },
];

export default function BattlePage() {
  const data = useTcgStore((s) => s.data);
  const battle = useTcgStore((s) => s.battle);
  const [mode, setMode] = useState<Mode>('normal');
  const [team, setTeam] = useState<string[]>([]);

  if (!data) return <p className="text-muted">Loading…</p>;
  if (battle) return <BattleView battle={battle} />;

  const ownedUnique = [...new Set(data.card_instances.map((c) => c.cardId))];

  const toggleTeam = (cardId: string) => {
    setTeam((t) =>
      t.includes(cardId) ? t.filter((x) => x !== cardId) : t.length >= BATTLE_RULES.normalTeamSize ? t : [...t, cardId],
    );
  };

  return (
    <div className="space-y-8">
      <section>
        <h1 className="font-display text-3xl font-extrabold">Battle</h1>
        <p className="mt-2 text-sm text-muted">
          Fight rival bots. Win coins, complete missions, climb the local ladder.
        </p>
        <div className="mt-3 flex flex-wrap gap-2" role="tablist" aria-label="Battle mode">
          {(
            [
              ['normal', 'Normal Fight'],
              ['deck', 'Deck Fight'],
              ['ranked', 'Ranked (local)'],
            ] as [Mode, string][]
          ).map(([m, label]) => (
            <button
              key={m}
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={`rounded-xl px-4 py-2.5 text-sm font-bold ${mode === m ? 'bg-accent text-white' : 'border border-line bg-surface text-ink'}`}
            >
              {label}
            </button>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-accent/50 bg-accent/10 p-5">
        <h2 className="font-display text-lg font-bold">Play online — ranked 1v1</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Real opponents, server-authoritative battles, winner snatches a card. Your online collection is separate
          from this bot-play collection.
        </p>
        <Link href="/tcg/online/lobby" className="mt-3 inline-block rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
          Go to the online lobby →
        </Link>
      </section>

      {mode === 'deck' ? (
        <DeckSection />
      ) : (
        <section className="rounded-2xl border border-line bg-surface p-5">
          <h2 className="font-display text-lg font-bold">
            {mode === 'ranked' ? 'Ranked team — pick 3 fighters' : 'Pick your team — 3 fighters'}
          </h2>
          <p className="mt-1 text-sm text-muted">
            One fights at a time. Switching costs {BATTLE_RULES.switchCost} energy; damage stays on benched fighters.
            {mode === 'ranked' && ' Ranked wins and losses move your rating.'}
          </p>
          <div className="mt-4 flex flex-wrap gap-3">
            {ownedUnique.map((cardId) => (
              <TcgCard
                key={cardId}
                cardId={cardId}
                size="sm"
                selected={team.includes(cardId)}
                onClick={() => toggleTeam(cardId)}
              />
            ))}
            {ownedUnique.length === 0 && <p className="text-sm text-muted">No cards yet — open your starter pack first.</p>}
          </div>
          <StartButton mode={mode} team={team} />
        </section>
      )}

      {mode === 'ranked' && <Leaderboard rating={data.ratings.rating} wins={data.ratings.wins} losses={data.ratings.losses} />}

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">About ranked &amp; card-snatching</h2>
        <p className="mt-1 text-sm leading-relaxed text-muted">
          Ranked on this page is a <strong className="text-ink">local ladder against bots</strong> — your rating, wins and
          losses are stored on this device only, and no card ever leaves your collection here. Online ranked 1v1 is
          live in the <Link href="/tcg/online/lobby" className="font-bold text-accent underline">online lobby</Link>:
          real opponents, server-side battles, and the winner permanently snatches one card from the loser. 2v2 and
          4v4 are arriving next.
        </p>
      </section>

      <section className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Recent battles</h2>
        {data.battles.length === 0 ? (
          <p className="mt-1 text-sm text-muted">No battles yet.</p>
        ) : (
          <ul className="mt-2 space-y-1 text-sm">
            {data.battles.slice(0, 10).map((b) => (
              <li key={b.battleId} className="flex flex-wrap gap-2">
                <span className={b.result === 'win' ? 'font-bold text-amber' : 'text-muted'}>
                  {b.result === 'win' ? 'Win' : 'Loss'}
                </span>
                <span className="text-muted">
                  {b.mode} vs {b.opponent} · +{b.coinsEarned} coins
                  {b.ratingDelta !== 0 && ` · rating ${b.ratingDelta > 0 ? '+' : ''}${b.ratingDelta}`}
                </span>
                <span className="text-muted">{b.playedAt.slice(0, 10)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function StartButton({ mode, team }: { mode: Mode; team: string[] }) {
  const startNormalBattle = useTcgStore((s) => s.startNormalBattle);
  const startRankedBattle = useTcgStore((s) => s.startRankedBattle);
  const ready = team.length === BATTLE_RULES.normalTeamSize;
  return (
    <button
      disabled={!ready}
      onClick={() => (mode === 'ranked' ? startRankedBattle(team) : startNormalBattle(team))}
      className="mt-4 h-12 w-full rounded-xl bg-accent text-sm font-bold text-white transition hover:bg-[#6A4DF0] disabled:cursor-not-allowed disabled:opacity-40 sm:w-auto sm:px-8"
    >
      {ready ? `Start ${mode === 'ranked' ? 'ranked' : 'normal'} fight` : `Pick ${BATTLE_RULES.normalTeamSize - team.length} more fighter(s)`}
    </button>
  );
}

function Leaderboard({ rating, wins, losses }: { rating: number; wins: number; losses: number }) {
  const rows = useMemo(() => {
    const all = [...RIVALS, { name: 'You', rating }].sort((a, b) => b.rating - a.rating);
    return all;
  }, [rating]);
  return (
    <section className="rounded-2xl border border-line bg-surface p-5">
      <h2 className="font-display text-lg font-bold">Local ladder</h2>
      <p className="mt-1 text-xs text-muted">
        Your record: {wins}W – {losses}L · rating {rating}. Bots only in v1.
      </p>
      <ol className="mt-3 space-y-1">
        {rows.map((r, i) => (
          <li key={r.name} className={`flex justify-between rounded-lg px-3 py-2 text-sm ${r.name === 'You' ? 'bg-accent/15 font-bold' : ''}`}>
            <span>
              {i + 1}. {r.name}
            </span>
            <span className="tabular-nums">{r.rating}</span>
          </li>
        ))}
      </ol>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Deck builder                                                        */
/* ------------------------------------------------------------------ */

function DeckSection() {
  const data = useTcgStore((s) => s.data);
  const createDeck = useTcgStore((s) => s.createDeck);
  const deleteDeck = useTcgStore((s) => s.deleteDeck);
  const setActiveDeck = useTcgStore((s) => s.setActiveDeck);
  const startDeckBattle = useTcgStore((s) => s.startDeckBattle);
  const [name, setName] = useState('');
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);

  if (!data) return null;
  const activeDeck = data.decks.find((d) => d.deckId === data.activeDeckId);
  const validation = validateDeck(picked, data.card_instances);

  const addCard = (instanceId: string) => {
    const inst = data.card_instances.find((c) => c.instanceId === instanceId);
    if (!inst) return;
    const copies = picked.filter((id) => data.card_instances.find((c) => c.instanceId === id)?.cardId === inst.cardId).length;
    if (copies >= DECK_RULES.maxCopiesPerCard) {
      setError(`Max ${DECK_RULES.maxCopiesPerCard} copies of ${getCard(inst.cardId).name}.`);
      return;
    }
    if (picked.length >= DECK_RULES.deckSize) {
      setError(`Deck is full at ${DECK_RULES.deckSize} cards.`);
      return;
    }
    setError(null);
    setPicked((p) => [...p, instanceId]);
  };

  const save = () => {
    const v = validateDeck(picked, data.card_instances);
    if (!v.valid) {
      setError(v.errors.join(' '));
      return;
    }
    const err = createDeck(name.trim() || `Deck ${data.decks.length + 1}`, picked);
    setError(err);
    if (!err) {
      setPicked([]);
      setName('');
    }
  };

  return (
    <section className="space-y-4">
      <div className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Deck Fight</h2>
        <p className="mt-1 text-sm text-muted">
          Exactly {DECK_RULES.deckSize} cards · max {DECK_RULES.maxCopiesPerCard} copies of one card · starting hand{' '}
          {DECK_RULES.startingHand} · draw {DECK_RULES.drawPerTurn} per turn.
        </p>
        {data.decks.map((d) => (
          <div key={d.deckId} className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-line bg-bg px-3 py-2.5">
            <span className="flex-1 text-sm font-bold">
              {d.name} <span className="font-normal text-muted">({d.cards.length} cards)</span>
              {d.deckId === data.activeDeckId && <span className="ml-2 text-xs font-bold uppercase text-amber">Active</span>}
            </span>
            {d.deckId !== data.activeDeckId && (
              <button onClick={() => setActiveDeck(d.deckId)} className="rounded-lg bg-surface px-3 py-1.5 text-xs font-bold ring-1 ring-line">
                Set active
              </button>
            )}
            <button onClick={() => deleteDeck(d.deckId)} className="rounded-lg px-3 py-1.5 text-xs font-bold text-danger">
              Delete
            </button>
          </div>
        ))}
        <button
          disabled={!activeDeck}
          onClick={() => {
            const err = startDeckBattle();
            if (err) setError(err);
          }}
          className="mt-4 h-12 w-full rounded-xl bg-accent text-sm font-bold text-white disabled:opacity-40 sm:w-auto sm:px-8"
        >
          Fight with active deck
        </button>
        {error && <p className="mt-2 text-sm font-semibold text-danger" role="alert">{error}</p>}
      </div>

      <div className="rounded-2xl border border-line bg-surface p-5">
        <h3 className="font-display text-base font-bold">Build a new deck ({picked.length}/{DECK_RULES.deckSize})</h3>
        <div className="mt-3 flex gap-2">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Deck name"
            aria-label="Deck name"
            className="h-11 min-w-0 flex-1 rounded-xl border border-line bg-bg px-3 text-sm"
          />
          <button
            onClick={save}
            disabled={!validation.valid}
            className="h-11 rounded-xl bg-accent px-4 text-sm font-bold text-white disabled:opacity-40"
          >
            Save deck
          </button>
        </div>
        {!validation.valid && picked.length > 0 && (
          <p className="mt-2 text-xs text-muted">{validation.errors.join(' ')}</p>
        )}
        <div className="mt-3 flex flex-wrap gap-2">
          {picked.map((id) => {
            const inst = data.card_instances.find((c) => c.instanceId === id);
            if (!inst) return null;
            return (
              <button
                key={id}
                onClick={() => setPicked((p) => p.filter((x) => x !== id))}
                className="rounded-full bg-accent/15 px-3 py-1.5 text-xs font-bold text-ink"
                title="Tap to remove"
              >
                {getCard(inst.cardId).name} ×
              </button>
            );
          })}
        </div>
        <div className="mt-4 flex flex-wrap gap-3">
          {data.card_instances.map((inst) => (
            <div key={inst.instanceId} className="relative">
              <TcgCard cardId={inst.cardId} instance={inst} size="sm" onClick={() => addCard(inst.instanceId)} />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

/* ------------------------------------------------------------------ */
/* Live battle                                                         */
/* ------------------------------------------------------------------ */

function BattleView({ battle }: { battle: BattleState }) {
  const botMove = useTcgStore((s) => s.botMove);
  const playAbility = useTcgStore((s) => s.useAbility);
  const switchActive = useTcgStore((s) => s.switchActive);
  const finishBattle = useTcgStore((s) => s.finishBattle);
  const leaveBattle = useTcgStore((s) => s.leaveBattle);
  const data = useTcgStore((s) => s.data);
  const finishedRef = useRef(false);

  // Single bot scheduler: when it is the bot's turn, schedule one move.
  // Cleanup clears the timer; the battleId token guards against stale moves.
  useEffect(() => {
    if (!battle || battle.over || battle.toMove !== 'opponent') return;
    const battleId = battle.battleId;
    const t = setTimeout(() => {
      const current = useTcgStore.getState().battle;
      if (current && current.battleId === battleId && current.toMove === 'opponent' && !current.over) {
        botMove();
      }
    }, 800);
    return () => clearTimeout(t);
  }, [battle, botMove]);

  // Record the result exactly once when the battle ends.
  useEffect(() => {
    if (battle.over && !finishedRef.current) {
      finishedRef.current = true;
      finishBattle();
    }
  }, [battle.over, finishBattle]);

  const player = battle.player;
  const opponent = battle.opponent;
  const pActive = player.fighters[player.activeIndex];
  const oActive = opponent.fighters[opponent.activeIndex];
  const pChar = getTcgCharacter(pActive.cardId);
  const oChar = getTcgCharacter(oActive.cardId);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-extrabold">
          {battle.mode === 'ranked' ? 'Ranked fight' : battle.mode === 'deck' ? 'Deck fight' : 'Normal fight'} — Round {battle.turn}
        </h1>
        <button onClick={leaveBattle} className="rounded-xl border border-line bg-surface px-4 py-2 text-sm font-bold">
          Leave battle
        </button>
      </div>

      {battle.over ? (
        <div className="rounded-2xl border border-amber/40 bg-amber/10 p-6 text-center" role="status">
          <h2 className="font-display text-3xl font-extrabold">
            {battle.winner === 'player' ? 'You win! 🎉' : 'Rival Bot wins'}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {battle.winner === 'player'
              ? `+${data?.battles[0]?.coinsEarned ?? 0} coins earned.`
              : 'Better luck next time — you still earn coins for playing.'}
            {battle.mode === 'ranked' && data && ` Rating is now ${data.ratings.rating}.`}
          </p>
          <button onClick={leaveBattle} className="mt-4 h-12 rounded-xl bg-accent px-8 text-sm font-bold text-white">
            Back to Battle
          </button>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            <FighterPanel
              title="Rival Bot"
              fighter={oActive}
              char={oChar}
              equipment={opponent.equipment}
              isPlayer={false}
            />
            <FighterPanel
              title="You"
              fighter={pActive}
              char={pChar}
              equipment={player.equipment}
              isPlayer
            />
          </div>

          {battle.toMove === 'player' ? (
            <div className="rounded-2xl border border-line bg-surface p-5">
              <h2 className="font-display text-lg font-bold">Your move — {getCard(pActive.cardId).name}</h2>
              <p className="mt-1 text-xs text-muted">
                Energy: {pActive.energy}/{pChar.stats.energy} · Switching costs {BATTLE_RULES.switchCost} energy.
                {pActive.transformed && ' · Transformed (+25% attack)!'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={() => playAbility(null)}
                  className="h-12 rounded-xl bg-accent px-5 text-sm font-bold text-white"
                >
                  Basic attack
                </button>
                {[...pChar.actives, pChar.ultimate].map((a) => (
                  <button
                    key={a.id}
                    disabled={pActive.energy < a.cost || pActive.silencedTurns > 0}
                    onClick={() => playAbility(a)}
                    className="h-12 rounded-xl border border-line bg-bg px-4 text-sm font-bold disabled:opacity-40"
                    title={a.description}
                  >
                    {a.name} ({a.cost}⚡)
                  </button>
                ))}
              </div>
              <div className="mt-4">
                <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Switch fighter (bench keeps its damage)</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {player.fighters.map((f, i) => (
                    <button
                      key={f.cardId + i}
                      disabled={i === player.activeIndex || f.hp <= 0 || pActive.energy < BATTLE_RULES.switchCost}
                      onClick={() => switchActive(i)}
                      className={`rounded-xl border px-3 py-2 text-sm font-bold ${i === player.activeIndex ? 'border-accent bg-accent/15' : 'border-line bg-bg'} disabled:opacity-40`}
                    >
                      {getCard(f.cardId).name} — {f.hp}/{f.maxHp} HP
                    </button>
                  ))}
                </div>
              </div>
            </div>
          ) : (
            <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted" aria-live="polite">
              Rival Bot is thinking…
            </p>
          )}
        </>
      )}

      <div className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Battle log</h2>
        <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto text-sm">
          {[...battle.log].reverse().map((line, i) => (
            <li key={`${battle.log.length - i}`} className="text-muted">
              {line}
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

function FighterPanel({
  title,
  fighter,
  char,
  equipment,
  isPlayer,
}: {
  title: string;
  fighter: BattleState['player']['fighters'][number];
  char: ReturnType<typeof getTcgCharacter>;
  equipment: BattleState['player']['equipment'];
  isPlayer: boolean;
}) {
  const pct = Math.max(0, Math.round((fighter.hp / fighter.maxHp) * 100));
  return (
    <div className={`rounded-2xl border p-4 ${isPlayer ? 'border-accent/50 bg-surface' : 'border-line bg-surface'}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{title}</div>
          <div className="font-display text-lg font-bold">{getCard(fighter.cardId).name}</div>
          <div className="text-xs text-muted">
            {char.role} · {fighter.transformed ? 'Transformed! ' : ''}
            {fighter.silencedTurns > 0 ? 'Silenced · ' : ''}
            {fighter.shield > 0 ? `Shield ${fighter.shield} · ` : ''}
          </div>
        </div>
        <TcgCard cardId={fighter.cardId} size="sm" />
      </div>
      <div className="mt-3">
        <div className="flex justify-between text-xs font-bold">
          <span>HP</span>
          <span className="tabular-nums">{fighter.hp}/{fighter.maxHp}</span>
        </div>
        <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-bg">
          <div
            className={`h-full rounded-full ${pct > 50 ? 'bg-accent' : pct > 25 ? 'bg-amber' : 'bg-danger'}`}
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>
      <div className="mt-2 flex justify-between text-xs font-bold text-muted">
        <span>Energy: {fighter.energy}⚡</span>
        <span>ATK {char.stats.attack} · DEF {char.stats.defence} · SPD {char.stats.speed}</span>
      </div>
      {equipment && (
        <p className="mt-2 rounded-lg bg-bg px-2.5 py-1.5 text-xs font-semibold text-amber">
          Equipment this round: {equipment.label}
        </p>
      )}
    </div>
  );
}
