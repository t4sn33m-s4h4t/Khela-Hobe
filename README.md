# Khela Hobe — Bangladesh Politics Card Game

🎮 **Play it live: https://khela-hobe-eight.vercel.app/**

**Khela Hobe** ("The game is on") is a funny card game about Bangladesh politics.
Play a politician, win the face-off, take the round — and let the vote decide
who is the most powerful.

## How it works

- **60-card deck.** Every card shows only an illustrated avatar and a
  politician's name — no stats, no points. The card *is* the argument.
  Politicians from every side: the founders, BNP, Jamaat, the NCP and July
  generation, the interim government, Jatiya Party, smaller parties, and the
  media voices (Pinaki Bhattacharya, Elias Hossain and more).
- **2–10 players.** You play against computer opponents who fill the other
  seats. Everyone gets 6 cards; the game runs 6 rounds.
- **Play one card per round.** Each round, everyone plays one politician into
  the arena, one by one.
- **Face-off voting.** The arena cards fight in head-to-head duels. Everyone
  except the two card owners votes for the politician they think is more
  powerful. The duel winner's card stays in the bracket until one card
  remains — its owner wins the round.
- **A vote can never tie.** Every duel is decided by an odd number of
  ballots. If the voter panel is even, the Speaker (last round's winner)
  casts one extra gold casting vote. In 2-player games the crowd decides by
  revealing deck cards until one matches a duelling card's party.
- **Champion.** Most round wins after 6 rounds takes the crown. A tie at the
  top is settled by one final face-off under the same voting rules.

## Features

- Modern "Midnight Parliament" dark theme (light theme toggle included)
- Real card proportions (1 : 1.4, like a poker card), avatar beside the name
- Animated dealing, card flips, vote tallies and a champion celebration
- Searchable 60-card collection with detail cards
- Match log, live scoreboard, round pips, sound effects (WebAudio, no files)
- Game stats saved in localStorage; copy-result share button
- Bot AI with three difficulties — bots play and vote on hidden "fame"
  weights, and never see your hand or your pending vote

## Tech

Next.js (App Router) + React + TypeScript + Tailwind CSS v4 + Motion
(`motion/react`) + Zustand + Vitest. Fully client-side — no backend, no
database. The game engine lives in `src/game/engine.ts` as pure functions,
independent of React, and is covered by Vitest tests including an odd-panel
proof for player counts 2–10 and crowd-draw termination.

## Run it locally

```bash
npm install
npm run dev      # http://localhost:3000
npm test         # engine tests (Vitest)
npm run build    # production build
```

## Disclaimer

A work of satire. The cards are illustrated portraits of public figures for a
game of opinion — no stats, no claims, just the vote. The humour is about
slogans, speeches and election drama, never about real wrongdoing. Played for
fun, never for money.
