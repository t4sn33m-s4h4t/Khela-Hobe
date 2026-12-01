/**
 * Server-side game logic: pack rolls, damage, equipment, Elo, battle engine.
 * All randomness uses crypto.getRandomValues (via secureRandom) — never
 * Math.random() — and no client-supplied number is ever trusted.
 */
import {
  BATTLE_RULES, ECONOMY, EDITION_RATES, EQUIPMENT_TABLE, PACKS, RANKED_K, RARITY_ORDER,
} from './config.js';
import { secureInt, secureRandom, uid, weightedPick } from './util.js';

const RARITY_INDEX = Object.fromEntries(RARITY_ORDER.map((r, i) => [r, i]));

/* ------------------------------------------------------------------ */
/* Packs                                                               */
/* ------------------------------------------------------------------ */

export function rollRarity(packType, rng, ratesOverride) {
  const def = PACKS[packType];
  const rates = ratesOverride ?? def.rates;
  return weightedPick(Object.entries(rates), rng);
}

export function rollEdition(rng) {
  return weightedPick(Object.entries(EDITION_RATES), rng);
}

/**
 * Server-roll one pack. `charactersByRarity`: Map rarity -> character rows
 * (only published+enabled). Returns instances (without owner).
 */
export function rollPack(packType, charactersByRarity, rng = secureRandom, ratesOverride = null) {
  const def = PACKS[packType];
  if (!def) throw new Error(`Unknown pack type: ${packType}`);
  const now = new Date().toISOString();
  const out = [];
  for (let i = 0; i < def.cardsPerPack; i++) {
    let rarity = rollRarity(packType, rng, ratesOverride);
    if (def.guarantee && i === 0 && RARITY_INDEX[rarity] < RARITY_INDEX[def.guarantee]) {
      rarity = def.guarantee;
    }
    const pool = charactersByRarity.get(rarity) ?? [];
    const all = [...charactersByRarity.values()].flat();
    const pickFrom = pool.length > 0 ? pool : all;
    const card = pickFrom[secureInt(pickFrom.length)];
    out.push({
      instanceId: uid('card'),
      characterId: card.id,
      rarity,
      edition: rollEdition(rng),
      acquiredAt: now,
      acquiredVia: `pack:${packType}`,
    });
  }
  return out;
}

