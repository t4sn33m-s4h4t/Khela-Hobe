# Khela Hobe TCG — Server API Contract

Backend for Phase 6 (online ranked 1v1 + card-snatching). The frontend
consumes this API; it never rolls packs, computes damage, or trusts
client-supplied game numbers.

- **Base URL (live):** `https://khela-hobe-tcg-api.mdtasneem6397.workers.dev`
- **Worker:** `khela-hobe-tcg-api` (Cloudflare Workers, account `93955ab12363ea1257db34c8f76a5bb0`)
- **Database:** D1 `khela-hobe-tcg` (`9ccc7463-9e18-4521-a4b4-5e7ea2e4fb2b`)
- **Source:** `worker/` in this repo (`worker/src/*.js`, bundled to `worker/dist/worker.js` by `worker/deploy.sh`)
- **Auth:** `Authorization: Bearer <session token>` on every endpoint marked 🔒.
- **Admin:** `x-admin-token: <ADMIN_TOKEN>` header; the secret lives only in the
  Cloudflare dashboard (Worker → Settings → Variables → Secrets). It is never
  in code. If it is not set, all `/admin/*` endpoints return `503 admin_not_configured`.
- **CORS:** enabled for `https://khela-hobe-eight.vercel.app` (and `http://localhost:3000` for dev).
- **Errors:** `{ "error": { "code": "<snake_case>", "message": "..." } }` with the HTTP status shown per endpoint.
- **IDs:** `user_*`, `card_*`, `deck_*`, `battle_*`, `tx_*`, `event_*` (opaque strings).
- **Sessions:** one active session per user; logging in again invalidates the previous token. Tokens expire after 7 days.

## Damage formula (server-authoritative)

Mirrors `src/game/tcg/battle.ts` exactly:

```
attack  = attacker.attack × (1 + attackBoost% ) × (1 − debuff%)
raw     = 8 + max(0, attack − defender.defence × 0.7) + abilityFlat
damage  = min(raw, 35% of defender max HP), minimum 1
```

> The Phase 6 brief described this as "BASE 4, defence × 0.6, cap 40%".
> That does not match the shipped engine (`BATTLE_RULES`: baseDamage 8,
> defenceFactor 0.7, maxDamageShare 0.35). The server follows the shipped
> engine so online and local battles agree.

Shields absorb first, counters reflect, passives tick at the start of a
turn, energy starts at 3, +2 per turn (max 10), switching costs 2 energy.
Equipment is rolled per player from `EQUIPMENT_TABLE` and applied only via
`use-equipment`. **Any `damage`/`hp`/`dealt` field sent by a client is
rejected with `tampered_action` — the server never applies a
client-supplied number.**

## Public

### `GET /` — service info
→ `200 { ok, service: "khela-hobe-tcg-api", version }`

### `GET /health`
→ `200 { ok: true }`

### `GET /packs`
→ `200 { packs: [{ id, name, price, cardsPerPack, rates: {Common, Rare, Epic, Legendary, Mythic}, guarantee }] }`
Pack ids: `basic` (100), `premium` (250, guaranteed Rare+), `legendary` (600, guaranteed Epic+), `event` (400, only while an event is active).

### `GET /characters`
→ `200 { characters: [{ id, name, photo_url, role, rarity, hp, attack, defence, speed, energy, fame, group, bio, abilities: [{id, kind, name, description, ability_kind, cost, power}] }] }`
Only published + enabled characters (the 60-card roster). Unpublished admin characters never appear here.

### `GET /rankings?mode=1v1&limit=50`
→ `200 { mode, rankings: [{ rank, username, userId, rating, wins, losses }] }`

### `GET /profile/:username`
→ `200 { username, collectionSize, rating, wins, losses, winRate, battles: [{ battleId, mode, opponent, result, playedAt }] }`
→ `404 user_not_found`

## Auth

### `POST /auth/register` `{ username, password }`
Username: 3–20 chars `[A-Za-z0-9_]`. Password: min 8 chars. Passwords are
PBKDF2-SHA256 (100k iterations, per-user 16-byte salt); only the hash + salt
are stored.
→ `201 { user: { id, username, coins, loginStreak, createdAt }, token, starter: { cards: [...], deckId } }`
New accounts get a free starter pack (5 cards: fame 3,2,2,1,1) + a 20-card
starter deck, and 0 coins (per `ECONOMY.startingCoins`).
→ `400 invalid_username | weak_password`, `409 username_taken`

### `POST /auth/login` `{ username, password }`
→ `200 { user, token }` (a new token is issued; the previous one stops working)
→ `401 invalid_credentials`

### `POST /auth/logout` 🔒
→ `200 { ok: true }` (clears the stored session)

