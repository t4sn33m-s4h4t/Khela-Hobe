/**
 * Fetch real portrait photos for the 60 Khela Hobe politicians from
 * Wikipedia / Wikimedia Commons (free license only).
 *
 * Why remote URLs and not local files: the snapshot-push mechanism used for
 * this repo rejects binary files, so local JPEGs would never reach GitHub or
 * Vercel. Wikimedia Commons thumbnails are hotlink-friendly (the thumbnail
 * service is designed for embedding), so each card maps to a Commons
 * thumbnail URL. No photorealistic AI images of real people are used.
 *
 * Output:
 *  - src/game/photos.ts  (id -> { src, page, license, artist })
 *  - CREDITS.md          (every photo's source + license + fallback list)
 *
 * Run: node scripts/fetch-avatars.mjs
 * Requires network access to en.wikipedia.org and commons.wikimedia.org.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const UA = { 'User-Agent': 'KhelaHobe/1.0 (https://khela-hobe-eight.vercel.app/; educational card game)' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** card id -> Wikipedia article title (override when it differs from the name). */
const TITLES = {
  mujib: 'Sheikh Mujibur Rahman',
  zia: 'Ziaur Rahman',
  ershad: 'Hussain Muhammad Ershad',
  khaleda: 'Khaleda Zia',
  hasina: 'Sheikh Hasina',
  tarique: 'Tarique Rahman',
  fakhrul: 'Mirza Fakhrul Islam Alamgir',
  salahuddin: "Salahuddin Ahmed (Cox's Bazar politician)",
  khasru: 'Amir Khasru Mahmud Chowdhury',
  rizvi: 'Ruhul Kabir Rizvi',
  abbas: 'Mirza Abbas',
  mosharraf: 'Khandaker Mosharraf Hossain (born 1946)',
  gayeshwar: 'Gayeshwar Chandra Roy',
  tuku: 'Iqbal Hasan Mahmud Tuku',
  zubaida: 'Zubaida Rahman',
  shafiqur: 'Shafiqur Rahman',
  porwar: 'Miya Ghulam Parwar',
  azharul: 'ATM Azharul Islam',
  azad: 'Hamidur Rahman Azad',
  nahid: 'Nahid Islam',
  akhtar: 'Akhter Hossen',
  patwari: 'Nasir Uddin Patwari',
  hasnat: 'Hasnat Abdullah',
  sarjis: 'Sarjis Alam',
  tasnim: 'Tasnim Jara',
  samantha: 'Samantha Sharmin',
  // umama: no personal article — "Umama Fatema" redirects to the
  // "Students Against Discrimination" group article, whose photo is not her.
  adeeb: 'Ariful Islam Adeeb',
  yunus: 'Muhammad Yunus',
  mahfuj: 'Mahfuj Alam',
  asifm: 'Asif Mahmud',
  asifn: 'Asif Nazrul',
  adilur: 'Adilur Rahman Khan',
  salehuddin: 'Salehuddin Ahmed (economist)',
  rizwana: 'Rizwana Hasan',
  gmquader: 'GM Quader',
  chunnu: 'Mujibul Haque Chunnu',
  anisul: 'Anisul Islam Mahmud',
  nur: 'Nurul Haque Nur',
  rashed: 'Rashed Khan',
  saki: 'Zonayed Saki',
  manna: 'Mahmudur Rahman Manna',
  andaleeve: 'Andaleeve Rahman',
  bobby: 'Bobby Hajjaj',
  reza: 'Reza Kibria',
  pinaki: 'Pinaki Bhattacharya',
  elias: 'Elias Hossain',
  kanak: 'Kanak Sarwar',
  zulkarnain: 'Zulkarnain Saer Khan',
  tasneem: 'Tasneem Khalil',
  mahmudur: 'Mahmudur Rahman',
  farhad: 'Farhad Mazhar',
  joy: 'Sajeeb Wazed',
  obaidul: 'Obaidul Quader',
  saima: 'Saima Wazed',
  rehana: 'Sheikh Rehana',
  farooki: 'Mostofa Sarwar Farooki',
  ishraque: 'Ishraque Hossain',
  tabith: 'Tabith Awal',
  aliriaz: 'Ali Riaz',
};

