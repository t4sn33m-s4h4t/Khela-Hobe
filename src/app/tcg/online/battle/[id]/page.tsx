/**
 * Khela Hobe TCG — Online battle (ranked 1v1).
 *
 * Renders ONLY server state: HP/energy bars, abilities, equipment and the
 * log all come from GET /battle/:id, polled every 2s. Actions POST to the
 * server and re-render from the response. Damage is computed server-side
 * (base 8, defence ×0.7, cap 35% of max HP) — this screen never computes
 * or displays its own damage numbers.
 *
 * On a ranked win the winner picks ONE card from the opponent's FULL
 * collection to snatch (GET /battle/:id/opponent-collection, winner-only);
 * if that endpoint is unavailable the picker falls back to the opponent's
 * battle-team cards. The transfer is permanent and atomic server-side.
 * The losing side sees which card was taken.
 *
 * Polling is a single guarded effect with cleanup; it stops once the
 * battle is over and the snatch outcome is known.
 */
'use client';

import { Suspense, useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  battleAction,
  battleResultLine,
  getBattle,
  getCharacters,
  getCollection,
  getOpponentCollection,
  isMyTurn,
  isWinner,
  mySide,
  opponentSide,
  opponentTeamForSnatch,
  snatchCard,
  snatchOptionsFromCollection,
  snatchStatus,
  type OnlineBattleState,
  type OnlineCardInstance,
  type OnlineCharacter,
  type OnlineFighter,
  type SnatchOption,
} from '../../../../../game/tcg/onlineApi';
import { useOnlineSession } from '../../../../../game/tcg/onlineSession';
import { ApiErrorBox, ModeBanner } from '../../../../../components/tcg/OnlineShared';

/** Suspense boundary so useParams() streams in at request time instead
 *  of blocking prerendering (Next 16 cache components). */
export default function OnlineBattlePage() {
  return (
    <Suspense fallback={<p className="text-muted">Loading battle…</p>}>
      <BattleScreen />
    </Suspense>
  );
}

