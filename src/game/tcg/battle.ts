/**
 * Khela Hobe TCG — battle engine + balance simulation.
 *
 * Damage formula (hybrid, capped scaling):
 *   raw = BASE + max(0, attacker.attack - defender.defence * DEFENCE_FACTOR)
 *   raw *= (1 + abilityPower/100) for rally-type boosts, then ability flat
 *         damage is added, then equipment modifiers apply.
 *   damage = min(raw, MAX_DAMAGE_SHARE * defender.maxHp)
 *
 * The engine is pure: a BattleState in, a BattleState out. Randomness comes
 * from an injected rng so tests and the balance sim are reproducible.
 * Equipment is rolled independently per player each round — two players
 * never share a roll by design.
 */

import { BATTLE_RULES, EQUIPMENT_TABLE, type EquipmentDef } from './config';
import { getTcgCharacter, TCG_CHARACTERS } from './roles';
import { getCard } from '../cards';
import { hashString, mulberry32, type Ability } from './types';
import type { TcgCharacter, TcgStats } from './types';

export interface FighterState {
  cardId: string;
  hp: number;
  maxHp: number;
  energy: number;
  /** temporary attack boost % (rally abilities, transform) */
  attackBoost: number;
  /** damage blocked on the next hit */
  shield: number;
  /** damage reflected when hit */
  counter: number;
  /** attack debuff % applied to this fighter next turn */
  debuff: number;
  /** turns the fighter cannot use abilities */
  silencedTurns: number;
  /** rounds this fighter has been continuously active */
  roundsActive: number;
  transformed: boolean;
  ultimateUsed: boolean;
  kos: number;
}

export interface BattleSide {
  name: string;
  /** all fighters on the side (team of 3, or deck hand) */
  fighters: FighterState[];
  activeIndex: number;
  /** equipment rolled this round (independent per side) */
  equipment: EquipmentDef | null;
  /** bench fighters keep their damage — hp persists in fighters[] */
  bench: number[]; // indices of fighters not active
}

export interface BattleState {
  battleId: string;
  mode: 'normal' | 'deck' | 'ranked';
  player: BattleSide;
  opponent: BattleSide;
  turn: number;
  /** 'player' | 'opponent' */
  toMove: 'player' | 'opponent';
  log: string[];
  winner: 'player' | 'opponent' | null;
  over: boolean;
}

export function makeFighter(cardId: string): FighterState {
  const c = getTcgCharacter(cardId);
  return {
    cardId,
    hp: c.stats.hp,
    maxHp: c.stats.hp,
    energy: BATTLE_RULES.startingEnergy,
    attackBoost: 0,
    shield: 0,
    counter: 0,
    debuff: 0,
    silencedTurns: 0,
    roundsActive: 0,
    transformed: false,
    ultimateUsed: false,
    kos: 0,
  };
}

export function makeSide(name: string, cardIds: string[]): BattleSide {
  const fighters = cardIds.map(makeFighter);
  return {
    name,
    fighters,
    activeIndex: 0,
    equipment: null,
    bench: fighters.map((_, i) => i).filter((i) => i !== 0),
  };
}

/* ------------------------------------------------------------------ */
/* Damage formula                                                      */
/* ------------------------------------------------------------------ */

export interface DamageInput {
  attacker: TcgCharacter;
  defender: TcgCharacter;
  attackerState: FighterState;
  defenderState: FighterState;
  /** flat bonus damage from an ability (0 for a basic attack) */
  abilityFlat: number;
  /** % attack boost from a rally-type ability used this turn */
  abilityBoostPct: number;
}

export function computeDamage(input: DamageInput): number {
  const { attacker, defender, attackerState, defenderState } = input;
  const attack = attacker.stats.attack * (1 + (attackerState.attackBoost + input.abilityBoostPct) / 100);
  // A debuff on the attacker (from a debuff ability or a status passive)
  // reduces the attacker's own outgoing damage.
  const effectiveAttack = attack * (1 - attackerState.debuff / 100);
  const raw =
    BATTLE_RULES.baseDamage +
    Math.max(0, effectiveAttack - defender.stats.defence * BATTLE_RULES.defenceFactor) +
    input.abilityFlat;
  const capped = Math.min(raw, BATTLE_RULES.maxDamageShare * defenderState.maxHp);
  // Equipment attack boost applies to the attacker's outgoing damage.
  return Math.max(1, Math.floor(capped));
}

