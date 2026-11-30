import { describe, it, expect } from 'vitest';
import {
  KICK_VOTE_MS,
  KICK_COOLDOWN_MS,
  eligibleVoterCount,
  kickThreshold,
  kickVotePassed,
  kickVoteExpired,
  castKickVote,
  canStartKickVote,
  startKickVote,
  kickTally,
  type KickVoteState,
} from './kick';

function vote(targetId = 2, initiatorId = 0, now = 1000): KickVoteState {
  return startKickVote(targetId, initiatorId, now);
}

describe('the 60% threshold math', () => {
  it.each([
    [1, 1],
    [2, 2],
    [3, 2],
    [4, 3],
    [5, 3],
    [6, 4],
    [7, 5],
    [8, 5],
    [9, 6],
  ])('%i eligible voters need %i yes votes', (eligible, needed) => {
    expect(kickThreshold(eligible)).toBe(needed);
  });

  it('rounds up, never down', () => {
    // 60% of 7 is 4.2 → 5, not 4.
    expect(kickThreshold(7)).toBe(5);
    expect(kickThreshold(0)).toBe(0);
  });

  it('eligible voters are everyone except the target', () => {
    expect(eligibleVoterCount(5)).toBe(4);
    expect(eligibleVoterCount(2)).toBe(1);
  });
});

describe('kick-vote tallying', () => {
  it('the initiator counts as an automatic YES', () => {
    const v = vote();
    expect(v.yes).toEqual([0]);
    expect(kickTally(v, 5)).toEqual({ yes: 1, no: 0, abstain: 3, needed: 3 });
  });

  it('passes exactly at the threshold', () => {
    // 5 players → 4 eligible → need 3 yes.
    let v = vote();
    v = castKickVote(v, 1, true, 2000)!;
    expect(kickVotePassed(v, 5)).toBe(false);
    v = castKickVote(v, 3, true, 2000)!;
    expect(kickVotePassed(v, 5)).toBe(true);
  });

  it('no votes do not pass, and the target cannot vote', () => {
    let v = vote();
    v = castKickVote(v, 1, false, 2000)!;
    v = castKickVote(v, 3, false, 2000)!;
    expect(kickVotePassed(v, 5)).toBe(false);
    expect(castKickVote(v, 2, true, 2000)).toBeNull(); // target
    expect(castKickVote(v, 1, true, 2000)).toBeNull(); // already voted
  });

  it('expires after 30 seconds; late votes are refused', () => {
    const v = vote(2, 0, 1000);
    expect(v.endsAt - v.startedAt).toBe(KICK_VOTE_MS);
    expect(kickVoteExpired(v, 1000 + KICK_VOTE_MS - 1)).toBe(false);
    expect(kickVoteExpired(v, 1000 + KICK_VOTE_MS)).toBe(true);
    expect(castKickVote(v, 1, true, 1000 + KICK_VOTE_MS)).toBeNull();
  });

  it('non-voters count as abstaining, not yes', () => {
    const v = vote();
    // Only the initiator voted yes; 3 others abstained.
    expect(kickVotePassed(v, 5)).toBe(false);
    expect(kickTally(v, 5).abstain).toBe(3);
  });
});

describe('kick-vote cooldown and guards', () => {
  it('only one kick vote runs at a time', () => {
    const active = vote();
    expect(
      canStartKickVote({
        targetId: 3,
        activeVote: active,
        cooldowns: {},
        isBot: () => false,
        now: 2000,
      }),
    ).toBe(false);
  });

  it('a failed kick vote blocks a retry against the same player for 2 minutes', () => {
    const now = 5000;
    const cooldowns = { 2: now + KICK_COOLDOWN_MS };
    const args = {
      targetId: 2,
      activeVote: null,
      cooldowns,
      isBot: () => false,
      now,
    };
    expect(canStartKickVote(args)).toBe(false);
    expect(canStartKickVote({ ...args, now: now + KICK_COOLDOWN_MS })).toBe(true);
    // A different player is not on cooldown.
    expect(canStartKickVote({ ...args, targetId: 3 })).toBe(true);
  });

  it('bots can never be vote-kicked', () => {
    expect(
      canStartKickVote({
        targetId: 4,
        activeVote: null,
        cooldowns: {},
        isBot: (id) => id === 4,
        now: 1000,
      }),
    ).toBe(false);
  });
});
