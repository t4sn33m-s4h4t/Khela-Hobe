import { describe, it, expect } from 'vitest';
import {
  TEAMS,
  getTeam,
  teamOfCard,
  validateTeams,
  nextPicker,
  pickTeam,
  unpickedTeamCards,
} from './teams';
import { ALL_CARD_IDS } from './cards';

describe('team definitions', () => {
  it('covers all 60 cards exactly once, 6 per team, 10 teams', () => {
    expect(validateTeams()).toEqual([]);
    expect(TEAMS.length).toBe(10);
    const all = TEAMS.flatMap((t) => t.cardIds);
    expect(all.length).toBe(60);
    expect(new Set(all).size).toBe(60);
    expect(new Set(all)).toEqual(new Set(ALL_CARD_IDS));
    for (const team of TEAMS) expect(team.cardIds.length).toBe(6);
  });

  it('includes BNP, BAL, NCP and Interim Government as the first four teams', () => {
    expect(TEAMS[0].id).toBe('bnp');
    expect(TEAMS[1].id).toBe('bal');
    expect(TEAMS[2].id).toBe('ncp');
    expect(TEAMS[3].id).toBe('interim');
  });

  it('aligns teams with the roster groups where possible', () => {
    // BAL is exactly the AL group, NCP is 6 of the 9 NCP cards.
    expect(getTeam('bal').cardIds).toEqual(
      expect.arrayContaining(['mujib', 'hasina', 'joy', 'obaidul', 'saima', 'rehana']),
    );
    expect(teamOfCard('mujib')?.id).toBe('bal');
    expect(teamOfCard('yunus')?.id).toBe('interim');
    expect(teamOfCard('shafiqur')?.id).toBe('wildcards');
  });
});

describe('team picking', () => {
  it('enforces seating order', () => {
    const picks: (string | null)[] = [null, null, null];
    // Player 1 cannot pick before player 0.
    expect(pickTeam(picks, 1, 'bnp')).toBeNull();
    const afterFirst = pickTeam(picks, 0, 'bnp');
    expect(afterFirst).toEqual(['bnp', null, null]);
    expect(nextPicker(afterFirst!)).toBe(1);
  });

  it('enforces uniqueness — a picked team is gone', () => {
    const picks = pickTeam([null, null], 0, 'bnp')!;
    expect(pickTeam(picks, 1, 'bnp')).toBeNull();
    expect(pickTeam(picks, 1, 'bal')).toEqual(['bnp', 'bal']);
    expect(nextPicker(['bnp', 'bal'])).toBeNull();
  });

  it('rejects unknown teams', () => {
    expect(pickTeam([null, null], 0, 'nope')).toBeNull();
  });

  it('unpicked teams form the draw pile', () => {
    const cards = unpickedTeamCards(['bnp', null, 'bal']);
    // 8 unpicked teams × 6 cards = 48.
    expect(cards.length).toBe(48);
    expect(cards).not.toContain('mujib');
    expect(cards).toContain('yunus');
    const allPicked = unpickedTeamCards(TEAMS.map((t) => t.id));
    expect(allPicked).toEqual([]);
  });
});