/** Apply passive "block X per turn" / reflect effects at the start of a turn. */
export function passiveBlock(fighter: FighterState): number {
  const c = getTcgCharacter(fighter.cardId);
  const p = c.passive;
  if (p.kind === 'shield') return p.power;
  return 0;
}

/* ------------------------------------------------------------------ */
/* Equipment — rolled independently per side each round                */
/* ------------------------------------------------------------------ */

export function rollEquipment(rng: () => number): EquipmentDef {
  const total = EQUIPMENT_TABLE.reduce((s, e) => s + e.weight, 0);
  let r = rng() * total;
  for (const e of EQUIPMENT_TABLE) {
    r -= e.weight;
    if (r <= 0) return e;
  }
  return EQUIPMENT_TABLE[0];
}

export function applyEquipment(fighter: FighterState, eq: EquipmentDef): FighterState {
  const next = { ...fighter };
  if (eq.kind === 'heal') next.hp = Math.min(next.maxHp, next.hp + eq.power);
  if (eq.kind === 'attack') next.attackBoost += eq.power;
  if (eq.kind === 'defence') next.shield += eq.power;
  if (eq.kind === 'energy') next.energy = Math.min(10, next.energy + eq.power);
  return next;
}

/* ------------------------------------------------------------------ */
/* Battle flow                                                         */
/* ------------------------------------------------------------------ */

export function createBattle(
  mode: 'normal' | 'deck' | 'ranked',
  playerCards: string[],
  opponentCards: string[],
  battleId: string,
): BattleState {
  // Speed matters: the faster active fighter opens the battle.
  const playerSpeed = getTcgCharacter(playerCards[0]).stats.speed;
  const opponentSpeed = getTcgCharacter(opponentCards[0]).stats.speed;
  return {
    battleId,
    mode,
    player: makeSide('You', playerCards),
    opponent: makeSide('Rival Bot', opponentCards),
    turn: 1,
    toMove: playerSpeed >= opponentSpeed ? 'player' : 'opponent',
    log: [`Battle started — ${playerCards.length} vs ${opponentCards.length} fighters.`],
    winner: null,
    over: false,
  };
}

function activeOf(side: BattleSide): FighterState {
  return side.fighters[side.activeIndex];
}

function otherSide(state: BattleState, who: 'player' | 'opponent'): 'player' | 'opponent' {
  return who === 'player' ? 'opponent' : 'player';
}

/** Check a fighter's upgrade/transform condition. Returns true if it fires. */
export function checkTransform(f: FighterState, ownedAdvanced: boolean): boolean {
  if (f.transformed || !ownedAdvanced) return false;
  const c = getTcgCharacter(f.cardId);
  const u = c.upgrade;
  switch (u.kind) {
    case 'lowHp':
      return f.hp / f.maxHp <= u.threshold;
    case 'ultimateUsed':
      return f.ultimateUsed;
    case 'roundsSurvived':
      return f.roundsActive >= u.threshold;
    case 'koScored':
      return f.kos >= u.threshold;
    default:
      return false;
  }
}

function applyTransform(f: FighterState): FighterState {
  return { ...f, transformed: true, attackBoost: Math.min(BATTLE_RULES.maxAttackBoostPct, f.attackBoost + 25), hp: Math.min(f.maxHp, f.hp + 15) };
}

