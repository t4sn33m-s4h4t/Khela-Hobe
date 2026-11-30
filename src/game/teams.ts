/**
 * Khela Hobe — Team mode.
 *
 * 10 teams of exactly 6 cards, covering all 60 cards exactly once.
 * The first four teams are the parties the user asked for first: BNP, BAL
 * (Awami League), NCP and Interim Government. Where the roster's groups
 * don't split evenly into sixes, the leftovers form thematic mixed teams
 * (BNP Stalwarts, Parliament Veterans, The Reformers, July Voices,
 * Media Power, The Wildcards) — a team is never named after a party it
 * mostly isn't.
 *
 * A player's 6-card hand in team mode is exactly their team's 6 cards
 * (shuffled); the unpicked teams' cards form the draw pile for the
 * 2-player crowd draw and final-duel draws.
 */

import { ALL_CARD_IDS } from './cards';

export interface TeamDef {
  id: string;
  /** full display name, e.g. "Interim Government" */
  name: string;
  /** short chip label, e.g. "Interim" */
  short: string;
  color: string;
  cardIds: string[];
  blurb: string;
}

export const TEAMS: TeamDef[] = [
  {
    id: 'bnp',
    name: 'BNP',
    short: 'BNP',
    color: '#E5484D',
    cardIds: ['zia', 'khaleda', 'tarique', 'fakhrul', 'salahuddin', 'khasru'],
    blurb: 'The party of Zia and Khaleda — back in power after 2026.',
  },
  {
    id: 'bal',
    name: 'Awami League',
    short: 'BAL',
    color: '#2E9E5B',
    cardIds: ['mujib', 'hasina', 'joy', 'obaidul', 'saima', 'rehana'],
    blurb: 'The party of Mujib and Hasina — the old guard, still famous.',
  },
  {
    id: 'ncp',
    name: 'NCP',
    short: 'NCP',
    color: '#7C5CFF',
    cardIds: ['nahid', 'akhtar', 'patwari', 'hasnat', 'sarjis', 'tasnim'],
    blurb: 'The July generation — the newest force in the parliament.',
  },
  {
    id: 'interim',
    name: 'Interim Government',
    short: 'Interim',
    color: '#38BDF8',
    cardIds: ['yunus', 'mahfuj', 'asifm', 'asifn', 'adilur', 'salehuddin'],
    blurb: 'The reformers who ran the country between regimes.',
  },
  {
    id: 'bnp-stalwarts',
    name: 'BNP Stalwarts',
    short: 'BNP Stalwarts',
    color: '#F2555A',
    cardIds: ['rizvi', 'abbas', 'mosharraf', 'gayeshwar', 'tuku', 'zubaida'],
    blurb: 'The old soldiers of the BNP — press briefings and street power.',
  },
  {
    id: 'parliament-veterans',
    name: 'Parliament Veterans',
    short: 'Veterans',
    color: '#FACC15',
    cardIds: ['ershad', 'gmquader', 'chunnu', 'anisul', 'manna', 'andaleeve'],
    blurb: 'Decades in the house — Ershad’s party and the old left.',
  },
  {
    id: 'reformers',
    name: 'The Reformers',
    short: 'Reformers',
    color: '#FFB020',
    cardIds: ['rizwana', 'farooki', 'aliriaz', 'saki', 'reza', 'bobby'],
    blurb: 'Lawyers, economists and filmmakers who wrote the new rules.',
  },
  {
    id: 'july-voices',
    name: 'July Voices',
    short: 'July Voices',
    color: '#FF7A59',
    cardIds: ['samantha', 'umama', 'adeeb', 'nur', 'rashed', 'ishraque'],
    blurb: 'The student leaders and street organisers of the uprising.',
  },
  {
    id: 'media-power',
    name: 'Media Power',
    short: 'Media',
    color: '#E879F9',
    cardIds: ['pinaki', 'elias', 'kanak', 'zulkarnain', 'tasneem', 'mahmudur'],
    blurb: 'The YouTubers and editors who move opinion from exile and home.',
  },
  {
    id: 'wildcards',
    name: 'The Wildcards',
    short: 'Wildcards',
    color: '#F97316',
    cardIds: ['shafiqur', 'porwar', 'azharul', 'azad', 'farhad', 'tabith'],
    blurb: 'Jamaat’s top table plus a philosopher and a football boss.',
  },
];

export const TEAM_MAP: Map<string, TeamDef> = new Map(TEAMS.map((t) => [t.id, t]));

export function getTeam(id: string): TeamDef {
  const t = TEAM_MAP.get(id);
  if (!t) throw new Error(`Unknown team id: ${id}`);
  return t;
}

export function teamOfCard(cardId: string): TeamDef | null {
  return TEAMS.find((t) => t.cardIds.includes(cardId)) ?? null;
}

/** The team a player picked, or null in classic mode / before picking. */
export function teamForPlayer(
  teamByPlayer: readonly (string | null)[],
  playerId: number,
): TeamDef | null {
  const id = teamByPlayer[playerId];
  return id ? getTeam(id) : null;
}

/**
 * Validate the team table itself. Returns a list of problems (empty = valid).
 * Used by tests and at startup: every card exactly once, 6 per team.
 */
export function validateTeams(): string[] {
  const problems: string[] = [];
  if (TEAMS.length !== 10) problems.push(`expected 10 teams, got ${TEAMS.length}`);
  const seen = new Map<string, string>();
  for (const team of TEAMS) {
    if (team.cardIds.length !== 6) {
      problems.push(`team ${team.id} has ${team.cardIds.length} cards, expected 6`);
    }
    for (const cardId of team.cardIds) {
      if (!ALL_CARD_IDS.includes(cardId)) {
        problems.push(`team ${team.id} has unknown card ${cardId}`);
      }
      const prev = seen.get(cardId);
      if (prev) problems.push(`card ${cardId} is in both ${prev} and ${team.id}`);
      seen.set(cardId, team.id);
    }
  }
  for (const cardId of ALL_CARD_IDS) {
    if (!seen.has(cardId)) problems.push(`card ${cardId} is in no team`);
  }
  return problems;
}

/** Index of the next player who still has to pick a team, or null if done. */
export function nextPicker(picks: readonly (string | null)[]): number | null {
  const i = picks.indexOf(null);
  return i === -1 ? null : i;
}

/**
 * Record a team pick. Returns the new picks array, or null if the pick is
 * not allowed: wrong turn, team already taken, team already picked by this
 * player, or unknown team id. Picking is strictly in seating order.
 */
export function pickTeam(
  picks: readonly (string | null)[],
  playerIndex: number,
  teamId: string,
): (string | null)[] | null {
  if (!TEAM_MAP.has(teamId)) return null;
  if (nextPicker(picks) !== playerIndex) return null;
  if (picks.includes(teamId)) return null;
  const next = [...picks];
  next[playerIndex] = teamId;
  return next;
}

/** Card ids of every team nobody picked — the draw pile in team mode. */
export function unpickedTeamCards(picks: readonly (string | null)[]): string[] {
  const picked = new Set(picks.filter((p): p is string => p !== null));
  return TEAMS.filter((t) => !picked.has(t.id)).flatMap((t) => t.cardIds);
}