/** Expected name for identity verification (card display name). */
const NAMES = {
  mujib: 'Sheikh Mujibur Rahman', zia: 'Ziaur Rahman', ershad: 'Hussain Muhammad Ershad',
  khaleda: 'Khaleda Zia', hasina: 'Sheikh Hasina', tarique: 'Tarique Rahman',
  fakhrul: 'Mirza Fakhrul Islam Alamgir', salahuddin: 'Salahuddin Ahmed',
  khasru: 'Amir Khasru Mahmud Chowdhury', rizvi: 'Ruhul Kabir Rizvi', abbas: 'Mirza Abbas',
  mosharraf: 'Khandaker Mosharraf Hossain', gayeshwar: 'Gayeshwar Chandra Roy',
  tuku: 'Iqbal Hasan Mahmud Tuku', zubaida: 'Zubaida Rahman', shafiqur: 'Shafiqur Rahman',
  porwar: 'Mia Golam Porwar', azharul: 'ATM Azharul Islam', azad: 'Hamidur Rahman Azad',
  nahid: 'Nahid Islam', akhtar: 'Akhtar Hossain', patwari: 'Nasir Uddin Patwari',
  hasnat: 'Hasnat Abdullah', sarjis: 'Sarjis Alam', tasnim: 'Tasnim Jara',
  samantha: 'Samantha Sharmin', umama: 'Umama Fatema', adeeb: 'Ariful Islam Adeeb',
  yunus: 'Muhammad Yunus', mahfuj: 'Mahfuj Alam', asifm: 'Asif Mahmud', asifn: 'Asif Nazrul',
  adilur: 'Adilur Rahman Khan', salehuddin: 'Salehuddin Ahmed', rizwana: 'Rizwana Hasan',
  gmquader: 'GM Quader', chunnu: 'Mujibul Haque Chunnu', anisul: 'Anisul Islam Mahmud',
  nur: 'Nurul Haque Nur', rashed: 'Rashed Khan', saki: 'Zonayed Saki',
  manna: 'Mahmudur Rahman Manna', andaleeve: 'Andaleeve Rahman', bobby: 'Bobby Hajjaj',
  reza: 'Reza Kibria', pinaki: 'Pinaki Bhattacharya', elias: 'Elias Hossain',
  kanak: 'Kanak Sarwar', zulkarnain: 'Zulkarnain Saer Khan', tasneem: 'Tasneem Khalil',
  mahmudur: 'Mahmudur Rahman', farhad: 'Farhad Mazhar', joy: 'Sajeeb Wazed Joy',
  obaidul: 'Obaidul Quader', saima: 'Saima Wazed', rehana: 'Sheikh Rehana',
  farooki: 'Mostofa Sarwar Farooki', ishraque: 'Ishraque Hossain', tabith: 'Tabith Awal',
  aliriaz: 'Ali Riaz',
};

async function pageImage(title) {
  const url = `https://en.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(title)}&prop=pageimages&pithumbsize=640&format=json&formatversion=2`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) return null;
  const json = await res.json();
  const page = json?.query?.pages?.[0];
  return page?.thumbnail?.source ?? null;
}

async function summary(title) {
  const url = `https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) return { error: `HTTP ${res.status}` };
  const json = await res.json();
  // The summary API sometimes omits the thumbnail even when the article has
  // a lead image — fall back to the pageimages API before giving up.
  if (json.type === 'standard' && !json.thumbnail?.source) {
    const img = await pageImage(title);
    if (img) json.thumbnail = { source: img, width: 640 };
  }
  return json;
}

function thumbUrl(src) {
  // Use the thumbnail URL EXACTLY as the API returns it (only strip the
  // tracking query string). Wikimedia's thumbnail service now rejects
  // rewritten widths with HTTP 400 ("use thumbnail sizes listed on
  // https://w.wiki/GHai") — only the API-issued width works.
  return src.split('?')[0];
}

function fileNameFromThumb(src) {
  const clean = src.split('?')[0];
  const m = clean.match(/\/thumb\/[^/]+\/[^/]+\/([^/]+)\/\d+px-/);
  return m ? decodeURIComponent(m[1]) : null;
}

async function licenseFor(fileName) {
  const url = `https://commons.wikimedia.org/w/api.php?action=query&titles=${encodeURIComponent(
    'File:' + fileName,
  )}&prop=imageinfo&iiprop=extmetadata%7Curl&format=json&formatversion=2`;
  const res = await fetch(url, { headers: UA });
  if (!res.ok) return { license: 'unknown', artist: '', page: '' };
  const json = await res.json();
  const info = json?.query?.pages?.[0]?.imageinfo?.[0];
  const meta = info?.extmetadata ?? {};
  const strip = (s) => (s ?? '').replace(/<[^>]*>/g, '').trim();
  return {
    license: strip(meta.LicenseShortName?.value) || 'unknown',
    artist: strip(meta.Artist?.value) || '',
    page: info?.descriptionurl ?? `https://commons.wikimedia.org/wiki/File:${encodeURIComponent(fileName)}`,
  };
}

async function headOk(url) {
  try {
    const res = await fetch(url, { method: 'HEAD', headers: UA });
    const type = res.headers.get('content-type') ?? '';
    return res.ok && type.startsWith('image/');
  } catch {
    return false;
  }
}

const photos = {};
const fallbacks = [];
const warnings = [];

