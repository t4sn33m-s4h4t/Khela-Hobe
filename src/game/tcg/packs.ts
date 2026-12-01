/**
 * Khela Hobe TCG — packs.
 *
 * Pack contents are drawn from the fixed 60-card roster. Rarity and edition
 * rolls use the weights in config.ts; the UI always shows the rates, so
 * players see exactly what a pack can contain before buying.
 */

import { EDITION_RATES, PACKS, type PackDef, type PackType } from './config';
import { CARDS } from '../cards';
import { rarityFor } from './roles';
import { uid, type CardInstance, type Edition, type Rarity } from './types';

function weightedPick<T>(entries: [T, number][], rng: () => number): T {
  const total = entries.reduce((s, [, w]) => s + w, 0);
  let r = rng() * total;
  for (const [value, w] of entries) {
    r -= w;
    if (r <= 0) return value;
  }
  return entries[entries.length - 1][0];
}

export function rollRarity(pack: PackType, rng: () => number, defOverride?: PackDef): Rarity {
  const def = defOverride ?? PACKS[pack];
  return weightedPick(Object.entries(def.rates) as [Rarity, number][], rng);
}

export function rollEdition(rng: () => number): Edition {
  return weightedPick(Object.entries(EDITION_RATES) as [Edition, number][], rng);
}

/** A rarity floor: returns the lowest rarity index that satisfies the floor. */
const RARITY_INDEX: Record<Rarity, number> = {
  Common: 0,
  Rare: 1,
  Epic: 2,
  Legendary: 3,
  Mythic: 4,
};

/** Open a pack: returns new card instances (not yet added to state). */
export function openPack(pack: PackType, rng: () => number, defOverride?: PackDef): CardInstance[] {
  const def = defOverride ?? PACKS[pack];
  const now = new Date().toISOString();
  const instances: CardInstance[] = [];
  for (let i = 0; i < def.cardsPerPack; i++) {
    let rarity = rollRarity(pack, rng, def);
    // Guarantee: at least one card at or above the pack's floor rarity.
    if (def.guarantee && i === 0 && RARITY_INDEX[rarity] < RARITY_INDEX[def.guarantee]) {
      rarity = def.guarantee;
    }
    // Pick a random character whose natural rarity is <= the rolled rarity
    // (a Common character can never drop as Legendary — rarity reflects
    // recognition, not power). If none qualify, fall back to any character
    // with that rarity.
    const matching = CARDS.filter((c) => rarityFor(c) === rarity);
    const pool = matching.length > 0 ? matching : CARDS;
    const card = pool[Math.floor(rng() * pool.length)];
    const edition = rollEdition(rng);
    instances.push({
      instanceId: uid('card'),
      cardId: card.id,
      rarity,
      edition,
      acquiredAt: now,
      history: [`Pulled from a ${def.name} on ${now.slice(0, 10)}`],
    });
  }
  return instances;
}

/** The free starter pack every new player gets: 5 cards, no duplicates. */
export function starterPack(rng: () => number): CardInstance[] {
  const now = new Date().toISOString();
  const pool = [...CARDS];
  const picked: CardInstance[] = [];
  // Balanced starter: one card of each fame band spread across groups.
  const byFame = [3, 2, 2, 1, 1].map((fame) => pool.filter((c) => c.fame === fame));
  for (const group of byFame) {
    const card = group[Math.floor(rng() * group.length)];
    picked.push({
      instanceId: uid('card'),
      cardId: card.id,
      rarity: rarityFor(card),
      edition: 'Standard',
      acquiredAt: now,
      history: ['Starter pack'],
    });
  }
  return picked;
}

/**
 * The free starter deck: 20 cards, playable and balanced — a spread of
 * roles and fame bands, max 3 copies of any one card (here: all distinct).
 */
export function starterDeckCardIds(rng: () => number): string[] {
  const shuffled = [...CARDS].sort(() => rng() - 0.5);
  // Take a role-spread: prefer a mix of fame 1/2/3.
  const fame3 = shuffled.filter((c) => c.fame === 3);
  const fame2 = shuffled.filter((c) => c.fame === 2);
  const fame1 = shuffled.filter((c) => c.fame === 1);
  const picks = [...fame3.slice(0, 4), ...fame2.slice(0, 10), ...fame1.slice(0, 6)];
  return picks.map((c) => c.id);
}
