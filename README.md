# Khela Hobe — Bangladesh Politics Card Game

🎮 **Play it live: https://khela-hobe-eight.vercel.app/**

**Khela Hobe** ("The game is on") is a funny card game about Bangladesh politics.
Play a politician, win the face-off, take the round — and let the vote decide
who is the most powerful.

## How it works

- **60-card deck.** Every card shows a real portrait photo (free-license
  Wikimedia Commons images, with an illustrated avatar fallback where no
  photo exists) and a politician's name — no stats, no points. The card *is*
  the argument. Politicians from every side: the founders, BNP, Jamaat, the
  NCP and July generation, the interim government, Jatiya Party, smaller
  parties, and the media voices (Pinaki Bhattacharya, Elias Hossain and more).
  Photo credits: see `CREDITS.md` and the credits section in the card
  collection.
- **2–10 players.** You play against computer opponents who fill the other
  seats. Everyone gets 6 cards; the game runs 6 rounds.
- **Play one card per round.** Each round, everyone plays one politician into
  the arena, one by one. Played cards appear face-up in the arena the moment
  they are played.
- **Duel voting — tap the card.** The arena cards fight in head-to-head
  duels. Everyone except the two card owners votes by tapping the card they
  think is more powerful. The duel winner's card stays in the bracket until
  one card remains — its owner wins the round.
- **A vote can never tie.** Every duel is decided by an odd number of
  ballots. If the voter panel is even, the Speaker (last round's winner)
  casts one extra gold casting vote. In 2-player games the crowd decides by
  revealing deck cards until one matches a duelling card's party.
- **Champion.** Most round wins after 6 rounds takes the crown. A tie at the
  top is settled by one final duel under the same voting rules.
- **Team mode.** 10 teams of 6 cards (BNP, BAL, NCP, Interim Government and
  six more). Players pick a team in seating order; your hand is exactly your
  team's 6 cards, and unpicked teams form the draw pile. Works in bot mode
  and online.
- **Play with friends (online).** Create a room (`KH-XXXX`) and share the
  link, or join with a code. Peer-to-peer via PeerJS and the free public
  PeerServer cloud — no account, no server. The host owns the game state and
  broadcasts it; clients send their actions.
- **Turn timer (2 minutes).** Every turn and every duel vote shows a
  countdown ring. In bot mode the timer auto-plays a card for you at zero;
  online, an idle player is kicked and their cards are auto-played.
- **Vote to kick (online).** Start a yes/no vote against a player (60% of
  eligible voters, rounded up, 30-second window, 2-minute cooldown after a
  failed vote). Bots can't be vote-kicked.
- **In-game chat.** Right rail on desktop, bottom sheet on mobile, with
  S/M/L size presets and a drag handle (size saved in localStorage). Bots
  drop occasional political banter. Session-only.
- **Colour-coded match log.** Round wins and champions in amber, votes and
  duels in violet, kicks and warnings in red, joins and leaves in sky blue,
  chat in light grey, system info in muted grey — with a legend.
- **Instruction banner.** The arena always tells you exactly what to do
  right now, for the current phase (and your team, in team mode).

## Features

- Modern "Midnight Parliament" dark theme (light theme toggle included)
- Real card proportions (1 : 1.4, like a poker card), avatar beside the name
- Animated dealing, card flips, vote tallies and a champion celebration
- Searchable 60-card collection with detail cards
- Match log, live scoreboard, round pips, sound effects (WebAudio, no files)
- Card backs carry an original SVG silhouette of the Jatiya Sangsad Bhaban
  (Bangladesh National Parliament House)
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