function BattleScreen() {
  const params = useParams<{ id: string }>();
  const battleId = params.id;
  const router = useRouter();
  const hydrate = useOnlineSession((s) => s.hydrate);
  const hydrated = useOnlineSession((s) => s.hydrated);
  const user = useOnlineSession((s) => s.user);

  const [state, setState] = useState<OnlineBattleState | null>(null);
  const [characters, setCharacters] = useState<Map<string, OnlineCharacter>>(new Map());
  const [myCollectionNames, setMyCollectionNames] = useState<Map<string, string>>(new Map());
  const [acting, setActing] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [snatchPick, setSnatchPick] = useState<string | null>(null);
  const [snatchResult, setSnatchResult] = useState<{ instanceId: string; characterId: string } | null>(null);
  // Winner-only full opponent collection for the snatch picker (null =
  // not loaded / endpoint unavailable → fall back to the battle team).
  const [opponentCollection, setOpponentCollection] = useState<OnlineCardInstance[] | null>(null);
  const opponentCollectionFetchedFor = useRef<string | null>(null);
  const [confirmForfeit, setConfirmForfeit] = useState(false);
  const pollInFlight = useRef(false);

  useEffect(() => {
    hydrate();
  }, [hydrate]);

  // Roster + own-collection snapshot (for names/photos and for resolving
  // which card the winner took, even after it leaves the collection).
  useEffect(() => {
    if (!hydrated || !user) return;
    let cancelled = false;
    (async () => {
      try {
        const [chars, col] = await Promise.all([getCharacters(), getCollection()]);
        if (cancelled) return;
        setCharacters(new Map(chars.map((c) => [c.id, c])));
        setMyCollectionNames(new Map(col.collection.map((c) => [c.instanceId, c.name])));
      } catch {
        /* roster is a nice-to-have; the battle itself renders from state */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [hydrated, user]);

  const fetchState = useCallback(async () => {
    if (pollInFlight.current) return;
    pollInFlight.current = true;
    try {
      const battle = await getBattle(battleId);
      setState(battle.state);
      setError(null);
    } catch (e) {
      setError(e);
    } finally {
      pollInFlight.current = false;
    }
  }, [battleId]);

  // Initial fetch (loading is derived: no state + no error = still loading).
  // Inlined here so the effect only sets state from the async continuation.
  useEffect(() => {
    if (!hydrated || !user) return;
    let cancelled = false;
    getBattle(battleId)
      .then((battle) => {
        if (!cancelled) {
          setState(battle.state);
          setError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrated, user, battleId]);

  // Winner-only: load the opponent's FULL collection for the snatch
  // picker once the battle is over and this user won. On any failure
  // (endpoint unavailable, snatch already claimed, …) the picker falls
  // back to the battle-team cards — the fetch is best-effort by design.
  useEffect(() => {
    if (!hydrated || !user || !state?.over) return;
    if (state.winnerUserId !== user.id || state.snatched?.[user.id] || snatchResult) return;
    if (opponentCollectionFetchedFor.current === battleId) return;
    opponentCollectionFetchedFor.current = battleId;
    let cancelled = false;
    getOpponentCollection(battleId)
      .then((res) => {
        if (!cancelled) setOpponentCollection(res.collection);
      })
      .catch(() => {
        if (!cancelled) setOpponentCollection(null);
      });
    return () => {
      cancelled = true;
    };
  }, [hydrated, user, state, snatchResult, battleId]);

  const snatchResolved =
    state !== null &&
    user !== null &&
    (snatchStatus(state, user.id) === 'already-snatched' ||
      snatchResult !== null ||
      (state.over && state.winnerUserId !== null && state.winnerUserId !== user.id && Boolean(state.snatched?.[state.winnerUserId])));

  // Single guarded poller, every 2s, until the battle + snatch are settled.
  useEffect(() => {
    if (!hydrated || !user || !state) return;
    if (state.over && snatchResolved) return;
    const t = setInterval(() => void fetchState(), 2000);
    return () => clearInterval(t);
  }, [hydrated, user, state, snatchResolved, fetchState]);

  if (!hydrated) return <p className="text-muted">Loading battle…</p>;
  if (!user) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-extrabold">Online battle</h1>
        <p className="text-sm text-muted">
          Log in to rejoin this battle. <Link href="/tcg/online" className="font-bold text-accent underline">Go to the online hub →</Link>
        </p>
      </div>
    );
  }
  if (!state) {
    return (
      <div className="space-y-6">
        <h1 className="font-display text-3xl font-extrabold">Online battle</h1>
        {error ? (
          <>
            <ApiErrorBox error={error} />
            <p className="text-sm text-muted">Could not load this battle (it may not exist, or you are not a participant).</p>
          </>
        ) : (
          <p className="text-sm text-muted">Loading battle…</p>
        )}
        <Link href="/tcg/online/lobby" className="inline-block rounded-xl bg-accent px-4 py-2.5 text-sm font-bold text-white">
          Back to lobby
        </Link>
      </div>
    );
  }

  const me = mySide(state, user.id);
  const foe = opponentSide(state, user.id);
  const myTurn = isMyTurn(state, user.id);
  const iWon = isWinner(state, user.id);
  const myStatus = snatchStatus(state, user.id);
  const winnerSide = state.winnerUserId ? state.sides.find((s) => s.userId === state.winnerUserId) : undefined;
  const loserSide = state.winnerUserId ? state.sides.find((s) => s.userId !== state.winnerUserId) : undefined;
  const takenInstanceId = state.winnerUserId ? state.snatched?.[state.winnerUserId] : undefined;
  const takenName = takenInstanceId
    ? myCollectionNames.get(takenInstanceId) ??
      foe?.fighters.find((f) => f.instanceId === takenInstanceId)?.name ??
      me?.fighters.find((f) => f.instanceId === takenInstanceId)?.name ??
      takenInstanceId
    : null;

  // Snatch picker options: the opponent's FULL collection when the
  // winner-only endpoint loaded, else the battle-team fallback.
  const snatchOptions: SnatchOption[] =
    opponentCollection !== null
      ? snatchOptionsFromCollection(opponentCollection)
      : opponentTeamForSnatch(state, user.id).map((f) => ({
          instanceId: f.instanceId,
          name: f.name,
          rarity: characters.get(f.cardId)?.rarity ?? 'Common',
          detail: `${f.hp}/${f.maxHp} HP at battle end`,
          photoUrl: characters.get(f.cardId)?.photoUrl ?? null,
        }));

  const doAction = async (action: Parameters<typeof battleAction>[1]) => {
    setActing(true);
    setError(null);
    try {
      const res = await battleAction(battleId, action);
      setState(res.state);
    } catch (e) {
      setError(e);
    } finally {
      setActing(false);
    }
  };

  const doSnatch = async () => {
    if (!snatchPick) return;
    setActing(true);
    setError(null);
    try {
      const res = await snatchCard(battleId, snatchPick);
      setSnatchResult(res.snatched);
      await fetchState();
    } catch (e) {
      setError(e);
    } finally {
      setActing(false);
    }
  };

  const myActive = me ? me.fighters[me.activeIndex] : undefined;
  const foeActive = foe ? foe.fighters[foe.activeIndex] : undefined;
  const myAbilities = myActive ? [...myActive.abilities.actives, ...(myActive.abilities.ultimate ? [myActive.abilities.ultimate] : [])] : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="font-display text-2xl font-extrabold">
          Ranked 1v1 — Round {state.turn} {state.over ? '· Finished' : myTurn ? '· Your move' : `· ${foe?.username ?? 'Opponent'}'s move`}
        </h1>
        {!state.over && (
          confirmForfeit ? (
            <div className="flex gap-2">
              <button
                onClick={() => void doAction({ type: 'forfeit' })}
                disabled={acting}
                className="h-11 rounded-xl bg-danger px-4 text-sm font-bold text-white disabled:opacity-40"
              >
                Yes, forfeit (opponent wins)
              </button>
              <button onClick={() => setConfirmForfeit(false)} className="h-11 rounded-xl border border-line bg-surface px-4 text-sm font-bold">
                Keep playing
              </button>
            </div>
          ) : (
            <button
              onClick={() => setConfirmForfeit(true)}
              className="rounded-xl border border-line bg-surface px-4 py-2 text-sm font-bold"
            >
              Forfeit
            </button>
          )
        )}
      </div>

      <ModeBanner mode="online" />
      <ApiErrorBox error={error} />

      {state.over ? (
        <div className="rounded-2xl border border-amber/40 bg-amber/10 p-6 text-center" role="status">
          <h2 className="font-display text-3xl font-extrabold">
            {winnerSide && loserSide
              ? battleResultLine(winnerSide.username, loserSide.username)
              : iWon
                ? 'You win! 🎉'
                : `${winnerSide?.username ?? 'Opponent'} wins`}
          </h2>
          <p className="mt-2 text-sm text-muted">
            {state.log.some((l) => l.toLowerCase().includes('forfeit'))
              ? 'The battle ended by forfeit. '
              : ''}
            {iWon
              ? 'Ranked win — rating, coins and missions were updated server-side.'
              : 'You still earn coins for playing. Your rating moved server-side.'}
          </p>
          {myStatus === 'can-snatch' && !snatchResult && (
            <SnatchPicker
              options={snatchOptions}
              fullCollection={opponentCollection !== null}
              pick={snatchPick}
              setPick={setSnatchPick}
              onConfirm={doSnatch}
              acting={acting}
            />
          )}
          {snatchResult && (
            <p className="mt-4 rounded-xl bg-accent/15 p-3 text-sm font-bold">
              You snatched {characters.get(snatchResult.characterId)?.name ?? snatchResult.characterId} — it is now
              permanently in your online collection.
            </p>
          )}
          {!iWon && takenInstanceId && (
            <p className="mt-4 rounded-xl bg-danger/10 p-3 text-sm font-bold text-danger">
              {winnerSide?.username ?? 'The winner'} snatched your card: {takenName}. The transfer is permanent.
            </p>
          )}
          {!iWon && !takenInstanceId && (
            <p className="mt-4 text-sm text-muted">The winner has not snatched a card yet.</p>
          )}
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            <Link href="/tcg/online/lobby" className="h-12 rounded-xl bg-accent px-8 py-3 text-sm font-bold text-white">
              Back to lobby
            </Link>
            <Link href="/tcg/online/rankings" className="h-12 rounded-xl border border-line bg-surface px-6 py-3 text-sm font-bold">
              See the ladder
            </Link>
          </div>
        </div>
      ) : (
        <>
          <div className="grid gap-4 sm:grid-cols-2">
            {foeActive && foe && <OnlineFighterPanel title={foe.username} fighter={foeActive} char={characters.get(foeActive.cardId)} side={foe} isPlayer={false} />}
            {myActive && me && <OnlineFighterPanel title="You" fighter={myActive} char={characters.get(myActive.cardId)} side={me} isPlayer />}
          </div>

          {myTurn && myActive && me ? (
            <div className="rounded-2xl border border-line bg-surface p-5">
              <h2 className="font-display text-lg font-bold">Your move — {myActive.name}</h2>
              <p className="mt-1 text-xs text-muted">
                Energy: {myActive.energy} · Switching costs 2 energy.
                {myActive.transformed && ' · Transformed (+attack)!'}
                {myActive.silencedTurns > 0 && ' · Silenced — abilities blocked.'}
              </p>
              <div className="mt-3 flex flex-wrap gap-2">
                <button
                  onClick={() => void doAction({ type: 'attack' })}
                  disabled={acting}
                  className="h-12 rounded-xl bg-accent px-5 text-sm font-bold text-white disabled:opacity-40"
                >
                  Basic attack
                </button>
                {myAbilities.map((a) => (
                  <button
                    key={a.id}
                    disabled={acting || myActive.energy < a.cost || myActive.silencedTurns > 0}
                    onClick={() => void doAction({ type: 'ability', abilityId: a.id })}
                    className="h-12 rounded-xl border border-line bg-bg px-4 text-sm font-bold disabled:opacity-40"
                    title={a.description}
                  >
                    {a.name} ({a.cost}⚡)
                  </button>
                ))}
                {me.equipment && !me.equipmentUsed && (
                  <button
                    onClick={() => void doAction({ type: 'use-equipment' })}
                    disabled={acting}
                    className="h-12 rounded-xl border border-amber/50 bg-amber/10 px-4 text-sm font-bold text-amber disabled:opacity-40"
                    title="Use your rolled equipment once"
                  >
                    Use equipment: {me.equipment.label}
                  </button>
                )}
              </div>
              <div className="mt-4">
                <h3 className="text-xs font-bold uppercase tracking-[0.08em] text-muted">Switch fighter (bench keeps its damage)</h3>
                <div className="mt-2 flex flex-wrap gap-2">
                  {me.fighters.map((f, i) => (
                    <button
                      key={f.instanceId}
                      disabled={acting || i === me.activeIndex || f.hp <= 0 || myActive.energy < 2}
                      onClick={() => void doAction({ type: 'switch', toIndex: i })}
                      className={`rounded-xl border px-3 py-2 text-sm font-bold ${i === me.activeIndex ? 'border-accent bg-accent/15' : 'border-line bg-bg'} disabled:opacity-40`}
                    >
                      {f.name} — {f.hp}/{f.maxHp} HP
                    </button>
                  ))}
                </div>
              </div>
              {myActive.abilities.passive && (
                <p className="mt-3 text-xs text-muted">
                  Passive: <span className="font-bold text-ink">{myActive.abilities.passive.name}</span> —{' '}
                  {myActive.abilities.passive.description}
                </p>
              )}
            </div>
          ) : (
            <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted" aria-live="polite">
              Waiting for {foe?.username ?? 'your opponent'} to move… The battle stays open on the server until they
              act or forfeit — if they never come back, you can forfeit or leave and resume later from the online hub.
            </p>
          )}
        </>
      )}

      <div className="rounded-2xl border border-line bg-surface p-5">
        <h2 className="font-display text-lg font-bold">Battle log</h2>
        <ul className="mt-2 max-h-64 space-y-1 overflow-y-auto text-sm">
          {[...state.log].reverse().map((line, i) => (
            <li key={`${state.log.length - i}`} className="text-muted">
              {line}
            </li>
          ))}
        </ul>
        <button
          onClick={() => router.push('/tcg/online/lobby')}
          className="mt-4 rounded-xl border border-line bg-bg px-4 py-2 text-sm font-bold"
        >
          Leave battle view
        </button>
      </div>
    </div>
  );
}

function SnatchPicker({
  options,
  fullCollection,
  pick,
  setPick,
  onConfirm,
  acting,
}: {
  options: SnatchOption[];
  fullCollection: boolean;
  pick: string | null;
  setPick: (id: string) => void;
  onConfirm: () => void;
  acting: boolean;
}) {
  return (
    <div className="mt-5 rounded-2xl border border-line bg-surface p-5 text-left">
      <h3 className="font-display text-lg font-bold">Snatch a card — pick ONE</h3>
      <p className="mt-1 text-sm text-muted">
        {fullCollection ? (
          <>
            As the winner you take exactly one card from your opponent&apos;s full collection ({options.length}{' '}
            cards). The transfer is permanent and cannot be undone. Any rarity is eligible, including duplicates.
          </>
        ) : (
          <>
            The full collection could not be loaded, so this shows only your opponent&apos;s battle team. The transfer
            is permanent and cannot be undone. Any rarity is eligible, including duplicates.
          </>
        )}
      </p>
      <div className="mt-3 space-y-2">
        {options.map((opt) => (
          <button
            key={opt.instanceId}
            onClick={() => setPick(opt.instanceId)}
            aria-pressed={pick === opt.instanceId}
            className={`flex w-full flex-wrap items-center gap-2 rounded-xl border px-3 py-2.5 text-left text-sm ${
              pick === opt.instanceId ? 'border-accent bg-accent/15 font-bold' : 'border-line bg-bg'
            }`}
          >
            {opt.photoUrl ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={opt.photoUrl} alt="" className="h-9 w-9 shrink-0 rounded-lg object-cover" />
            ) : (
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-surface font-display text-lg font-extrabold text-muted">
                {opt.name.slice(0, 1)}
              </span>
            )}
            <span className="flex-1">
              {opt.name}
              <span className="font-normal text-muted">
                {' '}
                · {opt.rarity} · {opt.detail}
              </span>
            </span>
            {pick === opt.instanceId && <span className="text-xs font-bold text-accent">Selected ✓</span>}
          </button>
        ))}
      </div>
      <button
        onClick={onConfirm}
        disabled={!pick || acting}
        className="mt-3 h-12 w-full rounded-xl bg-accent text-sm font-bold text-white disabled:opacity-40 sm:w-auto sm:px-8"
      >
        {acting ? 'Snatching…' : pick ? 'Snatch this card (permanent)' : 'Pick a card above'}
      </button>
    </div>
  );
}

function OnlineFighterPanel({
  title,
  fighter,
  char,
  side,
  isPlayer,
}: {
  title: string;
  fighter: OnlineFighter;
  char: OnlineCharacter | undefined;
  side: { equipment: { label: string } | null; equipmentUsed: boolean };
  isPlayer: boolean;
}) {
  const pct = Math.max(0, Math.round((fighter.hp / Math.max(1, fighter.maxHp)) * 100));
  return (
    <div className={`rounded-2xl border p-4 ${isPlayer ? 'border-accent/50 bg-surface' : 'border-line bg-surface'}`}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[11px] font-bold uppercase tracking-[0.08em] text-muted">{title}</div>
          <div className="font-display text-lg font-bold">{fighter.name}</div>
          <div className="text-xs text-muted">
            {char ? `${char.role} · ${char.rarity}` : '—'}
            {fighter.transformed ? ' · Transformed!' : ''}
            {fighter.silencedTurns > 0 ? ' · Silenced' : ''}
            {fighter.shield > 0 ? ` · Shield ${fighter.shield}` : ''}
            {fighter.counter > 0 ? ` · Counter ${fighter.counter}` : ''}
          </div>
        </div>
        {char?.photoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={char.photoUrl} alt={fighter.name} className="h-16 w-16 shrink-0 rounded-xl object-cover ring-2 ring-ink/25" />
        ) : (
          <div className="flex h-16 w-16 shrink-0 items-center justify-center rounded-xl bg-bg font-display text-2xl font-extrabold text-muted">
            {fighter.name.slice(0, 1)}
          </div>
        )}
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
      <div className="mt-2 flex flex-wrap justify-between gap-1 text-xs font-bold text-muted">
        <span>Energy: {fighter.energy}⚡</span>
        <span>ATK {fighter.attack} · DEF {fighter.defence} · SPD {fighter.speed}</span>
      </div>
      {side.equipment && (
        <p className="mt-2 rounded-lg bg-bg px-2.5 py-1.5 text-xs font-semibold text-amber">
          Equipment: {side.equipment.label}
          {side.equipmentUsed ? ' (used)' : ' (ready — using it ends your turn)'}
        </p>
      )}
      {fighter.abilities.passive && (
        <p className="mt-2 text-xs text-muted">
          Passive: <span className="font-semibold text-ink">{fighter.abilities.passive.name}</span>
        </p>
      )}
    </div>
  );
}
