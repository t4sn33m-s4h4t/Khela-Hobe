/**
 * Khela Hobe — pure game engine.
 *
 * Framework-free, no React imports, no timers, no DOM. Every function takes
 * a state and returns a new state (immutable updates). All randomness comes
 * from an `rng` argument supplied by the caller (the Zustand store), so the
 * engine is fully deterministic in tests.
 *
 * THE NO-TIE VOTING SYSTEM
 * ------------------------
 * Every vote is a duel between exactly 2 cards. The voters are all
 * players except the two card owners. If that panel is even, the Speaker
 * (previous round's winner; round 1: the player who played first) casts one
 * extra casting ballot, so the ballot count is always odd and a strict
 * majority always exists. In 2-player games there are no neutral voters, so
 * the crowd decides by revealing deck cards until one matches a duelling
 * card's party (reshuffle once, then first-played fallback — always
 * terminates).
 */

import { ALL_CARD_IDS, getCard } from './cards';
import { TEAMS, getTeam, unpickedTeamCards } from './teams';

export type Difficulty = 'easy' | 'normal' | 'hard';

export type Phase =
  | 'setup'
  | 'dealing'
  | 'play'
  | 'arena'
  | 'duel'
  | 'duelResult'
  | 'roundEnd'
  | 'finalDuel'
  | 'gameOver';

export type Rng = () => number;

export const ROUNDS_PER_GAME = 6;
export const CARDS_PER_HAND = 6;
export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = 10;

export interface PlayerState {
  id: number;
  name: string;
  isHuman: boolean;
  hand: string[];
  roundWins: number;
  /** disconnected or kicked — their turns and votes are auto-played */
  away?: boolean;
  /** removed by a vote-to-kick (multiplayer) or by the idle timer */
  kicked?: boolean;
}

export interface DuelCard {
  cardId: string;
  ownerId: number;
  /** 0-based order the card was played into the arena this round */
  playedOrder: number;
}

export interface Vote {
  voterId: number;
  cardId: string;
  /** true for the Speaker's extra casting ballot */
  speaker: boolean;
}

export interface DuelState {
  a: DuelCard;
  b: DuelCard;
  votes: Vote[];
  /** voter ids (non-owners) */
  panel: number[];
  /** id of the player casting the extra ballot, or null when the panel is odd */
  speakerId: number | null;
  /** true in 2-player games: no neutral voters, the crowd decides */
  crowd: boolean;
  /** card ids revealed by the crowd draw, in order */
  reveals: string[];
  winnerCardId: string | null;
}

/** Log entry colour kind (see MatchLog legend). */
export type LogKind =
  | 'info'
  | 'round'
  | 'champion'
  | 'vote'
  | 'duel'
  | 'kick'
  | 'warning'
  | 'join'
  | 'leave'
  | 'chat';

export interface LogEntry {
  id: number;
  text: string;
  kind: LogKind;
}

export interface GameState {
  gameId: number;
  phase: Phase;
  playerCount: number;
  difficulty: Difficulty;
  players: PlayerState[];
  /** draw pile (only used by the 2-player crowd draw and final-duel draws) */
  deck: string[];
  discard: string[];
  round: number;
  /** seating order of play for the current round (rotates each round) */
  playOrder: number[];
  currentTurn: number | null;
  playedThisRound: DuelCard[];
  duelQueue: DuelCard[];
  currentDuel: DuelState | null;
  roundWinnerId: number | null;
  /** player ids tied at the top after round 6 (final duel) */
  finalists: number[];
  inFinalDuel: boolean;
  championId: number | null;
  /** previous round's winner — the Speaker for casting votes */
  speakerId: number | null;
  log: LogEntry[];
  logSeq: number;
  /** team mode: each player's hand is exactly their team's 6 cards */
  teamMode: boolean;
  /** team id per player (null in classic mode) */
  teamByPlayer: (string | null)[];
}

const HUMAN_NAMES = ['You'];
export const BOT_NAMES = [
  'Rafi',
  'Nusrat',
  'Tanvir',
  'Mitu',
  'Shakib',
  'Priya',
  'Arif',
  'Lamia',
  'Hasan',
];

/* ------------------------------------------------------------------ */
/* helpers                                                             */
/* ------------------------------------------------------------------ */