/** Resolve one attack action. Returns the new state. */
export function doAttack(
  state: BattleState,
  who: 'player' | 'opponent',
  ability: Ability | null,
): BattleState {
  if (state.over) return state;
  const me = state[who];
  const foe = state[otherSide(state, who)];
  const atkF = activeOf(me);
  const defF = activeOf(foe);
  const atkC = getTcgCharacter(atkF.cardId);
  const defC = getTcgCharacter(defF.cardId);

  if (ability && atkF.silencedTurns > 0) {
    return { ...state, log: [...state.log, `${atkC.cardId} is silenced and cannot use abilities.`] };
  }
  if (ability && atkF.energy < ability.cost) {
    return { ...state, log: [...state.log, `Not enough energy for ${ability.name}.`] };
  }

  const log = [...state.log];
  const nextAtk = { ...atkF };
  const nextDef = { ...defF };

  // Spend energy.
  if (ability) {
    nextAtk.energy -= ability.cost;
    if (ability.id.endsWith('-u')) nextAtk.ultimateUsed = true;
  }

  // Ability effects that are not direct damage.
  let flat = 0;
  let boostPct = 0;
  if (ability) {
    switch (ability.kind) {
      case 'damage':
        flat = ability.power;
        break;
      case 'heal':
        nextAtk.hp = Math.min(nextAtk.maxHp, nextAtk.hp + ability.power);
        log.push(`${me.name}'s ${getName(atkF)} used ${ability.name} (+${ability.power} HP).`);
        break;
      case 'shield':
        nextAtk.shield += ability.power;
        log.push(`${me.name}'s ${getName(atkF)} used ${ability.name} (shield ${ability.power}).`);
        break;
      case 'energy':
        if (ability.power > 0 && ability.name.includes('Blackout')) {
          nextDef.energy = Math.max(0, nextDef.energy - ability.power);
        } else {
          nextAtk.energy = Math.min(10, nextAtk.energy + ability.power);
        }
        log.push(`${me.name}'s ${getName(atkF)} used ${ability.name}.`);
        break;
      case 'debuff':
        nextDef.debuff = ability.power;
        log.push(`${me.name}'s ${getName(atkF)} used ${ability.name} (rival attack −${ability.power}%).`);
        break;
      case 'counter':
        nextAtk.counter += ability.power;
        log.push(`${me.name}'s ${getName(atkF)} used ${ability.name} (reflect ${ability.power}).`);
        break;
      case 'status':
        nextDef.silencedTurns = ability.power;
        log.push(`${me.name}'s ${getName(atkF)} used ${ability.name} (rival silenced).`);
        break;
      case 'rally':
        boostPct = ability.power;
        nextAtk.attackBoost = Math.min(BATTLE_RULES.maxAttackBoostPct, nextAtk.attackBoost + ability.power);
        log.push(`${me.name}'s ${getName(atkF)} used ${ability.name} (+${ability.power}% attack).`);
        break;
      case 'transform':
        nextAtk.attackBoost = Math.min(BATTLE_RULES.maxAttackBoostPct, nextAtk.attackBoost + ability.power);
        nextAtk.hp = Math.min(nextAtk.maxHp, nextAtk.hp + 20);
        log.push(`${me.name}'s ${getName(atkF)} used ${ability.name} — transformed!`);
        break;
      default:
        break;
    }
  }

  // Deal damage (basic attack always happens alongside a damage ability).
  // A status passive on the defender ("rival attack −X%") also weakens the
  // attacker while that card is active.
  const defenderPassiveDebuff = defC.passive.kind === 'debuff' ? defC.passive.power : 0;
  const attackerStateForDamage = { ...nextAtk, debuff: Math.max(nextAtk.debuff, defenderPassiveDebuff) };
  const damage = computeDamage({
    attacker: atkC,
    defender: defC,
    attackerState: attackerStateForDamage,
    defenderState: nextDef,
    abilityFlat: flat,
    abilityBoostPct: boostPct,
  });
  let dealt = damage;
  if (nextDef.shield > 0) {
    const blocked = Math.min(nextDef.shield, dealt);
    nextDef.shield -= blocked;
    dealt -= blocked;
  }
  nextDef.hp = Math.max(0, nextDef.hp - dealt);
  log.push(
    `${me.name}'s ${getName(atkF)} hit ${foe.name}'s ${getName(defF)} for ${dealt} damage${ability ? ` (${ability.name})` : ''}.`,
  );

  // Counter reflect.
  if (nextDef.counter > 0 && dealt > 0) {
    const reflected = Math.min(nextDef.counter, dealt);
    nextAtk.hp = Math.max(0, nextAtk.hp - reflected);
    nextDef.counter = 0;
    log.push(`${foe.name}'s ${getName(defF)} reflected ${reflected} damage back!`);
  }

  // KO handling: if the defender fainted, the attacker scores a KO.
  let nextMe = { ...me, fighters: replaceFighter(me.fighters, me.activeIndex, nextAtk) };
  const nextFoe = { ...foe, fighters: replaceFighter(foe.fighters, foe.activeIndex, nextDef) };
  if (nextDef.hp <= 0) {
    nextAtk.kos += 1;
    nextMe = { ...nextMe, fighters: replaceFighter(nextMe.fighters, nextMe.activeIndex, nextAtk) };
    log.push(`${foe.name}'s ${getName(defF)} is out!`);
  }
  if (nextAtk.hp <= 0) {
    log.push(`${me.name}'s ${getName(atkF)} is out!`);
  }

  const next: BattleState = {
    ...state,
    [who]: nextMe,
    [otherSide(state, who)]: nextFoe,
    log,
    toMove: otherSide(state, who),
  };
  return resolveFaints(next);
}

