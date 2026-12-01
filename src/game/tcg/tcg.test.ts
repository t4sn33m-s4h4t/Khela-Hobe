/**
 * Khela Hobe TCG — test suite.
 * Covers: roster generation, pack-rate distribution, deck validation,
 * damage formula, switching/energy costs, upgrade conditions, equipment
 * independence, balance simulation (win-rate band + rarity/power
 * independence), persistence round-trip.
 */
import { describe, expect, it } from 'vitest';
import { CARDS } from '../cards';
import { PACKS } from './config';
import { computeDamage, createBattle, doAttack, endRound, makeFighter, rollEquipment, runBalanceSim, switchFighter, checkTransform } from './battle';
import { validateDeck } from './decks';
import { openPack, rollRarity } from './packs';
import { freshState, grantStarter, parseState, serializeState } from './persistence';
import { getTcgCharacter, rarityFor, roleFor, TCG_CHARACTERS } from './roles';
import { mulberry32, type CardInstance, type Rarity } from './types';
import { grantBattleCoins } from './economy';

describe('roster generation', () => {
  it('generates exactly 60 characters from the fixed roster, none added or removed', () => {
    expect(TCG_CHARACTERS).toHaveLength(60);
    expect(new Set(TCG_CHARACTERS.map((c) => c.cardId))).toEqual(new Set(CARDS.map((c) => c.id)));
  });

  it('gives every character stats, 1–2 actives, a passive, an ultimate and an upgrade condition', () => {
    for (const c of TCG_CHARACTERS) {
      expect(c.stats.hp).toBeGreaterThan(0);
      expect(c.stats.attack).toBeGreaterThan(0);
      expect(c.actives.length).toBeGreaterThanOrEqual(1);
      expect(c.actives.length).toBeLessThanOrEqual(2);
      expect(c.passive).toBeTruthy();
      expect(c.ultimate).toBeTruthy();
      expect(c.ultimate.cost).toBe(8);
      expect(c.upgrade.label.length).toBeGreaterThan(0);
    }
  });

  it('gives fame-3 characters a signature ability', () => {
    for (const card of CARDS.filter((c) => c.fame === 3)) {
      const tcg = getTcgCharacter(card.id);
      expect(tcg.actives.some((a) => a.signature)).toBe(true);
    }
  });

  it('assigns roles deterministically', () => {
    const card = CARDS[0];
    expect(roleFor(card)).toBe(roleFor(card));
    expect(TCG_CHARACTERS.map((c) => c.role).length).toBe(60);
  });

  it('assigns rarity by recognition, with Mythic only for the two most famous', () => {
    const mythics = TCG_CHARACTERS.filter((c) => c.rarity === 'Mythic').map((c) => c.cardId);
    expect(mythics.sort()).toEqual(['mujib', 'yunus']);
    expect(rarityFor(CARDS.find((c) => c.id === 'mujib')!)).toBe('Mythic');
  });
});

describe('pack rates', () => {
  it('rolls rarities roughly matching the configured Basic rates (statistical sanity)', () => {
    const rng = mulberry32(42);
    const counts: Record<Rarity, number> = { Common: 0, Rare: 0, Epic: 0, Legendary: 0, Mythic: 0 };
    const n = 4000;
    for (let i = 0; i < n; i++) counts[rollRarity('basic', rng)]++;
    for (const rarity of Object.keys(PACKS.basic.rates) as Rarity[]) {
      const expected = PACKS.basic.rates[rarity];
      const actual = counts[rarity] / n;
      // ±6 percentage points tolerance at n=4000 (std ~0.8pp for Common).
      expect(Math.abs(actual - expected)).toBeLessThan(0.06);
    }
  });

  it('guarantees at least one Rare+ in every Premium pack and Epic+ in every Legendary pack', () => {
    const rng = mulberry32(7);
    for (let i = 0; i < 200; i++) {
      const premium = openPack('premium', rng);
      expect(premium.some((c) => ['Rare', 'Epic', 'Legendary', 'Mythic'].includes(c.rarity))).toBe(true);
      const legendary = openPack('legendary', rng);
      expect(legendary.some((c) => ['Epic', 'Legendary', 'Mythic'].includes(c.rarity))).toBe(true);
    }
  });

  it('opens exactly 5 unique instances per pack', () => {
    const cards = openPack('basic', mulberry32(1));
    expect(cards).toHaveLength(5);
    expect(new Set(cards.map((c) => c.instanceId)).size).toBe(5);
  });
});