export function shuffle<T>(arr: readonly T[], rng: Rng): T[] {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function log(state: GameState, text: string, kind: LogKind = 'info'): GameState {
  return {
    ...state,
    log: [...state.log, { id: state.logSeq, text, kind }],
    logSeq: state.logSeq + 1,
  };
}

/** Append a chat message to the match log (neutral colour). Exported for
 *  the store, which mirrors chat into the log. */
export function logChat(state: GameState, senderName: string, text: string): GameState {
  return log(state, `${senderName}: ${text}`, 'chat');
}

/** Append a join/leave/kick/warning line to the log. Exported for the
 *  store and net layer (multiplayer events live outside the engine). */
export function logEvent(state: GameState, text: string, kind: LogKind): GameState {
  return log(state, text, kind);
}

function playerName(state: GameState, id: number): string {
  return state.players[id]?.name ?? `Player ${id + 1}`;
}

function cardName(cardId: string): string {
  return getCard(cardId).name;
}

/* ------------------------------------------------------------------ */
/* game creation                                                       */
/* ------------------------------------------------------------------ */

export interface CreateGameOptions {
  /**
   * Team mode: one team id per player, in seating order. Each player's hand
   * is exactly their team's 6 cards and the deck is the unpicked teams'
   * cards. Invalid or incomplete picks fall back to a classic deal.
   */
  teamPicks?: (string | null)[];
}

export function createGame(
  playerCount: number,
  difficulty: Difficulty,
  rng: Rng,
  gameId: number,
  opts: CreateGameOptions = {},
): GameState {
  const count = Math.min(MAX_PLAYERS, Math.max(MIN_PLAYERS, playerCount));
  const picks = opts.teamPicks ?? [];
  const teamMode =
    picks.length === count &&
    picks.every((p): p is string => p !== null) &&
    new Set(picks).size === count &&
    picks.every((p) => TEAMS.some((t) => t.id === p));

  let deck: string[];
  let hands: string[][];
  if (teamMode) {
    hands = picks.map((teamId) => shuffle(getTeam(teamId).cardIds, rng));
    deck = shuffle(unpickedTeamCards(picks), rng);
  } else {
    deck = shuffle(ALL_CARD_IDS, rng);
    hands = Array.from({ length: count }, (_, i) =>
      deck.slice(i * CARDS_PER_HAND, (i + 1) * CARDS_PER_HAND),
    );
    deck = deck.slice(count * CARDS_PER_HAND);
  }
  const players: PlayerState[] = Array.from({ length: count }, (_, i) => ({
    id: i,
    name: i === 0 ? HUMAN_NAMES[0] : BOT_NAMES[(i - 1) % BOT_NAMES.length],
    isHuman: i === 0,
    hand: hands[i],
    roundWins: 0,
  }));
  const remaining = deck;
  const playOrder = players.map((p) => p.id);
  let state: GameState = {
    gameId,
    phase: 'dealing',
    playerCount: count,
    difficulty,
    players,
    deck: remaining,
    discard: [],
    round: 1,
    playOrder,
    currentTurn: playOrder[0],
    playedThisRound: [],
    duelQueue: [],
    currentDuel: null,
    roundWinnerId: null,
    finalists: [],
    inFinalDuel: false,
    championId: null,
    speakerId: null,
    log: [],
    logSeq: 0,
    teamMode,
    teamByPlayer: teamMode ? [...picks] : Array.from({ length: count }, () => null),
  };
  state = log(
    state,
    teamMode
      ? `Team game started — ${count} players, 6 rounds. Each team plays its own 6 cards. Good luck!`
      : `Game started — ${count} players, 6 rounds. Good luck!`,
  );
  return state;
}

export function finishDealing(state: GameState): GameState {
  if (state.phase !== 'dealing') return state;
  return log({ ...state, phase: 'play' }, `Round 1 — play your first card.`);
}

/* ------------------------------------------------------------------ */
/* playing cards                                                       */
/* ------------------------------------------------------------------ */

export function playCard(state: GameState, playerId: number, cardId: string): GameState {
  if (state.phase !== 'play') return state;
  if (state.currentTurn !== playerId) return state;
  const player = state.players[playerId];
  if (!player || !player.hand.includes(cardId)) return state;

  const players = state.players.map((p) =>
    p.id === playerId ? { ...p, hand: p.hand.filter((c) => c !== cardId) } : p,
  );
  const played: DuelCard = {
    cardId,
    ownerId: playerId,
    playedOrder: state.playedThisRound.length,
  };
  let next: GameState = {
    ...state,
    players,
    playedThisRound: [...state.playedThisRound, played],
  };
  next = log(next, `${playerName(state, playerId)} played ${cardName(cardId)}.`);
  const playedCount = next.playedThisRound.length;
  if (playedCount >= state.playerCount) {
    return { ...next, phase: 'arena', currentTurn: null };
  }
  const nextTurn = state.playOrder[playedCount % state.playOrder.length];
  return { ...next, currentTurn: nextTurn };
}

/* ------------------------------------------------------------------ */
/* duels                                                               */
/* ------------------------------------------------------------------ */

/** The voting panel for a duel: non-owners, plus a Speaker casting ballot
 *  when the panel is even. Returns the crowd flag for 2-player games. */
export function computePanel(
  state: GameState,
  duel: { a: DuelCard; b: DuelCard },
): { panel: number[]; speakerId: number | null; crowd: boolean } {
  const owners = new Set([duel.a.ownerId, duel.b.ownerId]);
  if (state.playerCount === 2) return { panel: [], speakerId: null, crowd: true };
  const panel = state.players.map((p) => p.id).filter((id) => !owners.has(id));
  if (panel.length % 2 === 1) return { panel, speakerId: null, crowd: false };
  // Even panel — the Speaker adds one casting ballot.
  const order = state.players.map((p) => p.id);
  let speaker = state.speakerId ?? state.playOrder[0];
  let idx = order.indexOf(speaker);
  if (idx < 0) idx = 0;
  // The Speaker must not be an owner of a fighting card.
  while (owners.has(order[idx])) idx = (idx + 1) % order.length;
  speaker = order[idx];
  return { panel, speakerId: speaker, crowd: false };
}

function makeDuel(state: GameState, a: DuelCard, b: DuelCard): DuelState {
  const { panel, speakerId, crowd } = computePanel(state, { a, b });
  return { a, b, votes: [], panel, speakerId, crowd, reveals: [], winnerCardId: null };
}

/** Move from the arena into the duel bracket. */
export function beginDuels(state: GameState): GameState {
  if (state.phase !== 'arena') return state;
  if (state.playedThisRound.length < 2) return state;
  const next: GameState = { ...state, duelQueue: [...state.playedThisRound] };
  return startNextDuel(next);
}

/** Start the next duel from the queue, or settle the round if one card is left. */
function startNextDuel(state: GameState): GameState {
  const queue = state.duelQueue;
  if (queue.length === 0) return state;
  if (queue.length === 1) {
    // Sole survivor (a bye) wins the round / the final.
    return settleRoundWinner(state, queue[0]);
  }
  const [a, b, ...rest] = queue;
  const duel = makeDuel(state, a, b);
  let next: GameState = {
    ...state,
    duelQueue: rest,
    currentDuel: duel,
    phase: state.inFinalDuel ? 'finalDuel' : 'duel',
  };
  next = log(
    next,
    `Duel: ${cardName(a.cardId)} vs ${cardName(b.cardId)} — ${duel.crowd ? 'the crowd decides!' : `${duel.panel.length} voter${duel.panel.length === 1 ? '' : 's'}${duel.speakerId !== null ? ' + Speaker casting vote' : ''}`}.`,
    'vote',
  );
  return next;
}

/** The winner of a duel (or the sole survivor) takes the round / the game. */
function settleRoundWinner(state: GameState, winner: DuelCard): GameState {
  if (state.inFinalDuel) {
    let next: GameState = {
      ...state,
      championId: winner.ownerId,
      phase: 'gameOver',
      currentDuel: null,
      duelQueue: [],
    };
    next = log(
      next,
      `🏆 ${playerName(state, winner.ownerId)} wins the final duel with ${cardName(winner.cardId)} — CHAMPION!`,
      'champion',
    );
    return next;
  }
  const players = state.players.map((p) =>
    p.id === winner.ownerId ? { ...p, roundWins: p.roundWins + 1 } : p,
  );
  let next: GameState = {
    ...state,
    players,
    roundWinnerId: winner.ownerId,
    speakerId: winner.ownerId,
    phase: 'roundEnd',
    currentDuel: null,
    duelQueue: [],
  };
  next = log(
    next,
    `Round ${state.round} — ${cardName(winner.cardId)} takes it for ${playerName(state, winner.ownerId)}.`,
    'round',
  );
  return next;
}

/* ------------------------------------------------------------------ */
/* voting                                                              */
/* ------------------------------------------------------------------ */

/** Cast one ballot. The Speaker's vote is recorded twice: once as a normal
 *  ballot and once as the distinct gold "★ Speaker" casting ballot. */
export function castVote(state: GameState, voterId: number, cardId: string): GameState {
  const duel = state.currentDuel;
  if (!duel || duel.winnerCardId) return state;
  if (state.phase !== 'duel' && state.phase !== 'finalDuel') return state;
  if (duel.crowd) return state;
  if (!duel.panel.includes(voterId)) return state;
  if (duel.votes.some((v) => v.voterId === voterId && !v.speaker)) return state;
  if (cardId !== duel.a.cardId && cardId !== duel.b.cardId) return state;

  const votes = [...duel.votes, { voterId, cardId, speaker: false }];
  // The Speaker's ballot counts twice — the second one is the casting vote.
  if (voterId === duel.speakerId) {
    votes.push({ voterId, cardId, speaker: true });
  }
  const expected = duel.panel.length + (duel.speakerId !== null ? 1 : 0);
  let next: GameState = {
    ...state,
    currentDuel: { ...duel, votes },
  };
  next = log(
    next,
    `${playerName(state, voterId)} voted for ${cardName(cardId)}${voterId === duel.speakerId ? ' ★ (Speaker casting vote)' : ''}.`,
    'vote',
  );
  if (votes.length < expected) return next;
  return resolveDuel(next);
}

/** Tally the ballots. The ballot count is always odd, so a strict majority
 *  always exists and a tie is mathematically impossible. */
function resolveDuel(state: GameState): GameState {
  const duel = state.currentDuel;
  if (!duel) return state;
  const countA = duel.votes.filter((v) => v.cardId === duel.a.cardId).length;
  const countB = duel.votes.filter((v) => v.cardId === duel.b.cardId).length;
  if (countA === countB) {
    // Unreachable by construction (odd ballot count) — guard anyway.
    throw new Error(`Tied duel ${countA}–${countB}: the voting system failed its invariant.`);
  }
  const winner = countA > countB ? duel.a : duel.b;
  const loser = countA > countB ? duel.b : duel.a;
  let next: GameState = {
    ...state,
    currentDuel: { ...duel, winnerCardId: winner.cardId },
    phase: 'duelResult',
  };
  next = log(
    next,
    `Result: ${cardName(winner.cardId)} beats ${cardName(loser.cardId)} ${Math.max(countA, countB)}–${Math.min(countA, countB)}.`,
    'duel',
  );
  return next;
}

/* ------------------------------------------------------------------ */
/* 2-player crowd draw                                                 */
/* ------------------------------------------------------------------ */

/** Reveal deck cards until one matches a duelling card's party. Reshuffles
 *  the discard pile once if the deck runs out; if still no match, the
 *  first-played card wins. Always terminates. */
export function crowdDraw(state: GameState, rng: Rng): GameState {
  const duel = state.currentDuel;
  if (!duel || !duel.crowd || duel.winnerCardId) return state;
  if (state.phase !== 'duel' && state.phase !== 'finalDuel') return state;

  const parties = [getCard(duel.a.cardId).group, getCard(duel.b.cardId).group];
  let deck = [...state.deck];
  let discard = [...state.discard];
  const reveals: string[] = [];
  let reshuffled = false;
  let winner: DuelCard | null = null;

  while (!winner) {
    if (deck.length === 0) {
      if (discard.length === 0 || reshuffled) break;
      deck = shuffle(discard, rng);
      discard = [];
      reshuffled = true;
    }
    const revealed = deck.pop()!;
    reveals.push(revealed);
    discard.push(revealed);
    const group = getCard(revealed).group;
    if (group === parties[0]) winner = duel.a;
    else if (group === parties[1]) winner = duel.b;
  }
  if (!winner) winner = duel.a; // first-played fallback

  let next: GameState = {
    ...state,
    deck,
    discard,
    currentDuel: { ...duel, reveals, winnerCardId: winner.cardId },
    phase: 'duelResult',
  };
  next = log(
    next,
    `The crowd reveals ${reveals.map((r) => cardName(r)).join(', ')} — the crowd backs ${cardName(winner.cardId)}!`,
    'duel',
  );
  return next;
}

/* ------------------------------------------------------------------ */
/* advancing                                                           */
/* ------------------------------------------------------------------ */

/** After the duel-result reveal: loser to the discard pile, winner back
 *  into the bracket, then the next duel — or the round winner. */
export function advanceDuel(state: GameState): GameState {
  const duel = state.currentDuel;
  if (!duel || !duel.winnerCardId) return state;
  if (state.phase !== 'duelResult') return state;
  const winner = duel.winnerCardId === duel.a.cardId ? duel.a : duel.b;
  const loser = duel.winnerCardId === duel.a.cardId ? duel.b : duel.a;
  const next: GameState = {
    ...state,
    discard: [...state.discard, loser.cardId],
    duelQueue: [...state.duelQueue, winner],
    currentDuel: null,
  };
  return startNextDuel(next);
}

/** After the round-end banner: next round, or champion / final duel. */
export function nextRound(state: GameState): GameState {
  if (state.phase !== 'roundEnd') return state;
  if (state.round >= ROUNDS_PER_GAME) {
    const maxWins = Math.max(...state.players.map((p) => p.roundWins));
    const tied = state.players.filter((p) => p.roundWins === maxWins);
    if (tied.length === 1) {
      let next: GameState = {
        ...state,
        championId: tied[0].id,
        phase: 'gameOver',
      };
      next = log(next, `🏆 ${playerName(state, tied[0].id)} is the champion with ${maxWins} round win${maxWins === 1 ? '' : 's'}!`, 'champion');
      return next;
    }
    let next: GameState = {
      ...state,
      finalists: tied.map((p) => p.id),
      phase: 'finalDuel',
    };
    next = log(
      next,
      `Tied at the top (${maxWins} wins each) — ${tied.map((p) => p.name).join(' and ')} go to a final duel!`,
      'duel',
    );
    return next;
  }
  const playOrder = [...state.playOrder.slice(1), state.playOrder[0]];
  let next: GameState = {
    ...state,
    round: state.round + 1,
    playOrder,
    currentTurn: playOrder[0],
    playedThisRound: [],
    duelQueue: [],
    currentDuel: null,
    roundWinnerId: null,
    phase: 'play',
  };
  next = log(next, `Round ${state.round + 1} — ${playerName(state, playOrder[0])} plays first.`);
  return next;
}

/** Each finalist draws one card from the deck (reshuffling the discard pile
 *  if needed) and the final-duel bracket begins. */
export function beginFinalDuel(state: GameState, rng: Rng): GameState {
  if (state.phase !== 'finalDuel' || state.finalists.length < 2) return state;
  let deck = [...state.deck];
  let discard = [...state.discard];
  const drawn: DuelCard[] = [];
  state.finalists.forEach((playerId, i) => {
    if (deck.length === 0) {
      deck = shuffle(discard, rng);
      discard = [];
    }
    const cardId = deck.pop();
    if (cardId) drawn.push({ cardId, ownerId: playerId, playedOrder: i });
  });
  if (drawn.length < 2) return state;
  let next: GameState = {
    ...state,
    deck,
    discard,
    duelQueue: drawn,
    inFinalDuel: true,
    playedThisRound: drawn,
  };
  next = log(next, `Final duel — each finalist draws a card.`, 'duel');
  return startNextDuel(next);
}

/* ------------------------------------------------------------------ */
/* bot AI                                                              */
/* ------------------------------------------------------------------ */

/** Bots save their big names for the end: lowest fame in rounds 1–4,
 *  highest fame in rounds 5–6. */
export function botChooseCard(hand: string[], round: number, rng: Rng): string {
  const late = round >= 5;
  const sorted = [...hand].sort((a, b) => {
    const fa = getCard(a).fame;
    const fb = getCard(b).fame;
    return late ? fb - fa : fa - fb;
  });
  const bestFame = getCard(sorted[0]).fame;
  const best = sorted.filter((c) => getCard(c).fame === bestFame);
  return best[Math.floor(rng() * best.length)];
}

function leaderId(state: GameState): number | null {
  const max = Math.max(...state.players.map((p) => p.roundWins));
  const leaders = state.players.filter((p) => p.roundWins === max && max > 0);
  return leaders.length === 1 ? leaders[0].id : null;
}

/** Vote = fame + noise. Difficulty is the size of the noise; on Hard, bots
 *  also gang up on the current leader. Bots never see the human's hand or
 *  pending vote — they only see the two duelling cards. */
export function botChooseVote(
  duel: DuelState,
  difficulty: Difficulty,
  state: GameState,
  rng: Rng,
): string {
  const noiseRange = difficulty === 'easy' ? 2.0 : difficulty === 'normal' ? 1.0 : 0.4;
  const leader = leaderId(state);
  const score = (d: DuelCard): number => {
    let s = getCard(d.cardId).fame + (rng() * 2 - 1) * noiseRange;
    if (difficulty === 'hard' && leader !== null && d.ownerId === leader) s -= 0.5;
    return s;
  };
  return score(duel.a) >= score(duel.b) ? duel.a.cardId : duel.b.cardId;
}

/** All ballots currently cast for a card, for the tally UI. */
export function tally(duel: DuelState): { a: number; b: number } {
  return {
    a: duel.votes.filter((v) => v.cardId === duel.a.cardId).length,
    b: duel.votes.filter((v) => v.cardId === duel.b.cardId).length,
  };
}

/** Total ballots expected in a duel (panel + Speaker casting ballot, if any). */
export function expectedBallots(duel: DuelState): number {
  return duel.panel.length + (duel.speakerId !== null ? 1 : 0);
}

/** Can this voter vote for this card right now? (Used by the click-to-vote
 *  UI and its tests — the single source of truth for vote eligibility.) */
export function canVote(state: GameState, voterId: number, cardId: string): boolean {
  const duel = state.currentDuel;
  if (!duel || duel.winnerCardId) return false;
  if (state.phase !== 'duel' && state.phase !== 'finalDuel') return false;
  if (duel.crowd) return false;
  if (!duel.panel.includes(voterId)) return false;
  if (duel.votes.some((v) => v.voterId === voterId && !v.speaker)) return false;
  return cardId === duel.a.cardId || cardId === duel.b.cardId;
}

/* ------------------------------------------------------------------ */
/* idle / kick fallbacks (turn timer, vote-to-kick, disconnects)       */
/* ------------------------------------------------------------------ */

/**
 * Remove a player from active play. They stay in the game (the player
 * count and the voting panels must not change mid-game) but every future
 * turn and vote of theirs is auto-played by the simple fallback. The
 * reason is announced in the match log.
 */
export function kickPlayer(
  state: GameState,
  playerId: number,
  reason: 'idle' | 'vote' | 'disconnect',
): GameState {
  const player = state.players[playerId];
  if (!player || player.kicked) return state;
  const players = state.players.map((p) =>
    p.id === playerId ? { ...p, away: true, kicked: reason !== 'disconnect' } : p,
  );
  const reasonText =
    reason === 'idle'
      ? 'for being idle'
      : reason === 'vote'
        ? 'by vote'
        : 'disconnected';
  let next: GameState = { ...state, players };
  next = log(
    next,
    `${player.name} was kicked ${reasonText} — their remaining cards will be auto-played.`,
    'kick',
  );
  return next;
}

/** Mark a player away (disconnect) without the "kicked" label. */
export function markAway(state: GameState, playerId: number): GameState {
  const player = state.players[playerId];
  if (!player || player.away) return state;
  const players = state.players.map((p) =>
    p.id === playerId ? { ...p, away: true } : p,
  );
  let next: GameState = { ...state, players };
  next = log(
    next,
    `${player.name} left the game — their remaining cards will be auto-played.`,
    'leave',
  );
  return next;
}

/**
 * Auto-play one card for a player (their own turn, bot-style pick). Used
 * when the turn timer expires in solo mode (the human is never kicked —
 * the game just continues) and for away/kicked players in multiplayer.
 */
export function autoPlayTurn(state: GameState, playerId: number, rng: Rng): GameState {
  if (state.phase !== 'play' || state.currentTurn !== playerId) return state;
  const player = state.players[playerId];
  if (!player || player.hand.length === 0) return state;
  const cardId = botChooseCard(player.hand, state.round, rng);
  // The play itself is already logged by playCard; the timer/kick
  // announcement is logged separately by the caller.
  return playCard(state, playerId, cardId);
}

/**
 * Auto-cast one pending vote for a player (bot-style pick). Used when a
 * voter's turn timer expires and for away/kicked players in a duel panel,
 * so a slow or missing voter can never stall the game.
 */
export function autoVote(state: GameState, voterId: number, rng: Rng): GameState {
  const duel = state.currentDuel;
  if (!duel || duel.winnerCardId || duel.crowd) return state;
  if (!duel.panel.includes(voterId)) return state;
  if (duel.votes.some((v) => v.voterId === voterId && !v.speaker)) return state;
  const pick = botChooseVote(duel, state.difficulty, state, rng);
  return castVote(state, voterId, pick);
}
