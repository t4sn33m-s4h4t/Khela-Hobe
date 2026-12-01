/**
 * Khela Hobe TCG API — config.
 * Numbers mirror src/game/tcg/config.ts and src/game/tcg/battle.ts exactly.
 *
 * NOTE (discrepancy): the Phase 6 brief described damage as
 * "BASE 4 + max(0, attack - defence x 0.6), capped at 40% of max HP".
 * The actual shipped engine (src/game/tcg/battle.ts + BATTLE_RULES) uses
 * baseDamage 8, defenceFactor 0.7 and maxDamageShare 0.35. The server
 * follows the shipped engine so online and local battles agree.
 */
export const PACKS = {
  basic: {
    id: 'basic', name: 'Basic Pack', cardsPerPack: 5, price: 100,
    rates: { Common: 0.6, Rare: 0.25, Epic: 0.1, Legendary: 0.04, Mythic: 0.01 },
    guarantee: null,
  },
  premium: {
    id: 'premium', name: 'Premium Pack', cardsPerPack: 5, price: 250,
    rates: { Common: 0.4, Rare: 0.35, Epic: 0.17, Legendary: 0.07, Mythic: 0.01 },
    guarantee: 'Rare',
  },
  legendary: {
    id: 'legendary', name: 'Legendary Pack', cardsPerPack: 5, price: 600,
    rates: { Common: 0.2, Rare: 0.35, Epic: 0.3, Legendary: 0.12, Mythic: 0.03 },
    guarantee: 'Epic',
  },
  event: {
    id: 'event', name: 'Special Event Pack', cardsPerPack: 5, price: 400,
    rates: { Common: 0.3, Rare: 0.3, Epic: 0.25, Legendary: 0.12, Mythic: 0.03 },
    guarantee: 'Rare',
  },
};

export const EDITION_RATES = {
  Standard: 0.7, 'Alternate Art': 0.15, 'Full Art': 0.08,
  Holographic: 0.05, 'Secret Art': 0.015, 'Limited Edition': 0.005,
};

export const ECONOMY = {
  startingCoins: 0,
  dailyLoginCoins: 100,
  battleWinCoins: 50,
  battleLossCoins: 15,
  dailyBattleCoinCap: 300,
  dailyMissionCoinCap: 200,
  missionRewards: { winBattle: 40, openPack: 30, winTwoBattles: 80, weeklyWins: 300 },
  weeklyChallengeCoins: 300,
  duplicateRefund: 10,
};

export const DECK_RULES = { deckSize: 20, maxCopiesPerCard: 3, startingHand: 5, drawPerTurn: 1 };

export const BATTLE_RULES = {
  normalTeamSize: 3,
  startingEnergy: 3,
  energyPerTurn: 2,
  maxEnergy: 10,
  switchCost: 2,
  maxDamageShare: 0.35,
  baseDamage: 8,
  defenceFactor: 0.7,
  maxAttackBoostPct: 50,
};

export const EQUIPMENT_TABLE = [
  { kind: 'heal', label: 'First-Aid Kit — heal 12 HP', power: 12, weight: 30 },
  { kind: 'heal', label: 'Rally Snack — heal 25 HP', power: 25, weight: 12 },
  { kind: 'attack', label: 'Megaphone — +15% attack this round', power: 15, weight: 28 },
  { kind: 'attack', label: 'Campaign Banner — +30% attack this round', power: 30, weight: 10 },
  { kind: 'defence', label: 'Security Detail — block 10 damage', power: 10, weight: 26 },
  { kind: 'defence', label: 'Press Shield — block 20 damage', power: 20, weight: 9 },
  { kind: 'energy', label: 'Strong Tea — +2 energy', power: 2, weight: 24 },
  { kind: 'energy', label: 'Full Rally — +4 energy', power: 4, weight: 8 },
];

export const MISSIONS = [
  { id: 'winBattle', label: 'Win 1 battle', target: 1, period: 'daily', reward: 40 },
  { id: 'openPack', label: 'Open 1 pack', target: 1, period: 'daily', reward: 30 },
  { id: 'winTwoBattles', label: 'Win 2 battles', target: 2, period: 'daily', reward: 80 },
  { id: 'weeklyWins', label: 'Win 5 battles this week', target: 5, period: 'weekly', reward: 300 },
];

export const RANKED_START_RATING = 1000;
export const RANKED_K = 24; // Elo K-factor (same as local ranked vs bots)
export const RARITY_ORDER = ['Common', 'Rare', 'Epic', 'Legendary', 'Mythic'];
export const EDITIONS = ['Standard', 'Alternate Art', 'Full Art', 'Holographic', 'Secret Art', 'Limited Edition'];
export const ALLOWED_ORIGINS = ['https://khela-hobe-eight.vercel.app', 'http://localhost:3000'];