describe('deck validation', () => {
  const owned: CardInstance[] = CARDS.slice(0, 10).flatMap((c, i) => [
    { instanceId: `i${i}a`, cardId: c.id, rarity: 'Common' as const, edition: 'Standard' as const, acquiredAt: '2026-12-01', history: [] },
    { instanceId: `i${i}b`, cardId: c.id, rarity: 'Common' as const, edition: 'Standard' as const, acquiredAt: '2026-12-01', history: [] },
    { instanceId: `i${i}c`, cardId: c.id, rarity: 'Common' as const, edition: 'Standard' as const, acquiredAt: '2026-12-01', history: [] },
    { instanceId: `i${i}d`, cardId: c.id, rarity: 'Common' as const, edition: 'Standard' as const, acquiredAt: '2026-12-01', history: [] },
  ]);

  it('accepts a valid 20-card deck with at most 3 copies of one card', () => {
    // 3 copies each of the first 6 cards + 2 copies of the 7th = 20.
    const ids = [
      ...owned.filter((c) => c.cardId === CARDS[0].id).slice(0, 3),
      ...owned.filter((c) => c.cardId === CARDS[1].id).slice(0, 3),
      ...owned.filter((c) => c.cardId === CARDS[2].id).slice(0, 3),
      ...owned.filter((c) => c.cardId === CARDS[3].id).slice(0, 3),
      ...owned.filter((c) => c.cardId === CARDS[4].id).slice(0, 3),
      ...owned.filter((c) => c.cardId === CARDS[5].id).slice(0, 3),
      ...owned.filter((c) => c.cardId === CARDS[6].id).slice(0, 2),
    ].map((c) => c.instanceId);
    expect(ids).toHaveLength(20);
    expect(validateDeck(ids, owned).valid).toBe(true);
  });

  it('rejects decks that are not exactly 20 cards', () => {
    const ids = owned.slice(0, 19).map((c) => c.instanceId);
    const v = validateDeck(ids, owned);
    expect(v.valid).toBe(false);
    expect(v.errors.join(' ')).toMatch(/exactly 20/);
  });

  it('rejects more than 3 copies of one card', () => {
    const four = owned.filter((c) => c.cardId === CARDS[0].id).map((c) => c.instanceId);
    const rest = owned.filter((c) => c.cardId !== CARDS[0].id).slice(0, 16).map((c) => c.instanceId);
    const v = validateDeck([...four, ...rest], owned);
    expect(v.valid).toBe(false);
    expect(v.errors.join(' ')).toMatch(/Too many copies/);
  });

  it('rejects cards the player does not own', () => {
    const ids = [...owned.slice(0, 19).map((c) => c.instanceId), 'not-owned'];
    expect(validateDeck(ids, owned).valid).toBe(false);
  });
});

describe('damage formula', () => {
  it('deals at least 1 damage and respects the per-hit cap', () => {
    const a = getTcgCharacter('mujib');
    const b = getTcgCharacter('yunus');
    const atk = makeFighter('mujib');
    const def = makeFighter('yunus');
    const dmg = computeDamage({
      attacker: a, defender: b, attackerState: atk, defenderState: def,
      abilityFlat: 500, abilityBoostPct: 0,
    });
    expect(dmg).toBeLessThanOrEqual(0.35 * def.maxHp);
    expect(dmg).toBeGreaterThanOrEqual(1);
  });

  it('defence reduces damage and ability flat damage adds on', () => {
    const a = getTcgCharacter('tarique');
    const b = getTcgCharacter('hasina');
    const atk = makeFighter('tarique');
    const def = makeFighter('hasina');
    const base = computeDamage({ attacker: a, defender: b, attackerState: atk, defenderState: def, abilityFlat: 0, abilityBoostPct: 0 });
    const withFlat = computeDamage({ attacker: a, defender: b, attackerState: atk, defenderState: def, abilityFlat: 10, abilityBoostPct: 0 });
    expect(withFlat).toBeGreaterThan(base);
    const tanky = { ...def };
    const highDef = computeDamage({
      attacker: a,
      defender: { ...b, stats: { ...b.stats, defence: 100 } },
      attackerState: atk, defenderState: tanky, abilityFlat: 0, abilityBoostPct: 0,
    });
    expect(highDef).toBeLessThanOrEqual(base);
  });

  it('a basic attack reduces the defender HP and flips the turn', () => {
    const state = createBattle('normal', ['mujib', 'zia', 'ershad'], ['khaleda', 'hasina', 'tarique'], 'b1');
    const before = state.opponent.fighters[0].hp;
    const next = doAttack(state, 'player', null);
    expect(next.opponent.fighters[0].hp).toBeLessThan(before);
    expect(next.toMove).toBe('opponent');
  });
});

describe('switching and energy', () => {
  it('switching costs 2 energy and damage stays on the benched fighter', () => {
    let state = createBattle('normal', ['mujib', 'zia', 'ershad'], ['khaleda', 'hasina', 'tarique'], 'b2');
    // Opponent hits the player's active fighter first (via a bot-style attack).
    state = doAttack(state, 'opponent', null);
    const damagedHp = state.player.fighters[0].hp;
    expect(damagedHp).toBeLessThan(state.player.fighters[0].maxHp);
    const energyBefore = state.player.fighters[0].energy;
    const switched = switchFighter(state, 'player', 1);
    expect(switched.player.activeIndex).toBe(1);
    expect(switched.player.fighters[0].hp).toBe(damagedHp); // damage persists on bench
    expect(switched.player.fighters[0].energy).toBe(energyBefore - 2);
  });

  it('refuses to switch without enough energy', () => {
    const state = createBattle('normal', ['mujib', 'zia', 'ershad'], ['khaleda', 'hasina', 'tarique'], 'b3');
    const drained = {
      ...state,
      player: { ...state.player, fighters: state.player.fighters.map((f, i) => (i === 0 ? { ...f, energy: 1 } : f)) },
    };
    const next = switchFighter(drained, 'player', 1);
    expect(next.player.activeIndex).toBe(0);
  });
});

