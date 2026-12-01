/**
 * TCG character generator for the server — mirrors src/game/tcg/roles.ts
 * (role assignment, rarity, stats, ability pools) so the admin endpoint
 * can generate a new character from just a photo + name + ability
 * description. The developer supplies only those; everything else is
 * generated here, never invented per-character by hand.
 */
import { hashString } from './util.js';

export const ROLES = ['attacker', 'tank', 'speed', 'healer', 'energy', 'counter', 'status', 'transform'];

const GROUP_ROLE_BIAS = {
  Media: ['status', 'speed', 'attacker'],
  Interim: ['healer', 'energy', 'tank'],
  NCP: ['speed', 'attacker', 'energy'],
  Jamaat: ['tank', 'counter', 'healer'],
  BNP: ['attacker', 'counter', 'transform'],
  AL: ['tank', 'status', 'attacker'],
  'Jatiya Party': ['counter', 'tank', 'speed'],
  Other: ['energy', 'speed', 'status'],
};

export function roleFor(card) {
  const bias = GROUP_ROLE_BIAS[card.group] ?? ROLES;
  const h = hashString(card.id);
  if (h % 3 !== 0) return bias[h % bias.length];
  return ROLES[h % ROLES.length];
}

export function rarityFor(card) {
  if (card.id === 'mujib' || card.id === 'yunus') return 'Mythic';
  if (card.fame === 3) return 'Legendary';
  if (card.fame === 2) return hashString(card.id) % 2 === 0 ? 'Epic' : 'Rare';
  return hashString(card.id) % 3 === 0 ? 'Rare' : 'Common';
}

