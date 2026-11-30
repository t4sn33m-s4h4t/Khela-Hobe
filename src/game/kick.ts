/**
 * Khela Hobe — vote-to-kick (multiplayer only) and turn-timer constants.
 *
 * Pure, testable helpers. The kick itself (removing a player from the
 * game) lives in the engine (`kickPlayer`); this module is the voting
 * math and the cooldown bookkeeping.
 */

/** One kick vote lasts 30 seconds; non-voters count as abstaining. */
export const KICK_VOTE_MS = 30_000;
/** After a failed kick vote against a player, 2 minutes before anyone can
 *  start another kick vote against that same player. */
export const KICK_COOLDOWN_MS = 120_000;
/** A turn lasts 2 minutes. */
export const TURN_MS = 120_000;
/** Show the low-time warning when this much is left on the turn timer. */
export const TURN_WARN_MS = 30_000;

export interface KickVoteState {
  targetId: number;
  initiatorId: number;
  yes: number[];
  no: number[];
  startedAt: number;
  endsAt: number;
}

/** Eligible voters: every player except the target (the target can't vote
 *  on their own kick). */
export function eligibleVoterCount(playerCount: number): number {
  return Math.max(0, playerCount - 1);
}

/**
 * YES votes needed for the kick to pass: at least 60% of the eligible
 * voters, rounded UP. 4 eligible → 3, 9 eligible → 6, 1 eligible → 1.
 */
export function kickThreshold(eligibleVoters: number): number {
  if (eligibleVoters <= 0) return 0;
  return Math.ceil(eligibleVoters * 0.6);
}

/** Has the kick passed yet? (Checked live as votes come in.) */
export function kickVotePassed(vote: KickVoteState, playerCount: number): boolean {
  return vote.yes.length >= kickThreshold(eligibleVoterCount(playerCount));
}

/** Has the 30-second window run out? */
export function kickVoteExpired(vote: KickVoteState, now: number): boolean {
  return now >= vote.endsAt;
}

/**
 * Record one player's yes/no vote. Returns the updated vote, or null when
 * the vote is not allowed: the target voting on their own kick, someone
 * voting twice, or a vote after the window closed.
 */
export function castKickVote(
  vote: KickVoteState,
  voterId: number,
  yes: boolean,
  now: number,
): KickVoteState | null {
  if (now >= vote.endsAt) return null;
  if (voterId === vote.targetId) return null;
  if (vote.yes.includes(voterId) || vote.no.includes(voterId)) return null;
  return {
    ...vote,
    yes: yes ? [...vote.yes, voterId] : vote.yes,
    no: yes ? vote.no : [...vote.no, voterId],
  };
}

/**
 * Can a kick vote be started against this player right now?
 * - only one kick vote at a time (activeVote must be null)
 * - the target must not be inside their 2-minute post-failure cooldown
 * - bots can never be vote-kicked (multiplayer humans only)
 */
export function canStartKickVote(args: {
  targetId: number;
  activeVote: KickVoteState | null;
  /** playerId → timestamp (ms) when the cooldown ends */
  cooldowns: Readonly<Record<number, number>>;
  isBot: (playerId: number) => boolean;
  now: number;
}): boolean {
  if (args.activeVote) return false;
  if (args.isBot(args.targetId)) return false;
  const until = args.cooldowns[args.targetId];
  if (until !== undefined && args.now < until) return false;
  return true;
}

/** Start a kick vote. The initiator's vote counts as an automatic YES. */
export function startKickVote(
  targetId: number,
  initiatorId: number,
  now: number,
): KickVoteState {
  return {
    targetId,
    initiatorId,
    yes: [initiatorId],
    no: [],
    startedAt: now,
    endsAt: now + KICK_VOTE_MS,
  };
}

/** Live tally for the UI: yes, no, abstained-so-far, and votes needed. */
export function kickTally(
  vote: KickVoteState,
  playerCount: number,
): { yes: number; no: number; abstain: number; needed: number } {
  const eligible = eligibleVoterCount(playerCount);
  const cast = vote.yes.length + vote.no.length;
  return {
    yes: vote.yes.length,
    no: vote.no.length,
    abstain: Math.max(0, eligible - cast),
    needed: kickThreshold(eligible),
  };
}