describe('upgrade / transform conditions', () => {
  it('fires the low-HP condition only below the threshold and only with an advanced copy owned', () => {
    const lowHp = CARDS.map((c) => getTcgCharacter(c.id)).find((c) => c.upgrade.kind === 'lowHp');
    expect(lowHp).toBeTruthy();
    const f = { ...makeFighter(lowHp!.cardId), hp: Math.floor(makeFighter(lowHp!.cardId).maxHp * 0.3) };
    expect(checkTransform(f, true)).toBe(true);
    expect(checkTransform(f, false)).toBe(false);
    const healthy = { ...makeFighter(lowHp!.cardId) };
    expect(checkTransform(healthy, true)).toBe(false);
  });

  it('does not fire twice once transformed', () => {
    const lowHp = CARDS.map((c) => getTcgCharacter(c.id)).find((c) => c.upgrade.kind === 'lowHp')!;
    const f = { ...makeFighter(lowHp.cardId), hp: 1, transformed: true };
    expect(checkTransform(f, true)).toBe(false);
  });
});

describe('equipment', () => {
  it('rolls equipment independently per player (two streams diverge)', () => {
    const rngA = mulberry32(11);
    const rngB = mulberry32(22);
    const a = Array.from({ length: 30 }, () => rollEquipment(rngA).label);
    const b = Array.from({ length: 30 }, () => rollEquipment(rngB).label);
    // Independent streams must not produce identical sequences.
    expect(a.join('|')).not.toBe(b.join('|'));
    // Both streams still produce a spread of equipment kinds.
    expect(new Set(a).size).toBeGreaterThan(2);
    expect(new Set(b).size).toBeGreaterThan(2);
  });

  it('endRound gives each side its own equipment roll', () => {
    const rng = mulberry32(99);
    let state = createBattle('normal', ['mujib', 'zia', 'ershad'], ['khaleda', 'hasina', 'tarique'], 'b4');
    let same = 0;
    for (let i = 0; i < 40; i++) {
      state = endRound(state, rng, () => true);
      if (state.player.equipment?.label === state.opponent.equipment?.label) same++;
    }
    // If the rolls were shared, they would always match; independent rolls
    // match only by chance (each label ~1/8 of the weight).
    expect(same).toBeLessThan(40);
  });
});

describe('economy caps', () => {
  it('caps daily battle coins', () => {
    const state = freshState();
    let s = state;
    let total = 0;
    for (let i = 0; i < 10; i++) {
      const res = grantBattleCoins(s, true);
      s = res.state;
      total += res.granted;
    }
    expect(total).toBeLessThanOrEqual(300);
  });
});

describe('persistence', () => {
  it('round-trips a state with starter grants through serialize/parse', () => {
    const granted = grantStarter(freshState(), mulberry32(5));
    expect(granted.starterGranted).toBe(true);
    expect(granted.card_instances.length).toBeGreaterThan(0);
    expect(granted.decks).toHaveLength(1);
    expect(granted.decks[0].cards).toHaveLength(20);
    const parsed = parseState(serializeState(granted));
    expect(parsed.card_instances).toHaveLength(granted.card_instances.length);
    expect(parsed.decks[0].cards).toEqual(granted.decks[0].cards);
    expect(parsed.version).toBe(1);
  });

  it('grants the starter only once', () => {
    const once = grantStarter(freshState(), mulberry32(5));
    const twice = grantStarter(once, mulberry32(6));
    expect(twice.card_instances).toHaveLength(once.card_instances.length);
  });
});

describe('balance simulation', () => {
  it('keeps every character win rate within 35–65% and rarity independent of power', () => {
    const { results, tuned } = runBalanceSim(40, 20261201);
    expect(results).toHaveLength(60);
    const worst = results.reduce((m, r) => Math.max(m, Math.abs(r.winRate - 0.5)), 0);
    expect(worst).toBeLessThanOrEqual(0.15);
    for (const r of results) {
      expect(r.winRate).toBeGreaterThanOrEqual(0.35);
      expect(r.winRate).toBeLessThanOrEqual(0.65);
    }
    // Rarity must not predict power: mean win rate per rarity within 8pp.
    const means = (['Common', 'Rare', 'Epic', 'Legendary', 'Mythic'] as Rarity[]).map((rarity) => {
      const rows = results.filter((r) => r.rarity === rarity);
      return rows.reduce((a, x) => a + x.winRate, 0) / rows.length;
    });
    expect(Math.max(...means) - Math.min(...means)).toBeLessThan(0.08);
    // Report tuning for the build log (not an assertion on count).
    expect(Array.isArray(tuned)).toBe(true);
  }, 120000);
});
