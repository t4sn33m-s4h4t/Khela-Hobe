# Khela Hobe TCG — Architecture & Roadmap

First functional version: Phases 1–3 (collection, packs + economy, bot battles).
Live at https://khela-hobe-eight.vercel.app/tcg/ — the original voting game is
unchanged and reachable from the TCG home.

## Roster

The roster is fixed: the same 60 politicians as `src/game/cards.ts`. No
character is added, removed or replaced. TCG identity is generated from the
existing data (fame 1–3 + group) by `src/game/tcg/roles.ts`:

- **Role** (8): high-damage attacker, defensive tank, speed fighter, healing
  specialist, energy manipulator, counterattacker, status specialist,
  transformation fighter. Assigned deterministically from group bias + a
  hash of the card id, so it is stable across reloads.
- **Abilities**: 1–2 actives (from a per-role pool), 1 passive, 1 ultimate.
  Fame-3 characters get a signature ability (e.g. Mujib — "March 7 Speech",
  Yunus — "Microcredit Vision"). All ability flavour is political-trait
  themed: speech, crowd, media, strategy, debate, rally, stamina. No
  invented superpowers, no invented wrongdoing.
- **Rarity** (Common / Rare / Epic / Legendary / Mythic) is assigned by
  collectibility/recognition, **not** by combat power. Fame 3 → Legendary,
  Mujib & Yunus → Mythic. The balance sim asserts rarity does not predict
  power (see below).
- **Editions** (Standard, Alternate Art, Full Art, Holographic, Secret Art,
  Limited Edition) are cosmetic only — identical stats.

## Data model (localStorage, versioned key `khela-hobe:tcg:v1`)

Shaped like future server tables so a backend can sync it later:

| Table | Contents |
|---|---|
| `users` | id, displayName, coins, createdAt, lastLoginDate, loginStreak, dailyCoinLedger |
| `card_instances` | instanceId, cardId, rarity, edition, acquiredAt, history[] — every copy is a unique instance |
| `decks` | deckId, name, cards (instance ids), createdAt, updatedAt |
| `battles` | battleId, mode, opponent, result, coinsEarned, ratingDelta, playedAt |
| `transactions` | txId, kind, amount, note, at — full coin history |
| `missions` | missionId, progress, target, claimed, period, date |
| `ratings` | rating, wins, losses (local ladder) |

## Damage formula

Hybrid, capped scaling (`src/game/tcg/battle.ts`):

```
attack  = attacker.attack × (1 + attackBoost% ) × (1 − defenderDebuff%)
raw     = BASE (4) + max(0, attack − defender.defence × 0.6) + abilityFlat
damage  = min(raw, 40% of defender max HP)   // capped scaling
```

Shields absorb first, counters reflect, passives tick each round. Energy:
start 3, +2 per turn, max 10. Switching costs 2 energy; damage stays on
benched fighters. Transform (upgrade condition met + owning a Rare/Epic+
copy of the same character) is temporary and never consumes the card.

## Economy

All numbers live in `src/game/tcg/config.ts` (pack rates, prices, rewards,
deck rules, battle rules, equipment table, missions). The dev panel
(`/tcg/dev`) can override pack rates and economy values at runtime; overrides
are stored in the save file.

- Packs: Basic 100, Premium 250 (guaranteed Rare+), Legendary 600
  (guaranteed Epic+), Special Event 400. Rates are shown in the UI before
  buying. Duplicate 4th+ copies refund 10 coins.
- Coins: battle win 50 / loss 15, daily login 100 (+streak bonus), missions
  30–80, weekly challenge 300. Daily caps: 300 from battles, 200 from
  missions — farming is bounded.
- Starter: every new player gets 1 free starter pack + 1 free 20-card
  starter deck (balanced, role-spread).

## Battles (v1: bots only)

- **Normal Fight**: pick any 3 owned characters.
- **Deck Fight**: exactly 20-card decks (max 3 copies of one card), starting
  hand 5, draw 1 per turn.
- **Ranked (v1)**: local ladder vs bots with Elo-style rating and a
  leaderboard. No card-snatching — see below.
- **Equipment**: every round, each player independently rolls equipment
  (heal / attack / defence / energy; powerful effects are rarer). Rolls use
  independent RNG streams per player, never identical by design.

## Balance

`runBalanceSim()` in `src/game/tcg/battle.ts` runs a round-robin all-vs-all
auto-battle (seeded RNG). It asserts every character's win rate stays within
35–65% and that rarity does not predict power (mean win rate per rarity
within a narrow band). Outliers are auto-tuned within a ±10% stat band
(attack/HP only) — role, abilities and rarity are never changed. The dev
panel shows the live report.

## Roadmap

- **Phase 4 — Online multiplayer (ranked 1v1 / 2v2 / 4v4) + card-snatching.**
  Requires a server: matchmaking, server-authoritative battle state,
  anti-cheat (server validates every move; clients never trust each other),
  and snatching as a server-side permanent transfer. Snatching is explicitly
  NOT in v1 because a browser-only transfer cannot be fair or permanent.
- **Phase 5 — Trading.** Server-mediated trades, trade offers, wishlist.
- **Phase 6 — Anti-cheat hardening.** Replay validation, rate limits,
  anomaly detection on win rates and pack pulls.
- **Phase 7 — Launch prep.** Season ladder resets, limited-edition event
  packs, leaderboards, and a proper onboarding flow.
