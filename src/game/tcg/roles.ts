/**
 * Khela Hobe TCG — role system + ability pools.
 *
 * Every character's TCG identity is generated from the existing roster data
 * (fame 1–3 + group) — no character is added, removed or replaced.
 * Abilities are political-trait themed (speech, crowd, media, strategy,
 * debate, rally, stamina). No invented superpowers, no invented wrongdoing.
 */

import { CARDS, type CardData } from '../cards';
import { hashString } from './types';
import type { Ability, AbilityKind, Rarity, Role, TcgCharacter, TcgStats, UpgradeCondition } from './types';
import { ROLES } from './types';

/* ------------------------------------------------------------------ */
/* Role assignment                                                     */
/* ------------------------------------------------------------------ */

/**
 * Deterministic role per character. Group nudges the role so the roster
 * feels intentional (Media lean status/speed, Interim lean healer/energy),
 * fame spreads the rest. The hash keeps it stable across reloads.
 */
const GROUP_ROLE_BIAS: Record<string, Role[]> = {
  Media: ['status', 'speed', 'attacker'],
  Interim: ['healer', 'energy', 'tank'],
  NCP: ['speed', 'attacker', 'energy'],
  Jamaat: ['tank', 'counter', 'healer'],
  BNP: ['attacker', 'counter', 'transform'],
  AL: ['tank', 'status', 'attacker'],
  'Jatiya Party': ['counter', 'tank', 'speed'],
  Other: ['energy', 'speed', 'status'],
};

export function roleFor(card: CardData): Role {
  const bias = GROUP_ROLE_BIAS[card.group] ?? ROLES;
  const h = hashString(card.id);
  // 2-in-3 chance to take the group-biased role, else any role.
  if (h % 3 !== 0) return bias[h % bias.length];
  return ROLES[h % ROLES.length];
}

/* ------------------------------------------------------------------ */
/* Rarity — by collectibility / recognition, NOT combat power.         */
/* ------------------------------------------------------------------ */

export function rarityFor(card: CardData): Rarity {
  if (card.id === 'mujib' || card.id === 'yunus') return 'Mythic';
  if (card.fame === 3) return 'Legendary';
  if (card.fame === 2) return hashString(card.id) % 2 === 0 ? 'Epic' : 'Rare';
  return hashString(card.id) % 3 === 0 ? 'Rare' : 'Common';
}

/* ------------------------------------------------------------------ */
/* Ability pools (per role). Light political-trait flavour only.       */
/* ------------------------------------------------------------------ */

interface PoolEntry {
  name: string;
  kind: AbilityKind;
  cost: number;
  power: number;
  description: string;
}

