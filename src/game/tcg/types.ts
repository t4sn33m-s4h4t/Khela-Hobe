/**
 * Khela Hobe TCG — shared types.
 *
 * The persistence shape mirrors the future server tables (users,
 * card_instances, decks, battles, transactions, missions, ratings) so a
 * backend can sync localStorage data later without a migration.
 */

export type Rarity = 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';

export type Edition =
  | 'Standard'
  | 'Alternate Art'
  | 'Full Art'
  | 'Holographic'
  | 'Secret Art'
  | 'Limited Edition';

export type Role =
  | 'attacker'
  | 'tank'
  | 'speed'
  | 'healer'
  | 'energy'
  | 'counter'
  | 'status'
  | 'transform';

export const ROLES: Role[] = [
  'attacker',
  'tank',
  'speed',
  'healer',
  'energy',
  'counter',
  'status',
  'transform',
];

export const ROLE_LABEL: Record<Role, string> = {
  attacker: 'High-Damage Attacker',
  tank: 'Defensive Tank',
  speed: 'Speed Fighter',
  healer: 'Healing Specialist',
  energy: 'Energy Manipulator',
  counter: 'Counterattacker',
  status: 'Status Specialist',
  transform: 'Transformation Fighter',
};

export const RARITY_ORDER: Rarity[] = ['Common', 'Rare', 'Epic', 'Legendary', 'Mythic'];

export const RARITY_COLOR: Record<Rarity, string> = {
  Common: '#9AA3C0',
  Rare: '#38BDF8',
  Epic: '#A78BFF',
  Legendary: '#FFB020',
  Mythic: '#F2555A',
};

export const EDITIONS: Edition[] = [
  'Standard',
  'Alternate Art',
  'Full Art',
  'Holographic',
  'Secret Art',
  'Limited Edition',
];

export type AbilityKind =
  | 'damage' // direct extra damage
  | 'heal' // restore own HP
  | 'debuff' // lower enemy attack next turn
  | 'shield' // block incoming damage next turn
  | 'energy' // drain enemy energy / gain energy
  | 'counter' // reflect damage when hit
  | 'status' // inflict a status (slow / silence) for a turn
  | 'rally' // temporary attack boost
  | 'transform'; // transform-form boost (ultimate only)

export interface Ability {
  id: string;
  name: string;
  kind: AbilityKind;
  /** energy cost to use */
  cost: number;
  /** magnitude: damage, heal amount, or % boost depending on kind */
  power: number;
  description: string;
  /** true for the fame-3 signature ability */
  signature?: boolean;
}

export interface UpgradeCondition {
  /** short label shown on the card */
  label: string;
  /** kind of trigger checked during a battle */
  kind: 'lowHp' | 'ultimateUsed' | 'roundsSurvived' | 'koScored';
  /** threshold (e.g. 0.4 = below 40% HP, 3 = 3 rounds survived) */
  threshold: number;
  /** owning a copy of this rarity or higher of the same character unlocks it */
  requiresRarity: Rarity;
}

export interface TcgStats {
  hp: number;
  attack: number;
  defence: number;
  speed: number;
  /** max energy */
  energy: number;
}

export interface TcgCharacter {
  cardId: string;
  role: Role;
  rarity: Rarity;
  stats: TcgStats;
  actives: Ability[];
  passive: Ability;
  ultimate: Ability;
  upgrade: UpgradeCondition;
}

/** One owned copy of a card. Editions are cosmetic only — identical stats. */
export interface CardInstance {
  instanceId: string;
  cardId: string;
  rarity: Rarity;
  edition: Edition;
  acquiredAt: string; // ISO date
  history: string[];
}

export interface Deck {
  deckId: string;
  name: string;
  /** card instance ids, exactly 20 in a valid deck */
  cards: string[];
  createdAt: string;
  updatedAt: string;
}

export interface BattleRecord {
  battleId: string;
  mode: 'normal' | 'deck' | 'ranked';
  opponent: string;
  result: 'win' | 'loss';
  coinsEarned: number;
  ratingDelta: number;
  playedAt: string;
}

export interface Transaction {
  txId: string;
  kind: 'pack' | 'battle' | 'mission' | 'login' | 'challenge' | 'starter';
  amount: number; // + earned, - spent
  note: string;
  at: string;
}

export interface MissionState {
  missionId: string;
  progress: number;
  target: number;
  claimed: boolean;
  /** 'daily' missions reset each day, 'weekly' each week */
  period: 'daily' | 'weekly';
  date: string; // YYYY-MM-DD the mission was generated for
}

export interface RatingState {
  rating: number;
  wins: number;
  losses: number;
}

export interface TcgUser {
  userId: string;
  displayName: string;
  coins: number;
  createdAt: string;
  lastLoginDate: string | null; // YYYY-MM-DD
  loginStreak: number;
  /** YYYY-MM-DD -> coins earned from repeatable sources that day */
  dailyCoinLedger: Record<string, number>;
}

export interface TcgState {
  version: 1;
  user: TcgUser;
  card_instances: CardInstance[];
  decks: Deck[];
  activeDeckId: string | null;
  battles: BattleRecord[];
  transactions: Transaction[];
  missions: MissionState[];
  ratings: RatingState;
  /** starter grants are one-time */
  starterGranted: boolean;
  starterPackOpened: boolean;
  /** dev-panel config overrides (pack rates / economy) */
  configOverrides: Record<string, unknown>;
}

/** Tiny deterministic RNG (mulberry32) — used by sims, packs and battles
 *  so tests are reproducible. UI code seeds it from crypto/Math.random in
 *  event handlers only, never during render. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Deterministic hash of a string -> non-negative int. */
export function hashString(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function uid(prefix: string): string {
  return `${prefix}_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 9)}`;
}

export function todayKey(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}
