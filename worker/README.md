# Khela Hobe TCG API — Worker

Cloudflare Worker `khela-hobe-tcg-api`, D1 database `khela-hobe-tcg`.
Live: https://khela-hobe-tcg-api.mdtasneem6397.workers.dev

## Layout

- `src/config.js` — pack/economy/battle constants (mirrors `src/game/tcg/config.ts`).
- `src/util.js` — crypto RNG, ids, JSON/error helpers.
- `src/generator.js` — TCG character generator (mirrors `src/game/tcg/roles.ts`), used by the admin endpoint.
- `src/game.js` — server-side pack rolls, damage, equipment, Elo, battle engine.
- `src/auth.js` — PBKDF2 passwords + session tokens.
- `src/store.js` — D1 store (all SQL lives here).
- `src/store-memory.js` — in-memory store with the same interface (tests only).
- `src/app.js` — HTTP router (the whole API).
- `src/index.js` — Worker entry point.
- `schema.sql` — D1 schema (15 tables). `seed.sql` — generated, do not hand-edit.
- `deploy-metadata.json`, `deploy.sh` — deploy config/script.

## Deploy

```sh
./worker/deploy.sh
```

Quirks learned the hard way:

1. `cf.py deploy` uploads the JS file as `worker-new.js`, so
   `deploy-metadata.json` must say `"main_module": "worker-new.js"`.
2. The D1 binding type in deploy metadata is `"d1"` with an `"id"` field
   (`"d1_database"` / `"database_id"` is rejected with error 10021).
3. A fresh Worker has `workers.dev` routing **disabled**; enable once via
   `POST /accounts/<account>/workers/scripts/khela-hobe-tcg-api/subdomain
   {"enabled": true}`. It takes minutes to propagate; expect intermittent
   Cloudflare 1042s until then.
4. `cf.py d1-import` currently fails with "Invalid JSON in import request
   body" — apply SQL with chunked `d1-query` calls instead
   (see `/tmp/apply_sql.py` pattern: strip `--` comments, split statements,
   one `d1-query` per statement). The seed's last statement needs its
   trailing `;` handling checked — a direct single-statement `d1-query`
   works.

## Seed

```sh
./node_modules/.bin/esbuild scripts/generate-tcg-seed.ts --bundle \
  --platform=node --format=esm --outfile=/tmp/gen-seed.mjs
node /tmp/gen-seed.mjs   # writes worker/seed.sql from src/game/cards.ts + roles.ts
```

## Secrets

`ADMIN_TOKEN` is read from the Worker environment (set as a secret in the
Cloudflare dashboard). No secret values live in this repo.

## Tests

```sh
npm run test:worker   # 15 tests, real HTTP handler vs MemoryStore
npm test              # full repo suite
```