const ACTIVE_POOLS: Record<Role, PoolEntry[]> = {
  attacker: [
    { name: 'Fiery Speech', kind: 'damage', cost: 3, power: 14, description: 'A rousing speech that hits hard. Deals +14 damage.' },
    { name: 'Crowd Roar', kind: 'damage', cost: 4, power: 20, description: 'The crowd roars along. Deals +20 damage.' },
    { name: 'Press Blitz', kind: 'damage', cost: 2, power: 9, description: 'A quick media blitz. Deals +9 damage.' },
  ],
  tank: [
    { name: 'Hold the Fort', kind: 'shield', cost: 2, power: 14, description: 'Dig in and hold the line. Blocks the next 14 damage.' },
    { name: 'Steady Nerves', kind: 'shield', cost: 3, power: 20, description: 'Unshaken under pressure. Blocks the next 20 damage.' },
    { name: 'Heavyweight Speech', kind: 'damage', cost: 3, power: 13, description: 'A speech with real weight behind it. Deals +13 damage.' },
  ],
  speed: [
    { name: 'Quick Retort', kind: 'damage', cost: 2, power: 10, description: 'A lightning-fast comeback. Deals +10 damage.' },
    { name: 'Rapid Debate', kind: 'status', cost: 3, power: 1, description: 'Talk circles around the rival. Rival loses their next ability use.' },
    { name: 'Door-to-Door Sprint', kind: 'damage', cost: 4, power: 18, description: 'Out-campaign everyone. Deals +18 damage.' },
  ],
  healer: [
    { name: 'Grassroots Clinic', kind: 'heal', cost: 2, power: 11, description: 'Tend to the base. Heal 11 HP.' },
    { name: 'Unity Call', kind: 'heal', cost: 4, power: 20, description: 'A call for unity that restores the team. Heal 20 HP.' },
    { name: 'Firm Word', kind: 'damage', cost: 2, power: 10, description: 'A firm word, kindly delivered. Deals +10 damage.' },
  ],
  energy: [
    { name: 'Fundraiser Drive', kind: 'energy', cost: 0, power: 3, description: 'A quick fundraiser. Gain 3 energy.' },
    { name: 'Media Blackout', kind: 'energy', cost: 3, power: 3, description: 'Starve the rival of airtime. Rival loses 3 energy.' },
    { name: 'Volunteer Blitz', kind: 'damage', cost: 2, power: 12, description: 'Volunteers out in force. Deals +12 damage.' },
  ],
  counter: [
    { name: 'Fact-Check', kind: 'counter', cost: 2, power: 10, description: 'Fact-check the rival live. Reflect 10 damage when hit next turn.' },
    { name: 'Sharp Rebuttal', kind: 'counter', cost: 3, power: 14, description: 'A rebuttal that stings. Reflect 14 damage when hit next turn.' },
    { name: 'Point of Order', kind: 'debuff', cost: 2, power: 25, description: 'Raise a point of order. Rival attack −25% next turn.' },
  ],
  status: [
    { name: 'Breaking News', kind: 'status', cost: 3, power: 1, description: 'A breaking story steals the spotlight. Rival loses their next ability use.' },
    { name: 'Viral Clip', kind: 'debuff', cost: 2, power: 30, description: 'A clip goes viral — against the rival. Rival attack −30% next turn.' },
    { name: 'Investigative Scoop', kind: 'damage', cost: 4, power: 16, description: 'A well-timed scoop. Deals +16 damage.' },
  ],
  transform: [
    { name: 'Second Wind', kind: 'rally', cost: 3, power: 18, description: 'Find a second wind. +18% attack for the rest of the battle.' },
    { name: 'Comeback Rally', kind: 'heal', cost: 3, power: 14, description: 'A comeback rally. Heal 14 HP.' },
    { name: 'New Momentum', kind: 'rally', cost: 2, power: 12, description: 'Catch a new momentum. +12% attack for the rest of the battle.' },
  ],
};

const PASSIVE_POOLS: Record<Role, PoolEntry[]> = {
  attacker: [
    { name: 'Loud Voice', kind: 'rally', cost: 0, power: 8, description: 'Always heard in the room. +8% attack.' },
    { name: 'Big Crowds', kind: 'rally', cost: 0, power: 6, description: 'Draws big crowds. +6% attack.' },
  ],
  tank: [
    { name: 'Thick Skin', kind: 'shield', cost: 0, power: 4, description: 'Years in politics thicken the skin. Blocks 4 damage every turn.' },
    { name: 'Old Guard', kind: 'shield', cost: 0, power: 3, description: 'The old guard endures. Blocks 3 damage every turn.' },
  ],
  speed: [
    { name: 'Fast Talker', kind: 'energy', cost: 0, power: 1, description: 'Never lost for words. +1 energy every turn.' },
    { name: 'Quick Feet', kind: 'rally', cost: 0, power: 5, description: 'Always first to the microphone. +5% attack.' },
  ],
  healer: [
    { name: 'Trusted Face', kind: 'heal', cost: 0, power: 4, description: 'A trusted face in the community. Heal 4 HP every turn.' },
    { name: 'Good Listener', kind: 'heal', cost: 0, power: 3, description: 'People feel heard. Heal 3 HP every turn.' },
  ],
  energy: [
    { name: 'Deep Pockets', kind: 'energy', cost: 0, power: 1, description: 'A well-funded campaign. +1 energy every turn.' },
    { name: 'War Chest', kind: 'energy', cost: 0, power: 2, description: 'A deep war chest. +2 energy every second turn.' },
  ],
  counter: [
    { name: 'Sharp Memory', kind: 'counter', cost: 0, power: 4, description: 'Remembers every quote. Reflects 4 damage when hit.' },
    { name: 'Cool Head', kind: 'shield', cost: 0, power: 3, description: 'Never rattled. Blocks 3 damage every turn.' },
  ],
  status: [
    { name: 'Media Magnet', kind: 'debuff', cost: 0, power: 10, description: 'The cameras follow. Rival attack −10% while this card is active.' },
    { name: 'Headline Maker', kind: 'debuff', cost: 0, power: 8, description: 'Makes headlines. Rival attack −8% while this card is active.' },
  ],
  transform: [
    { name: 'Never Counted Out', kind: 'rally', cost: 0, power: 6, description: 'Counted out many times before. +6% attack when below half HP.' },
    { name: 'Late Bloomer', kind: 'heal', cost: 0, power: 4, description: 'Grows stronger late. Heal 4 HP every turn after round 3.' },
  ],
};