function getName(f: FighterState): string {
  return getCard(f.cardId).name;
}

function replaceFighter(fighters: FighterState[], idx: number, next: FighterState): FighterState[] {
  const copy = fighters.slice();
  copy[idx] = next;
  return copy;
}

/** If an active fighter fainted, auto-switch to the healthiest bench fighter. */
function resolveFaints(state: BattleState): BattleState {
  let next = { ...state };
  for (const who of ['player', 'opponent'] as const) {
    const side = next[who];
    const active = side.fighters[side.activeIndex];
    if (active.hp > 0) continue;
    const alive = side.fighters
      .map((f, i) => ({ f, i }))
      .filter(({ f, i }) => f.hp > 0 && i !== side.activeIndex)
      .sort((a, b) => b.f.hp - a.f.hp);
    if (alive.length === 0) {
      const winner = who === 'player' ? 'opponent' : 'player';
      return { ...next, over: true, winner, log: [...next.log, `${side.name} has no fighters left — ${winner === 'player' ? 'You win!' : 'Rival Bot wins.'}`] };
    }
    const pick = alive[0];
    next = {
      ...next,
      [who]: { ...side, activeIndex: pick.i, bench: side.fighters.map((_, i) => i).filter((i) => i !== pick.i && side.fighters[i].hp > 0) },
      log: [...next.log, `${side.name} sends out ${getCard(pick.f.cardId).name}.`],
    };
  }
  return next;
}

/** Switch the active fighter. Costs energy; damage stays on benched fighters. */
export function switchFighter(state: BattleState, who: 'player' | 'opponent', toIndex: number): BattleState {
  if (state.over) return state;
  const side = state[who];
  const active = side.fighters[side.activeIndex];
  if (toIndex === side.activeIndex) return state;
  const target = side.fighters[toIndex];
  if (!target || target.hp <= 0) return state;
  if (active.energy < BATTLE_RULES.switchCost) {
    return { ...state, log: [...state.log, `Not enough energy to switch (needs ${BATTLE_RULES.switchCost}).`] };
  }
  const nextActive = { ...active, energy: active.energy - BATTLE_RULES.switchCost };
  const nextSide: BattleSide = {
    ...side,
    activeIndex: toIndex,
    fighters: replaceFighter(side.fighters, side.activeIndex, nextActive),
    bench: side.fighters.map((_, i) => i).filter((i) => i !== toIndex && side.fighters[i].hp > 0),
  };
  return {
    ...state,
    [who]: nextSide,
    toMove: otherSide(state, who),
    log: [...state.log, `${side.name} switches to ${getTcgCharacter(target.cardId).cardId} (−${BATTLE_RULES.switchCost} energy).`],
  };
}

/** End of round: energy regen, equipment rolls (independent per side),
 *  passive ticks, transform checks. */