const ACTIVE_POOLS = {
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

const PASSIVE_POOLS = {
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

const ULTIMATE_POOLS = {
  attacker: [{ name: 'Grand Rally', kind: 'damage', cost: 8, power: 38, description: 'The grand rally of the season. Deals +38 damage.' }],
  tank: [{ name: 'Unbreakable Stand', kind: 'shield', cost: 8, power: 45, description: 'An unbreakable stand. Blocks the next 45 damage.' }],
  speed: [{ name: 'Blitz Campaign', kind: 'damage', cost: 8, power: 34, description: 'A blitz across the country. Deals +34 damage.' }],
  healer: [{ name: 'National Healing', kind: 'heal', cost: 8, power: 32, description: 'A message of national healing. Heal 32 HP.' }],
  energy: [{ name: 'Power Surge', kind: 'damage', cost: 8, power: 30, description: 'A surge of campaign energy. Deals +30 damage.' }],
  counter: [{ name: 'The Perfect Rebuttal', kind: 'counter', cost: 8, power: 26, description: 'The perfect rebuttal. Reflect 26 damage when hit.' }],
  status: [{ name: 'The Big Reveal', kind: 'status', cost: 8, power: 2, description: 'The big reveal. Rival loses their next two ability uses.' }],
  transform: [{ name: 'Phoenix Rally', kind: 'transform', cost: 8, power: 25, description: 'Rise like a phoenix. +25% attack and heal 20 HP.' }],
};

const ROLE_STAT_MOD = {
  attacker: { hp: -4, attack: 4, defence: -2, speed: 1 },
  tank: { hp: 12, attack: -3, defence: 4, speed: -3 },
  speed: { hp: -3, attack: 1, defence: -1, speed: 4 },
  healer: { hp: 8, attack: -2, defence: 1, speed: 0 },
  energy: { hp: 0, attack: 0, defence: 0, speed: 1, energy: 2 },
  counter: { hp: 2, attack: 2, defence: 2, speed: -1 },
  status: { hp: -1, attack: 1, defence: 0, speed: 2 },
  transform: { hp: 4, attack: 2, defence: 1, speed: 1 },
};

export function statsFor(card, role) {
  const h = hashString(card.id);
  const jitter = (n) => ((h >> (n * 3)) % 3) - 1;
  const base = { hp: 105 + jitter(0) * 2, attack: 24 + jitter(1), defence: 12 + jitter(2), speed: 12 + jitter(3), energy: 10 };
  const mod = ROLE_STAT_MOD[role];
  const out = {
    hp: Math.max(70, base.hp + (mod.hp ?? 0)),
    attack: Math.max(12, base.attack + (mod.attack ?? 0)),
    defence: Math.max(4, base.defence + (mod.defence ?? 0)),
    speed: Math.max(4, base.speed + (mod.speed ?? 0)),
    energy: base.energy + (mod.energy ?? 0),
  };
  const fameFactor = card.fame === 3 ? 1.03 : card.fame === 1 ? 0.97 : 1;
  out.hp = Math.round(out.hp * fameFactor);
  out.attack = Math.round(out.attack * fameFactor);
  return out;
}

const UPGRADE_POOL = [
  { label: 'Transform below 40% HP', kind: 'lowHp', threshold: 0.4, requiresRarity: 'Rare' },
  { label: 'Transform after using the ultimate', kind: 'ultimateUsed', threshold: 1, requiresRarity: 'Rare' },
  { label: 'Transform after 3 rounds on the field', kind: 'roundsSurvived', threshold: 3, requiresRarity: 'Epic' },
  { label: 'Transform after scoring a KO', kind: 'koScored', threshold: 1, requiresRarity: 'Epic' },
];

/**
 * Build a full TCG character from developer-supplied basics.
 * `card`: {id, name, group, fame, bio?, photoUrl?}
 * `signature`: optional {name?, description, kind?, cost?, power?} — the
 * developer-supplied ability description becomes the signature ability.
 * Returns {character, abilities[]} where abilities carry kind
 * active|passive|ultimate|signature.
 */
export function buildCharacter(card, signature) {
  const role = roleFor(card);
  const h = hashString(card.id);
  const pool = ACTIVE_POOLS[role];
  const actives = [];
  const first = pool[h % pool.length];
  actives.push({ id: `${card.id}-a1`, ...first, signature: false });
  if (signature) {
    actives.push({
      id: `${card.id}-sig`,
      name: signature.name ?? 'Signature Move',
      kind: signature.kind ?? 'damage',
      cost: signature.cost ?? 4,
      power: signature.power ?? 20,
      description: signature.description,
      signature: true,
    });
  } else if (card.fame >= 2) {
    const second = pool[(h + 1) % pool.length];
    actives.push({ id: `${card.id}-a2`, ...second, signature: false });
  }
  const passivePool = PASSIVE_POOLS[role];
  const passive = { id: `${card.id}-p`, ...passivePool[h % passivePool.length], signature: false };
  const ultPool = ULTIMATE_POOLS[role];
  const ultimate = { id: `${card.id}-u`, ...ultPool[h % ultPool.length], signature: false };
  const upgrade = UPGRADE_POOL[h % UPGRADE_POOL.length];
  const character = {
    id: card.id, name: card.name, photo_url: card.photoUrl ?? null,
    role, rarity: rarityFor(card), ...statsFor(card, role),
    fame: card.fame, group: card.group, bio: card.bio ?? '',
    enabled: 1, published: 0,
  };
  const abilities = [
    ...actives.map((a) => ({ ...a, kind2: a.signature ? 'signature' : 'active' })),
    { ...passive, kind2: 'passive' },
    { ...ultimate, kind2: 'ultimate' },
  ];
  return { character, abilities, upgrade };
}

/** Balance report for a generated character vs the live roster averages. */
export function balanceReport(character, rosterStats) {
  const n = rosterStats.length;
  const mean = (k) => rosterStats.reduce((s, c) => s + c[k], 0) / n;
  const within = (v, m) => Math.abs(v - m) / m <= 0.1;
  return {
    rosterSize: n,
    meanHp: Math.round(mean('hp') * 10) / 10,
    meanAttack: Math.round(mean('attack') * 10) / 10,
    hpVsMeanPct: Math.round(((character.hp - mean('hp')) / mean('hp')) * 1000) / 10,
    attackVsMeanPct: Math.round(((character.attack - mean('attack')) / mean('attack')) * 1000) / 10,
    withinTenPctBand: within(character.hp, mean('hp')) && within(character.attack, mean('attack')),
    rarity: character.rarity,
    note: 'Stats are generated from fame + group like the rest of the roster; rarity does not feed into stats. Review before publishing.',
  };
}