const ULTIMATE_POOLS: Record<Role, PoolEntry[]> = {
  attacker: [{ name: 'Grand Rally', kind: 'damage', cost: 8, power: 38, description: 'The grand rally of the season. Deals +38 damage.' }],
  tank: [{ name: 'Unbreakable Stand', kind: 'shield', cost: 8, power: 45, description: 'An unbreakable stand. Blocks the next 45 damage.' }],
  speed: [{ name: 'Blitz Campaign', kind: 'damage', cost: 8, power: 34, description: 'A blitz across the country. Deals +34 damage.' }],
  healer: [{ name: 'National Healing', kind: 'heal', cost: 8, power: 32, description: 'A message of national healing. Heal 32 HP.' }],
  energy: [{ name: 'Power Surge', kind: 'damage', cost: 8, power: 30, description: 'A surge of campaign energy. Deals +30 damage.' }],
  counter: [{ name: 'The Perfect Rebuttal', kind: 'counter', cost: 8, power: 26, description: 'The perfect rebuttal. Reflect 26 damage when hit.' }],
  status: [{ name: 'The Big Reveal', kind: 'status', cost: 8, power: 2, description: 'The big reveal. Rival loses their next two ability uses.' }],
  transform: [{ name: 'Phoenix Rally', kind: 'transform', cost: 8, power: 25, description: 'Rise like a phoenix. +25% attack and heal 20 HP.' }],
};

/** Signature abilities for the most famous (fame 3) characters. */
const SIGNATURES: Record<string, PoolEntry> = {
  mujib: { name: 'March 7 Speech', kind: 'rally', cost: 4, power: 22, description: 'The historic March 7 speech. +22% attack for the rest of the battle.' },
  zia: { name: 'Declaration Broadcast', kind: 'damage', cost: 4, power: 22, description: 'The declaration heard across the nation. Deals +22 damage.' },
  ershad: { name: 'Martial Resolve', kind: 'shield', cost: 4, power: 28, description: 'Iron resolve. Blocks the next 28 damage.' },
  khaleda: { name: 'Iron Lady Stand', kind: 'shield', cost: 4, power: 20, description: 'An unyielding stand. Blocks the next 20 damage.' },
  hasina: { name: 'Development Pitch', kind: 'rally', cost: 4, power: 20, description: 'A pitch of progress and development. +20% attack for the rest of the battle.' },
  tarique: { name: 'Return Rally', kind: 'damage', cost: 4, power: 22, description: 'The homecoming rally. Deals +22 damage.' },
  yunus: { name: 'Microcredit Vision', kind: 'heal', cost: 4, power: 30, description: 'A vision that lifted millions. Heal 30 HP.' },
};

const UPGRADE_POOL: UpgradeCondition[] = [
  { label: 'Transform below 40% HP', kind: 'lowHp', threshold: 0.4, requiresRarity: 'Rare' },
  { label: 'Transform after using the ultimate', kind: 'ultimateUsed', threshold: 1, requiresRarity: 'Rare' },
  { label: 'Transform after 3 rounds on the field', kind: 'roundsSurvived', threshold: 3, requiresRarity: 'Epic' },
  { label: 'Transform after scoring a KO', kind: 'koScored', threshold: 1, requiresRarity: 'Epic' },
];

function toAbility(entry: PoolEntry, id: string, signature = false): Ability {
  return { id, name: entry.name, kind: entry.kind, cost: entry.cost, power: entry.power, description: entry.description, signature };
}