export function endRound(
  state: BattleState,
  rng: () => number,
  ownedAdvanced: (cardId: string) => boolean,
): BattleState {
  if (state.over) return state;
  const applySide = (side: BattleSide): BattleSide => {
    const eq = rollEquipment(rng);
    const fighters = side.fighters.map((f) => {
      let next = { ...f };
      // passive shield tick
      const block = passiveBlock(next);
      if (block > 0) next = { ...next, shield: next.shield + block };
      // passive heal tick
      const c = getTcgCharacter(next.cardId);
      if (c.passive.kind === 'heal') next = { ...next, hp: Math.min(next.maxHp, next.hp + c.passive.power) };
      if (c.passive.kind === 'energy') next = { ...next, energy: Math.min(10, next.energy + c.passive.power) };
      next = { ...next, energy: Math.min(10, next.energy + BATTLE_RULES.energyPerTurn), roundsActive: next.roundsActive + 1 };
      if (next.silencedTurns > 0) next = { ...next, silencedTurns: next.silencedTurns - 1 };
      next = { ...next, debuff: 0 };
      return next;
    });
    // equipment applies to the active fighter only
    const activeIdx = side.activeIndex;
    const withEq = fighters.slice();
    withEq[activeIdx] = applyEquipment(withEq[activeIdx], eq);
    // transform checks (temporary — never consumes the card)
    const final = withEq.map((f) => {
      if (f.hp > 0 && checkTransform(f, ownedAdvanced(f.cardId))) {
        return applyTransform(f);
      }
      return f;
    });
    return { ...side, fighters: final, equipment: eq };
  };
  const player = applySide(state.player);
  const opponent = applySide(state.opponent);
  const log = [
    ...state.log,
    `Round ${state.turn} ends — equipment: You got "${player.equipment?.label}", Rival got "${opponent.equipment?.label}".`,
  ];
  return { ...state, player, opponent, turn: state.turn + 1, toMove: 'player', log };
}

/* ------------------------------------------------------------------ */
/* Bot AI — score every legal move, add noise, play the best.          */
/* ------------------------------------------------------------------ */

export function botChooseMove(state: BattleState, rng: () => number): { ability: Ability | null; switchTo: number | null } {
  const side = state.opponent;
  const active = side.fighters[side.activeIndex];
  const c = getTcgCharacter(active.cardId);
  const foe = state.player.fighters[state.player.activeIndex];
  const options: { score: number; ability: Ability | null; switchTo: number | null }[] = [];
  // Basic attack.
  options.push({ score: 10 + active.hp * 0.02, ability: null, switchTo: null });
  // Each affordable ability.
  for (const a of [...c.actives, c.ultimate]) {
    if (active.energy < a.cost) continue;
    // Don't stack rally boosts past the point of diminishing returns.
    if ((a.kind === 'rally' || a.kind === 'transform') && active.attackBoost >= 20) continue;
    let score = 12 + a.power * 0.4;
    if (a.kind === 'heal' && active.hp / active.maxHp > 0.7) score -= 8;
    if (a.kind === 'heal' && active.hp / active.maxHp < 0.4) score += 10;
    if (foe.hp < 25 && a.kind === 'damage') score += 8;
    options.push({ score, ability: a, switchTo: null });
  }
  // Switch if the active fighter is nearly out and a healthier bench exists.
  if (active.hp / active.maxHp < 0.3) {
    const best = side.fighters
      .map((f, i) => ({ f, i }))
      .filter(({ f, i }) => i !== side.activeIndex && f.hp > active.hp)
      .sort((a, b) => b.f.hp - a.f.hp)[0];
    if (best) options.push({ score: 18, ability: null, switchTo: best.i });
  }
  let best = options[0];
  for (const o of options) {
    const noisy = o.score + rng() * BATTLE_RULES.botNoise;
    if (noisy > best.score + rng() * BATTLE_RULES.botNoise * 0.5) best = o;
  }
  return { ability: best.ability, switchTo: best.switchTo };
}

/* ------------------------------------------------------------------ */
/* Balance simulation — round-robin all-vs-all auto-battles.           */
/* ------------------------------------------------------------------ */