/** Starter pack: one card of each fame band 3,2,2,1,1 (mirrors packs.ts). */
export function rollStarterPack(characters, rng = secureRandom) {
  const now = new Date().toISOString();
  const out = [];
  for (const fame of [3, 2, 2, 1, 1]) {
    const group = characters.filter((c) => c.fame === fame);
    const card = group[secureInt(group.length)];
    out.push({
      instanceId: uid('card'), characterId: card.id, rarity: card.rarity,
      edition: 'Standard', acquiredAt: now, acquiredVia: 'starter',
    });
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Damage — mirrors src/game/tcg/battle.ts computeDamage exactly:      */
/*   raw = 8 + max(0, attack - defence*0.7) + abilityFlat               */
/*   damage = min(raw, 35% of defender max HP), min 1                   */
/* ------------------------------------------------------------------ */

export function computeDamage({ attacker, defender, attackerState, defenderState, abilityFlat = 0, abilityBoostPct = 0 }) {
  const attack = attacker.attack * (1 + (attackerState.attackBoost + abilityBoostPct) / 100);
  const effectiveAttack = attack * (1 - (attackerState.debuff ?? 0) / 100);
  const raw = BATTLE_RULES.baseDamage
    + Math.max(0, effectiveAttack - defender.defence * BATTLE_RULES.defenceFactor)
    + abilityFlat;
  const capped = Math.min(raw, BATTLE_RULES.maxDamageShare * defenderState.maxHp);
  return Math.max(1, Math.floor(capped));
}

/* ------------------------------------------------------------------ */
/* Equipment                                                           */
/* ------------------------------------------------------------------ */

export function rollEquipment(rng = secureRandom) {
  return weightedPick(EQUIPMENT_TABLE.map((e) => [e, e.weight]), rng);
}

export function applyEquipment(fighter, eq) {
  const next = { ...fighter };
  if (eq.kind === 'heal') next.hp = Math.min(next.maxHp, next.hp + eq.power);
  if (eq.kind === 'attack') next.attackBoost = Math.min(BATTLE_RULES.maxAttackBoostPct, next.attackBoost + eq.power);
  if (eq.kind === 'defence') next.shield += eq.power;
  if (eq.kind === 'energy') next.energy = Math.min(BATTLE_RULES.maxEnergy, next.energy + eq.power);
  return next;
}

/* ------------------------------------------------------------------ */
/* Elo                                                                 */
/* ------------------------------------------------------------------ */

export function eloAfter(rating, opponentRating, won, k = RANKED_K) {
  const expected = 1 / (1 + Math.pow(10, (opponentRating - rating) / 400));
  return Math.max(0, Math.round(rating + k * ((won ? 1 : 0) - expected)));
}

/** Human-readable battle result log line: "tasneem won against jabid". */
export function battleResultLine(winner, loser) {
  return `${winner} won against ${loser}`;
}

/* ------------------------------------------------------------------ */
/* Battle engine (server-authoritative 1v1, 3 fighters per side)       */
/* ------------------------------------------------------------------ */

export function makeFighter(character, instanceId, abilities) {
  return {
    cardId: character.id,
    instanceId,
    name: character.name,
    hp: character.hp,
    maxHp: character.hp,
    attack: character.attack,
    defence: character.defence,
    speed: character.speed,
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
    abilities: {
      actives: abilities.filter((a) => a.kind === 'active' || a.kind === 'signature'),
      passive: abilities.find((a) => a.kind === 'passive') ?? null,
      ultimate: abilities.find((a) => a.kind === 'ultimate') ?? null,
    },
  };
}

function sideFor(player, fighters) {
  return {
    userId: player.userId,
    username: player.username,
    fighters,
    activeIndex: 0,
    equipment: rollEquipment(),
    equipmentUsed: false,
  };
}

/** Create a fresh battle state from two matched players and their teams. */
export function createBattleState(battleId, players) {
  // players: [{userId, username, fighters: Fighter[]}]
  const sides = players.map((p) => sideFor(p, p.fighters));
  const first = sides[0].fighters[0].speed >= sides[1].fighters[0].speed ? sides[0] : sides[1];
  return {
    battleId,
    mode: '1v1',
    ranked: true,
    sides,
    turnUserId: first.userId,
    turn: 1,
    log: [`Battle started — ${sides[0].username} vs ${sides[1].username}.`],
    winnerUserId: null,
    over: false,
    snatched: {},
  };
}

function getSide(state, userId) {
  return state.sides.find((s) => s.userId === userId);
}
function otherSide(state, userId) {
  return state.sides.find((s) => s.userId !== userId);
}
function activeFighter(side) {
  return side.fighters[side.activeIndex];
}

function findAbility(fighter, abilityId) {
  if (!abilityId) return null;
  const all = [...fighter.abilities.actives];
  if (fighter.abilities.ultimate) all.push(fighter.abilities.ultimate);
  return all.find((a) => a.id === abilityId) ?? null;
}

/** Start-of-turn upkeep for the side whose turn begins: energy, equipment, passive ticks. */
function startTurnUpkeep(state, userId) {
  const side = getSide(state, userId);
  const f = activeFighter(side);
  let next = { ...f, energy: Math.min(BATTLE_RULES.maxEnergy, f.energy + BATTLE_RULES.energyPerTurn) };
  if (next.silencedTurns > 0) next = { ...next, silencedTurns: next.silencedTurns - 1 };
  next = { ...next, debuff: 0, roundsActive: next.roundsActive + 1 };
  const passive = f.abilities.passive;
  if (passive) {
    if (passive.ability_kind === 'shield') next = { ...next, shield: next.shield + passive.power };
    if (passive.ability_kind === 'heal') next = { ...next, hp: Math.min(next.maxHp, next.hp + passive.power) };
    if (passive.ability_kind === 'energy') next = { ...next, energy: Math.min(BATTLE_RULES.maxEnergy, next.energy + passive.power) };
  }
  side.fighters = side.fighters.map((x, i) => (i === side.activeIndex ? next : x));
}

/** If an active fighter fainted, auto-switch to the healthiest alive bench fighter. Returns winner userId or null. */
function resolveFaints(state) {
  for (const side of state.sides) {
    const active = activeFighter(side);
    if (active.hp > 0) continue;
    const alive = side.fighters
      .map((f, i) => ({ f, i }))
      .filter(({ f, i }) => f.hp > 0 && i !== side.activeIndex)
      .sort((a, b) => b.f.hp - a.f.hp);
    if (alive.length === 0) {
      const winner = otherSide(state, side.userId);
      return winner.userId;
    }
    side.activeIndex = alive[0].i;
    state.log.push(`${side.username} sends out ${alive[0].f.name}.`);
  }
  return null;
}

function endTurn(state, actingUserId) {
  const foe = otherSide(state, actingUserId);
  state.turnUserId = foe.userId;
  state.turn += 1;
  startTurnUpkeep(state, foe.userId);
}

/**
 * Apply one validated action. Throws an Error with a short code on any
 * illegal/tampered action; the caller turns it into a 4xx response.
 * `action`: {type, abilityId?, toIndex?}
 */
export function applyBattleAction(state, userId, action) {
  if (state.over) throw new Error('battle_over');
  if (state.turnUserId !== userId) throw new Error('not_your_turn');
  const me = getSide(state, userId);
  const foe = otherSide(state, userId);
  if (!me || !foe) throw new Error('not_a_participant');
  const atk = activeFighter(me);
  const def = activeFighter(foe);

  if (action.type === 'forfeit') {
    state.over = true;
    state.winnerUserId = foe.userId;
    state.log.push(`${battleResultLine(foe.username, me.username)} by forfeit.`);
    return state;
  }

  if (action.type === 'switch') {
    const toIndex = action.toIndex;
    if (!Number.isInteger(toIndex) || toIndex < 0 || toIndex >= me.fighters.length) throw new Error('invalid_switch_target');
    if (toIndex === me.activeIndex) throw new Error('already_active');
    const target = me.fighters[toIndex];
    if (!target || target.hp <= 0) throw new Error('switch_target_fainted');
    if (atk.energy < BATTLE_RULES.switchCost) throw new Error('not_enough_energy');
    me.fighters[me.activeIndex] = { ...atk, energy: atk.energy - BATTLE_RULES.switchCost };
    me.activeIndex = toIndex;
    state.log.push(`${me.username} switches to ${target.name} (−${BATTLE_RULES.switchCost} energy).`);
    endTurn(state, userId);
    return state;
  }

  if (action.type === 'use-equipment') {
    if (!me.equipment || me.equipmentUsed) throw new Error('no_equipment');
    const eq = me.equipment;
    me.fighters[me.activeIndex] = applyEquipment(atk, eq);
    me.equipmentUsed = true;
    me.equipment = rollEquipment();
    state.log.push(`${me.username} uses ${eq.label}.`);
    endTurn(state, userId);
    return state;
  }

  if (action.type !== 'attack' && action.type !== 'ability') throw new Error('unknown_action');
  if (action.type === 'ability' && !action.abilityId) throw new Error('ability_required');

  // Any client-supplied damage/HP/energy numbers are ignored — the server
  // computes everything from the stored state and the ability definition.
  if ('damage' in action || 'hp' in action || 'dealt' in action) throw new Error('tampered_action');

  const ability = action.type === 'ability' ? findAbility(atk, action.abilityId) : null;
  if (action.type === 'ability' && !ability) throw new Error('unknown_ability');
  if (ability && atk.silencedTurns > 0) throw new Error('silenced');
  if (ability && atk.energy < ability.cost) throw new Error('not_enough_energy');

  let nextAtk = { ...atk };
  let nextDef = { ...def };
  if (ability) {
    nextAtk.energy -= ability.cost;
    if (ability.id.endsWith('-u')) nextAtk.ultimateUsed = true;
  }
  let flat = 0;
  let boostPct = 0;
  if (ability) {
    switch (ability.ability_kind) {
      case 'damage': flat = ability.power; break;
      case 'heal':
        nextAtk.hp = Math.min(nextAtk.maxHp, nextAtk.hp + ability.power);
        state.log.push(`${me.username}'s ${atk.name} used ${ability.name} (+${ability.power} HP).`);
        break;
      case 'shield':
        nextAtk.shield += ability.power;
        state.log.push(`${me.username}'s ${atk.name} used ${ability.name} (shield ${ability.power}).`);
        break;
      case 'energy':
        if (ability.name.includes('Blackout')) nextDef.energy = Math.max(0, nextDef.energy - ability.power);
        else nextAtk.energy = Math.min(BATTLE_RULES.maxEnergy, nextAtk.energy + ability.power);
        state.log.push(`${me.username}'s ${atk.name} used ${ability.name}.`);
        break;
      case 'debuff':
        nextDef.debuff = ability.power;
        state.log.push(`${me.username}'s ${atk.name} used ${ability.name} (rival attack −${ability.power}%).`);
        break;
      case 'counter':
        nextAtk.counter += ability.power;
        state.log.push(`${me.username}'s ${atk.name} used ${ability.name} (reflect ${ability.power}).`);
        break;
      case 'status':
        nextDef.silencedTurns = ability.power;
        state.log.push(`${me.username}'s ${atk.name} used ${ability.name} (rival silenced).`);
        break;
      case 'rally':
        boostPct = ability.power;
        nextAtk.attackBoost = Math.min(BATTLE_RULES.maxAttackBoostPct, nextAtk.attackBoost + ability.power);
        state.log.push(`${me.username}'s ${atk.name} used ${ability.name} (+${ability.power}% attack).`);
        break;
      case 'transform':
        nextAtk.attackBoost = Math.min(BATTLE_RULES.maxAttackBoostPct, nextAtk.attackBoost + ability.power);
        nextAtk.hp = Math.min(nextAtk.maxHp, nextAtk.hp + 20);
        state.log.push(`${me.username}'s ${atk.name} used ${ability.name} — transformed!`);
        break;
      default: break;
    }
  }
  const defenderPassiveDebuff = def.abilities.passive?.ability_kind === 'debuff' ? def.abilities.passive.power : 0;
  const damage = computeDamage({
    attacker: { attack: atk.attack },
    defender: { defence: def.defence },
    attackerState: { ...nextAtk, debuff: Math.max(nextAtk.debuff, defenderPassiveDebuff) },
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
  state.log.push(`${me.username}'s ${atk.name} hit ${foe.username}'s ${def.name} for ${dealt} damage${ability ? ` (${ability.name})` : ''}.`);
  if (nextDef.counter > 0 && dealt > 0) {
    const reflected = Math.min(nextDef.counter, dealt);
    nextAtk.hp = Math.max(0, nextAtk.hp - reflected);
    nextDef.counter = 0;
    state.log.push(`${foe.username}'s ${def.name} reflected ${reflected} damage back!`);
  }
  me.fighters[me.activeIndex] = nextAtk;
  foe.fighters[foe.activeIndex] = nextDef;
  if (nextDef.hp <= 0) {
    nextAtk.kos += 1;
    me.fighters[me.activeIndex] = nextAtk;
    state.log.push(`${foe.username}'s ${def.name} is out!`);
  }
  if (nextAtk.hp <= 0) state.log.push(`${me.username}'s ${atk.name} is out!`);

  const winner = resolveFaints(state);
  if (winner) {
    state.over = true;
    state.winnerUserId = winner;
    const winnerSide = getSide(state, winner);
    const loserSide = otherSide(state, winner);
    state.log.push(`${battleResultLine(winnerSide.username, loserSide?.username ?? 'opponent')}.`);
    return state;
  }
  endTurn(state, userId);
  return state;
}

/** Coins granted for a battle result, respecting the daily battle cap. */
export function battleCoinsGranted(won, earnedToday) {
  const base = won ? ECONOMY.battleWinCoins : ECONOMY.battleLossCoins;
  return Math.min(base, Math.max(0, ECONOMY.dailyBattleCoinCap - earnedToday));
}