### `GET /me` 🔒
→ `200 { user, collectionSize, rating, wins, losses }`

## Packs, collection, decks

### `POST /packs/open` 🔒 `{ packType }`
The server rolls the pack (rates from `src/game/tcg/config.ts`), deducts
coins server-side, creates the card instances, and returns them. A 4th+
copy of a character refunds 10 coins. `event` requires an active event.
→ `200 { pack, cards: [{ instanceId, characterId, name, rarity, edition, acquiredAt, acquiredVia }], coins, refunds, price }`
→ `400 unknown_pack | insufficient_coins | event_not_active`, `401 unauthorized`

### `GET /collection` 🔒
→ `200 { collection: [{ instance_id, character_id, rarity, edition, acquired_at, acquired_via, character_name, role, photo_url, hp, attack, defence, speed, energy }], count }`

### `GET /decks` 🔒
→ `200 { decks: [{ deck_id, name, cards: [instanceId…], is_starter, created_at, updated_at }] }`

### `POST /decks` 🔒 `{ name, cards: [instanceId × 20] }`
Validated server-side: exactly 20 cards, every instance owned by the
caller, max 3 copies of one character.
→ `201 { deck }` → `400 invalid_deck` (message lists every problem)

### `GET /transactions` 🔒
→ `200 { transactions: [{ tx_id, kind, amount, note, related_instance_id, at }] }` (latest 50; kinds: `pack | battle | mission | login | starter | refund | snatch | admin`)

## Daily login & missions

### `POST /daily-login` 🔒
Once per day: 100 coins + 10 per streak day (max +50). Streak resets if a day is missed.
→ `200 { alreadyClaimed, granted, streak, coins }`

### `GET /missions` 🔒
→ `200 { missions: [{ missionId, label, progress, target, claimed, period, date, reward }] }`
Missions: `winBattle` (40), `openPack` (30), `winTwoBattles` (80) daily; `weeklyWins` (300) weekly. Mission rewards are capped at 200 coins/day.

### `POST /missions/claim` 🔒 `{ missionId }`
→ `200 { granted, coins, missionId }`
→ `400 unknown_mission | mission_incomplete | already_claimed`

## Matchmaking & battles (ranked 1v1)

### `POST /matchmaking/join` 🔒 `{ mode: "1v1", team: [instanceId × 3] }`
Team: exactly 3 owned instances, distinct characters. Elo queue: matches
by rating proximity (±100, widening to ±300 after the opponent has waited
2 min, ±500 after 5 min). Only `1v1` is live; `2v2`/`4v4` return
`400 unsupported_mode` (planned).
→ `200 { matched: false, status: "waiting" }` or `{ matched: true, battleId, opponent }`

### `POST /matchmaking/leave` 🔒
→ `200 { ok: true, status: "idle" }`

### `GET /matchmaking/status` 🔒
→ `200 { status: "waiting" | "matched" | "idle", battleId?, joinedAt? }`

### `GET /battle/:id` 🔒 (participants only)
→ `200 { battle: { battleId, mode, players: [{userId, username}], status, winnerUserId, state, createdAt, finishedAt } }`
Poll this for state and to reconnect — it always returns the stored
server state. `state` shape:
`{ battleId, mode: "1v1", ranked: true, sides: [{ userId, username, fighters: [{ cardId, instanceId, name, hp, maxHp, attack, defence, speed, energy, attackBoost, shield, counter, debuff, silencedTurns, transformed, ultimateUsed, kos, abilities: { actives, passive, ultimate } }], activeIndex, equipment, equipmentUsed }], turnUserId, turn, log: [...], winnerUserId, over, snatched: { [winnerUserId]: instanceId } }`
→ `403 forbidden` (not a participant), `404 battle_not_found`