export interface SimResult {
  cardId: string;
  wins: number;
  battles: number;
  winRate: number;
  rarity: string;
  tuned: boolean;
  finalAttack: number;
  finalHp: number;
}

/**
 * Run the round-robin sim. Auto-tunes stats within a ±10% band when a
 * character lands outside the 35–65% win-rate band, then re-runs. Never
 * changes a character's identity (role / abilities / rarity).
 */
export function runBalanceSim(
  simsPerPairing = 40,
  seed = 20261201,
): { results: SimResult[]; tuned: string[]; iterations: number } {
  // Work on a mutable copy of stats so tuning never mutates the roster.
  const stats = new Map<string, TcgStats>();
  for (const c of TCG_CHARACTERS) {
    stats.set(c.cardId, { ...c.stats });
  }
  const tuned = new Set<string>();
  let results: SimResult[] = [];
  let iterations = 0;

  for (let iter = 0; iter < 6; iter++) {
    iterations = iter + 1;
    const wins = new Map<string, number>();
    const total = new Map<string, number>();
    const ids = TCG_CHARACTERS.map((c) => c.cardId);
    const rng = mulberry32(seed + iter * 7919);
    for (let i = 0; i < ids.length; i++) {
      for (let j = i + 1; j < ids.length; j++) {
        for (let s = 0; s < simsPerPairing; s++) {
          // First move is speed-weighted (matching the real engine, where
          // the faster fighter opens): with symmetric damage the first
          // mover would otherwise win every equal matchup.
          const pFirst = Math.min(0.65, Math.max(0.35, 0.5 + (stats.get(ids[i])!.speed - stats.get(ids[j])!.speed) * 0.03));
          const winner = autoBattleWithStats(ids[i], ids[j], stats, rng() < pFirst, rng);
          total.set(ids[i], (total.get(ids[i]) ?? 0) + 1);
          total.set(ids[j], (total.get(ids[j]) ?? 0) + 1);
          if (winner === 'a') wins.set(ids[i], (wins.get(ids[i]) ?? 0) + 1);
          else wins.set(ids[j], (wins.get(ids[j]) ?? 0) + 1);
        }
      }
    }
    results = ids.map((id) => {
      const t = total.get(id) ?? 1;
      const w = wins.get(id) ?? 0;
      const c = getTcgCharacter(id);
      const st = stats.get(id)!;
      return {
        cardId: id,
        wins: w,
        battles: t,
        winRate: w / t,
        rarity: c.rarity,
        tuned: tuned.has(id),
        finalAttack: st.attack,
        finalHp: st.hp,
      };
    });
    // Auto-tune outliers within a ±10% band.
    let anyTuned = false;
    for (const r of results) {
      const st = stats.get(r.cardId)!;
      const base = getTcgCharacter(r.cardId).stats;
      if (r.winRate > 0.65 && st.attack > base.attack * 0.85) {
        st.attack = Math.max(Math.round(base.attack * 0.85), st.attack - 2);
        st.hp = Math.max(Math.round(base.hp * 0.85), st.hp - 4);
        tuned.add(r.cardId);
        anyTuned = true;
      } else if (r.winRate < 0.35 && st.attack < base.attack * 1.15) {
        st.attack = Math.min(Math.round(base.attack * 1.15), st.attack + 2);
        st.hp = Math.min(Math.round(base.hp * 1.15), st.hp + 4);
        tuned.add(r.cardId);
        anyTuned = true;
      }
    }
    if (!anyTuned) break;
  }
  return { results, tuned: [...tuned], iterations };
}

/** Exported for tests: one seeded sim duel between two characters. */
export function simDuel(aId: string, bId: string, aFirst: boolean): 'a' | 'b' {
  const stats = new Map<string, TcgStats>();
  for (const c of TCG_CHARACTERS) stats.set(c.cardId, { ...c.stats });
  return autoBattleWithStats(aId, bId, stats, aFirst, mulberry32(hashString(aId + bId)));
}

