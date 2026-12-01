/**
 * Generate worker/seed.sql from the repo's own data — never hand-typed.
 * Imports CARDS + buildCharacter (roles/stats/abilities/rarity) and PHOTOS
 * (Wikimedia thumbnail URLs) straight from src/game/*.
 *
 * Run:  ./node_modules/.bin/esbuild scripts/generate-tcg-seed.ts --bundle \
 *         --platform=node --format=esm --outfile=/tmp/gen-seed.mjs && node /tmp/gen-seed.mjs
 * Output: worker/seed.sql (INSERTs for characters, abilities, editions).
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CARDS } from '../src/game/cards';
import { PHOTOS } from '../src/game/photos';
import { buildCharacter } from '../src/game/tcg/roles';
import { EDITIONS } from '../src/game/tcg/types';

const root = process.cwd(); // run from the repo root
const esc = (s: string | null | undefined): string =>
  `'${String(s ?? '').replace(/'/g, "''")}'`;
const now = new Date().toISOString();

const lines: string[] = [];
lines.push('-- Khela Hobe TCG seed — generated from src/game/cards.ts + src/game/tcg/roles.ts');
lines.push(`-- Generated ${now}. Do not hand-edit; re-run scripts/generate-tcg-seed.ts.`);
lines.push(`-- ${CARDS.length} characters.`);
for (const e of EDITIONS) {
  lines.push(`INSERT OR REPLACE INTO editions (id, name) VALUES (${esc(e)}, ${esc(e)});`);
}
for (const card of CARDS) {
  const t = buildCharacter(card);
  const photo = PHOTOS[card.id]?.src ?? null;
  lines.push(
    `INSERT OR REPLACE INTO characters (id, name, photo_url, role, rarity, hp, attack, defence, speed, energy, fame, "group", bio, enabled, published, created_at) VALUES (${esc(card.id)}, ${esc(card.name)}, ${photo ? esc(photo) : 'NULL'}, ${esc(t.role)}, ${esc(t.rarity)}, ${t.stats.hp}, ${t.stats.attack}, ${t.stats.defence}, ${t.stats.speed}, ${t.stats.energy}, ${card.fame}, ${esc(card.group)}, ${esc(card.bio)}, 1, 1, ${esc(now)});`,
  );
  const all: { ab: (typeof t.actives)[number]; kind: string }[] = [
    ...t.actives.map((ab) => ({ ab, kind: ab.signature ? 'signature' : 'active' })),
    { ab: t.passive, kind: 'passive' },
    { ab: t.ultimate, kind: 'ultimate' },
  ];
  for (const { ab, kind } of all) {
    const effect = JSON.stringify({
      kind: ab.kind,
      cost: ab.cost,
      power: ab.power,
      signature: Boolean(ab.signature),
    });
    lines.push(
      `INSERT OR REPLACE INTO abilities (id, character_id, kind, name, description, ability_kind, cost, power, effect) VALUES (${esc(ab.id)}, ${esc(card.id)}, ${esc(kind)}, ${esc(ab.name)}, ${esc(ab.description)}, ${esc(ab.kind)}, ${ab.cost}, ${ab.power}, ${esc(effect)});`,
    );
  }
}
writeFileSync(join(root, 'worker', 'seed.sql'), lines.join('\n') + '\n');
console.log(
  `seed.sql written: ${CARDS.length} characters, ${lines.filter((l) => l.startsWith('INSERT OR REPLACE INTO abilities')).length} abilities, ${EDITIONS.length} editions`,
);