### `POST /battle/:id/action` 🔒 `{ type, abilityId?, toIndex? }`
`type` is one of:
- `attack` — basic attack with the active fighter.
- `ability` — requires `abilityId` (an active/ultimate id of the active fighter; energy cost and silence are checked server-side).
- `switch` — requires `toIndex` (bench fighter index; costs 2 energy; fainted fighters can't be switched to).
- `use-equipment` — applies the caller's currently rolled equipment once, then rolls a new one.
- `forfeit` — concedes; the opponent wins.

The server validates turn, ownership, energy, and legality, computes
damage itself, advances the turn, and finishes the battle when a side has
no fighters left. On finish it applies Elo (K=24), battle coins
(win 50 / loss 15, daily cap 300), and mission progress.
→ `200 { state, over, winnerUserId, status: "active" | "finished" }`
→ `400 tampered_action | unknown_ability | ability_required | not_enough_energy | silenced | invalid_switch_target | already_active | switch_target_fainted | no_equipment | unknown_action`, `403 not_your_turn | forbidden`, `404 battle_not_found`, `409 battle_over`

### `GET /battle/:id/opponent-collection` 🔒 (winner only)
After a **ranked win**, before the snatch is claimed, the winner may
enumerate the direct opponent's **full** collection so the snatch picker
can offer any eligible card — not just the battle-team cards. Same gate
as `POST /battle/:id/snatch`, minus the transfer.
→ `200 { opponent: { userId, username }, collection: [{ instance_id, character_id, rarity, edition, acquired_at, acquired_via, character_name, role, photo_url, hp, attack, defence, speed, energy }], count }`
→ `401 unauthorized`, `403 forbidden` (not a participant) | `not_winner` (loser) | `not_ranked`, `404 battle_not_found`, `409 battle_not_finished | already_snatched`
The endpoint never exposes a collection outside this exact situation:
loser, non-participant, unfinished battle, and already-snatched are all
rejected. If it fails, the frontend falls back to the battle-team cards.

### `POST /battle/:id/snatch` 🔒 `{ instanceId }`
After a **ranked win**, the winner takes exactly one card from their
**direct opponent's** collection (any rarity; duplicate copies are
individually eligible). One snatch per winner per battle. The transfer is
atomic (D1 batch: ownership change + both `snatch` transaction records +
battle state update).
→ `200 { ok: true, snatched: { instanceId, characterId } }`
→ `400 battle_not_finished | already_snatched | instance_not_found | snatch_failed`, `403 not_winner | not_opponent_card`

## Admin (`x-admin-token` required)

### `POST /admin/characters` `{ id?, name, photoUrl, abilityDescription, abilityName?, abilityKind?, abilityCost?, abilityPower?, group?, fame?, bio? }`
Creates a character from the developer-supplied photo + name + ability
description. Role, stats, rarity, passive and ultimate are auto-generated
by the same generator as the roster (`worker/src/generator.js`, mirrors
`src/game/tcg/roles.ts`); the supplied description becomes the signature
ability. **Created unpublished** — it is not in the roster until published.
→ `201 { character, abilities, balance: { rosterSize, meanHp, meanAttack, hpVsMeanPct, attackVsMeanPct, withinTenPctBand, rarity, note }, published: false, note }`
→ `409 character_exists`

### `POST /admin/characters/:id/publish`
→ `200 { character }` (sets `published=1, enabled=1`)

### `PATCH /admin/characters/:id` `{ name?, photo_url?, role?, rarity?, hp?, attack?, defence?, speed?, energy?, fame?, group?, bio?, enabled?, published? }`
→ `200 { character }` → `404 character_not_found`

### `GET /admin/users`
→ `200 { users: [{ id, username, coins, login_streak, created_at, last_login }] }`

### `GET /admin/battles`
→ `200 { battles: [...] }` (latest 50, full records)

### `GET /admin/transfers`
→ `200 { transfers: [...] }` (all `snatch` transactions, latest 100)

### `POST /admin/events` `{ name, packType?, rates?, startsAt, endsAt }`
Configures a special event pack (used by `POST /packs/open` with `packType: "event"` while active).
→ `201 { event }`

## Deploy notes

- Build + deploy: `./worker/deploy.sh` (esbuild bundle → `cf.py deploy`).
  `cf.py` uploads the file as `worker-new.js`, so `worker/deploy-metadata.json`
  must keep `"main_module": "worker-new.js"` and the D1 binding as
  `{"type": "d1", "name": "DB", "id": "<database uuid>"}`.
- A fresh Worker has `workers.dev` routing **disabled** by default; enable it once with:
  `POST /accounts/<account>/workers/scripts/khela-hobe-tcg-api/subdomain {"enabled": true}`
  (it takes a few minutes to propagate to all edge nodes; early requests may
  return Cloudflare error 1042 intermittently).
- Schema: `worker/schema.sql` (15 tables). Seed: `worker/seed.sql`, generated
  from the repo roster by `scripts/generate-tcg-seed.ts` — never hand-edit it.
- `ADMIN_TOKEN` must be set as a Worker secret in the Cloudflare dashboard.
- Tests: `npm run test:worker` (15 tests) or `npm test` (full suite, 166 tests).
  Tests run the real HTTP handler against an in-memory store seeded from
  the same roster data; they do not touch D1.

## Not yet built

- 2v2 / 4v4 matchmaking and battles (battle_records supports the modes; matchmaking returns `unsupported_mode`).
- Trading (Phase 5), replay validation / rate limits / anomaly detection (Phase 6 hardening in the roadmap's numbering), seasons.
- A live online match between two real devices has **not** been verified — only curl round-trips and same-process test battles. The coordinator should have the user test create-room/join from two devices once the frontend lands.