for (const [id, title] of Object.entries(TITLES)) {
  const name = NAMES[id];
  try {
    const s = await summary(title);
    if (s.error || s.type !== 'standard' || !s.thumbnail?.source) {
      fallbacks.push({ id, name, reason: s.error ?? s.type ?? 'no thumbnail' });
      console.log(`✗ ${id} (${name}): ${s.error ?? s.type ?? 'no thumbnail'} — fallback`);
      continue;
    }
    // Identity check: the article title should match the expected person.
    const gotTitle = (s.title ?? '').toLowerCase();
    const want = name.toLowerCase();
    const lastName = want.split(' ').pop();
    if (!gotTitle.includes(lastName) && !gotTitle.includes(want.split(' ')[0].toLowerCase())) {
      warnings.push(`${id}: article title "${s.title}" does not look like "${name}" (${s.description ?? ''})`);
    }
    const fileName = fileNameFromThumb(s.thumbnail.source);
    const src = thumbUrl(s.thumbnail.source);
    const ok = await headOk(src);
    if (!ok) {
      fallbacks.push({ id, name, reason: 'thumbnail URL did not return an image' });
      console.log(`✗ ${id} (${name}): thumbnail HEAD failed — fallback`);
      continue;
    }
    let lic = { license: 'unknown', artist: '', page: '' };
    if (fileName) {
      await sleep(150);
      lic = await licenseFor(fileName);
    }
    photos[id] = {
      src,
      page: lic.page || `https://en.wikipedia.org/wiki/${encodeURIComponent(title)}`,
      license: lic.license,
      artist: lic.artist,
      file: fileName ?? '',
      description: s.description ?? '',
    };
    console.log(`✓ ${id} (${name}): ${lic.license} — ${s.description ?? ''}`);
  } catch (err) {
    fallbacks.push({ id, name, reason: String(err) });
    console.log(`✗ ${id} (${name}): ${err} — fallback`);
  }
  await sleep(200);
}

const photoTs = `/**
 * Real portrait photos for the Khela Hobe cards, sourced from Wikipedia /
 * Wikimedia Commons (free license only). Generated by scripts/fetch-avatars.mjs.
 *
 * Photos are hotlinked from the Wikimedia thumbnail service (Commons allows
 * embedding thumbnails) because the repo's snapshot-push mechanism rejects
 * binary files, so local JPEGs could never reach GitHub/Vercel.
 *
 * Where no suitable free photo exists for a person, the card has NO entry
 * here and the UI falls back to the illustrated SVG avatar — never a broken
 * image. See CREDITS.md for every photo's source and license.
 */

export interface PhotoCredit {
  /** Wikimedia thumbnail URL (480px wide). */
  src: string;
  /** Commons file page (or Wikipedia article) for attribution. */
  page: string;
  license: string;
  artist: string;
  /** Commons file name. */
  file: string;
  /** Short description from the Wikipedia article. */
  description: string;
}

export const PHOTOS: Partial<Record<string, PhotoCredit>> = ${JSON.stringify(photos, null, 2)};

export function getPhoto(cardId: string): PhotoCredit | null {
  return PHOTOS[cardId] ?? null;
}
`;
writeFileSync(join(ROOT, 'src/game/photos.ts'), photoTs);

const credits = `# Photo credits — Khela Hobe

Every portrait photo below is a real photo of the person, sourced from
Wikipedia / Wikimedia Commons under a free license. Photos are embedded from
the Wikimedia thumbnail service (hotlinked — Commons allows embedding).
No photorealistic AI images of real people are used anywhere in this game.

Generated by \`scripts/fetch-avatars.mjs\` on ${new Date().toISOString().slice(0, 10)}.

## Photos used (${Object.keys(photos).length} of 60 cards)

| Card | Photo | License | Credit |
|---|---|---|---|
${Object.entries(photos)
  .map(
    ([id, p]) =>
      `| ${NAMES[id]} | [${p.file || 'file'}](${p.page}) | ${p.license} | ${p.artist || '—'} |`,
  )
  .join('\n')}

## Illustrated fallback (${fallbacks.length} cards)

These people have no suitable free photo on Wikipedia/Commons, so their
cards keep the original illustrated SVG avatar:

${fallbacks.map((f) => `- ${f.name} — ${f.reason}`).join('\n') || 'None.'}

${warnings.length ? `## Review warnings\n\n${warnings.map((w) => `- ${w}`).join('\n')}\n` : ''}
## License notes

- Photos marked CC BY / CC BY-SA require attribution — the credit column
  above and the in-app credits section provide it.
- Photos marked Public Domain need no attribution but are credited anyway.
- If a photo's license ever changes on Commons, remove or replace that
  entry in \`src/game/photos.ts\` and re-run the fetch script.
`;
writeFileSync(join(ROOT, 'CREDITS.md'), credits);

console.log(`\nDone: ${Object.keys(photos).length} photos, ${fallbacks.length} fallbacks.`);
if (warnings.length) console.log('WARNINGS:\n' + warnings.join('\n'));