function autoBattleWithStats(aId: string, bId: string, stats: Map<string, TcgStats>, aFirst: boolean, rng: () => number): 'a' | 'b' {
  const aStats = stats.get(aId)!;
  const bStats = stats.get(bId)!;
  // Mini-engine: models the full kit (passives, reflect, silence, rally,
  // debuff, shields, heals) so every role is measured on what it actually
  // does — a damage-only sim made damage-ability roles dominate.
  type SimFighter = {
    hp: number; maxHp: number; energy: number; shield: number; counter: number;
    attackBoost: number; debuff: number; silencedTurns: number; id: string;
  };
  const mk = (id: string, st: TcgStats): SimFighter => ({
    hp: st.hp, maxHp: st.hp, energy: BATTLE_RULES.startingEnergy, shield: 0,
    counter: 0, attackBoost: 0, debuff: 0, silencedTurns: 0, id,
  });
  let a = mk(aId, aStats);
  let b = mk(bId, bStats);
  let attackerFirst = aFirst;

  const passiveAttackBoost = (id: string): number => {
    const p = getTcgCharacter(id).passive;
    return p.kind === 'rally' ? p.power : 0;
  };
  const passiveDebuff = (id: string): number => {
    const p = getTcgCharacter(id).passive;
    return p.kind === 'debuff' ? p.power : 0;
  };

  const takeTurn = (atk: SimFighter, def: SimFighter): { atk: SimFighter; def: SimFighter } => {
    const atkC = getTcgCharacter(atk.id);
    const defC = getTcgCharacter(def.id);
    const atkStats = atk.id === aId ? aStats : bStats;
    const defStats = def.id === aId ? aStats : bStats;
    let nextAtk = { ...atk };
    let nextDef = { ...def };

    // Passive ticks.
    const p = atkC.passive;
    if (p.kind === 'heal') nextAtk = { ...nextAtk, hp: Math.min(nextAtk.maxHp, nextAtk.hp + p.power) };
    else if (p.kind === 'shield') nextAtk = { ...nextAtk, shield: nextAtk.shield + p.power };
    else if (p.kind === 'energy') nextAtk = { ...nextAtk, energy: Math.min(10, nextAtk.energy + p.power) };
    else if (p.kind === 'counter') nextAtk = { ...nextAtk, counter: nextAtk.counter + p.power };

    // Choose the best affordable ability.
    const all = [...atkC.actives, atkC.ultimate];
    const affordable = nextAtk.silencedTurns > 0 ? [] : all.filter((ab) => ab.cost <= nextAtk.energy);
    const hurt = nextAtk.hp / nextAtk.maxHp < 0.55;
    const heal = hurt ? affordable.find((ab) => ab.kind === 'heal') : undefined;
    const shield = !heal && nextAtk.shield === 0 ? affordable.find((ab) => ab.kind === 'shield') : undefined;
    const rally = !heal && !shield && nextAtk.attackBoost < 20
      ? affordable.find((ab) => ab.kind === 'rally' || ab.kind === 'transform')
      : undefined;
    const damage = !heal && !shield && !rally
      ? affordable.filter((ab) => ab.kind === 'damage').sort((x, y) => y.power - x.power)[0]
      : undefined;
    const counterAb = !heal && !shield && !rally && !damage ? affordable.find((ab) => ab.kind === 'counter') : undefined;
    const debuffAb = !heal && !shield && !rally && !damage && !counterAb ? affordable.find((ab) => ab.kind === 'debuff') : undefined;
    const statusAb = !heal && !shield && !rally && !damage && !counterAb && !debuffAb ? affordable.find((ab) => ab.kind === 'status') : undefined;
    const energyAb = !heal && !shield && !rally && !damage && !counterAb && !debuffAb && !statusAb
      ? affordable.find((ab) => ab.kind === 'energy')
      : undefined;
    const chosen = heal ?? shield ?? rally ?? damage ?? counterAb ?? debuffAb ?? statusAb ?? energyAb;

    let flat = 0;
    if (chosen) {
      nextAtk = { ...nextAtk, energy: nextAtk.energy - chosen.cost };
      switch (chosen.kind) {
        case 'damage': flat = chosen.power; break;
        case 'heal': nextAtk = { ...nextAtk, hp: Math.min(nextAtk.maxHp, nextAtk.hp + chosen.power) }; break;
        case 'shield': nextAtk = { ...nextAtk, shield: nextAtk.shield + chosen.power }; break;
        case 'counter': nextAtk = { ...nextAtk, counter: nextAtk.counter + chosen.power }; break;
        case 'debuff': nextDef = { ...nextDef, debuff: chosen.power }; break;
        case 'status': nextDef = { ...nextDef, silencedTurns: chosen.power }; break;
        case 'rally': nextAtk = { ...nextAtk, attackBoost: Math.min(BATTLE_RULES.maxAttackBoostPct, nextAtk.attackBoost + chosen.power) }; break;
        case 'transform': nextAtk = { ...nextAtk, attackBoost: Math.min(BATTLE_RULES.maxAttackBoostPct, nextAtk.attackBoost + chosen.power), hp: Math.min(nextAtk.maxHp, nextAtk.hp + 20) }; break;
        case 'energy':
          if (chosen.name.includes('Blackout')) nextDef = { ...nextDef, energy: Math.max(0, nextDef.energy - chosen.power) };
          else nextAtk = { ...nextAtk, energy: Math.min(10, nextAtk.energy + chosen.power) };
          break;
        default: break;
      }
    }

    const atkState = {
      ...makeFighter(atk.id), hp: nextAtk.hp, maxHp: nextAtk.maxHp, energy: nextAtk.energy,
      // The attacker's own debuff (set by a debuff ability) and the
      // defender's status passive both weaken this attack.
      attackBoost: nextAtk.attackBoost + passiveAttackBoost(atk.id),
      debuff: Math.max(nextAtk.debuff, passiveDebuff(def.id)),
    };
    const defState = {
      ...makeFighter(def.id), hp: nextDef.hp, maxHp: nextDef.maxHp, energy: nextDef.energy, debuff: 0,
    };
    let dmg = computeDamage({
      attacker: { ...atkC, stats: atkStats },
      defender: { ...defC, stats: defStats },
      attackerState: atkState,
      defenderState: defState,
      abilityFlat: flat,
      abilityBoostPct: 0,
    });
    // Small per-hit variance (±10%) so win rates are smooth, not step
    // functions of discrete time-to-KO thresholds — otherwise the tuner
    // oscillates between 0% and 100% matchups.
    dmg = Math.max(1, Math.round(dmg * (0.9 + rng() * 0.2)));
    if (nextDef.shield > 0) {
      const blocked = Math.min(nextDef.shield, dmg);
      nextDef = { ...nextDef, shield: nextDef.shield - blocked };
      dmg -= blocked;
    }
    nextDef = { ...nextDef, hp: Math.max(0, nextDef.hp - dmg) };
    // Counter reflect.
    if (nextDef.counter > 0 && dmg > 0) {
      const reflected = Math.min(nextDef.counter, dmg);
      nextAtk = { ...nextAtk, hp: Math.max(0, nextAtk.hp - reflected) };
      nextDef = { ...nextDef, counter: 0 };
    }
    // Debuff and silence last for the affected fighter's next turn, then
    // clear. (They are set on the defender here and consumed on its turn.)
    nextAtk = { ...nextAtk, debuff: 0, silencedTurns: Math.max(0, nextAtk.silencedTurns - 1) };
    return { atk: nextAtk, def: nextDef };
  };

  for (let turn = 0; turn < 80; turn++) {
    const atkFirst = attackerFirst;
    const res = atkFirst ? takeTurn(a, b) : takeTurn(b, a);
    if (atkFirst) {
      a = res.atk;
      b = res.def;
    } else {
      b = res.atk;
      a = res.def;
    }
    if (b.hp <= 0) return 'a';
    if (a.hp <= 0) return 'b';
    a = { ...a, energy: Math.min(10, a.energy + 1) };
    b = { ...b, energy: Math.min(10, b.energy + 1) };
    attackerFirst = !attackerFirst;
  }
  return a.hp >= b.hp ? 'a' : 'b';
}
