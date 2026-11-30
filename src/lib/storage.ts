/** Versioned localStorage persistence. Corrupt data never crashes the game. */

export interface Settings {
  sound: boolean;
  theme: 'dark' | 'light';
  playerCount: number;
  difficulty: 'easy' | 'normal' | 'hard';
}

export interface Stats {
  gamesPlayed: number;
  wins: number;
  roundsWon: number;
  favouriteCardId: string | null;
  lastPlayed: string | null;
}

const SETTINGS_KEY = 'khela-hobe:settings:v1';
const STATS_KEY = 'khela-hobe:stats:v1';

const DEFAULT_SETTINGS: Settings = {
  sound: true,
  theme: 'dark',
  playerCount: 5,
  difficulty: 'normal',
};

const DEFAULT_STATS: Stats = {
  gamesPlayed: 0,
  wins: 0,
  roundsWon: 0,
  favouriteCardId: null,
  lastPlayed: null,
};

function read<T>(key: string, fallback: T): T {
  try {
    if (typeof window === 'undefined') return fallback;
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    return { ...fallback, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown): void {
  try {
    if (typeof window === 'undefined') return;
    window.localStorage.setItem(key, JSON.stringify(value));
  } catch {
    // Storage full or unavailable — the game still works.
  }
}

export function loadSettings(): Settings {
  return read(SETTINGS_KEY, DEFAULT_SETTINGS);
}

export function saveSettings(s: Settings): void {
  write(SETTINGS_KEY, s);
}

export function loadStats(): Stats {
  return read(STATS_KEY, DEFAULT_STATS);
}

export function saveStats(s: Stats): void {
  write(STATS_KEY, s);
}