/* ------------------------------------------------------------------ */
/* Stat generation                                                     */
/* ------------------------------------------------------------------ */

const ROLE_STAT_MOD: Record<Role, Partial<TcgStats>> = {
  // Stats are deliberately close across the roster: roles differ mainly
  // through their ability kits, not raw numbers. Wide stat spreads made
  // some characters unwinnable in the balance sim (see docs).
  attacker: { hp: -4, attack: 4, defence: -2, speed: 1 },
  tank: { hp: 12, attack: -3, defence: 4, speed: -3 },
  speed: { hp: -3, attack: 1, defence: -1, speed: 4 },
  healer: { hp: 8, attack: -2, defence: 1, speed: 0 },
  energy: { hp: 0, attack: 0, defence: 0, speed: 1, energy: 2 },
  counter: { hp: 2, attack: 2, defence: 2, speed: -1 },
  status: { hp: -1, attack: 1, defence: 0, speed: 2 },
  transform: { hp: 4, attack: 2, defence: 1, speed: 1 },
};

export function statsFor(card: CardData, role: Role): TcgStats {
  const h = hashString(card.id);
  // Small per-character jitter so no two cards are identical.
  const jitter = (n: number) => ((h >> (n * 3)) % 3) - 1;
  const base: TcgStats = {
    hp: 105 + jitter(0) * 2,
    attack: 24 + jitter(1),
    defence: 12 + jitter(2),
    speed: 12 + jitter(3),
    energy: 10,
  };
  const mod = ROLE_STAT_MOD[role];
  const out: TcgStats = {
    hp: Math.max(70, base.hp + (mod.hp ?? 0)),
    attack: Math.max(12, base.attack + (mod.attack ?? 0)),
    defence: Math.max(4, base.defence + (mod.defence ?? 0)),
    speed: Math.max(4, base.speed + (mod.speed ?? 0)),
    energy: base.energy + (mod.energy ?? 0),
  };
  // Fame nudges power a little — fame 3 is +3%, fame 1 is −3%. Rarity
  // deliberately does NOT feed into stats.
  const fameFactor = card.fame === 3 ? 1.03 : card.fame === 1 ? 0.97 : 1;
  out.hp = Math.round(out.hp * fameFactor);
  out.attack = Math.round(out.attack * fameFactor);
  return out;
}

/* ------------------------------------------------------------------ */
/* Full character build                                                */
/* ------------------------------------------------------------------ */

export function buildCharacter(card: CardData): TcgCharacter {
  const role = roleFor(card);
  const h = hashString(card.id);
  const pool = ACTIVE_POOLS[role];
  const actives: Ability[] = [];
  const first = pool[h % pool.length];
  actives.push(toAbility(first, `${card.id}-a1`));
  // Fame 2+ characters get a second active; fame-3 get their signature.
  if (card.fame >= 2) {
    const sig = SIGNATURES[card.id];
    if (sig) {
      actives.push(toAbility(sig, `${card.id}-sig`, true));
    } else {
      const second = pool[(h + 1) % pool.length];
      actives.push(toAbility(second, `${card.id}-a2`));
    }
  }
  const passivePool = PASSIVE_POOLS[role];
  const passive = toAbility(passivePool[h % passivePool.length], `${card.id}-p`);
  const ultPool = ULTIMATE_POOLS[role];
  const ultimate = toAbility(ultPool[h % ultPool.length], `${card.id}-u`);
  const upgrade = UPGRADE_POOL[h % UPGRADE_POOL.length];
  return {
    cardId: card.id,
    role,
    rarity: rarityFor(card),
    stats: statsFor(card, role),
    actives,
    passive,
    ultimate,
    upgrade,
  };
}

/** All 60 TCG characters, generated from the fixed roster. */
export const TCG_CHARACTERS: TcgCharacter[] = CARDS.map(buildCharacter);

export const TCG_MAP: Map<string, TcgCharacter> = new Map(
  TCG_CHARACTERS.map((c) => [c.cardId, c]),
);

export function getTcgCharacter(cardId: string): TcgCharacter {
  const c = TCG_MAP.get(cardId);
  if (!c) throw new Error(`Unknown TCG character: ${cardId}`);
  return c;
}
