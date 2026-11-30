/** Versioned localStorage persistence. Corrupt data never crashes the game. */

export interface Settings {
  sound: boolean;
  theme: 'dark' | 'light';
  playerCount: number;
  difficulty: 'easy' | 'normal' | 'hard';
  /** display name used in multiplayer (and as the chat name) */
  displayName: string;
  /** team mode toggle on the setup screen */
  teamMode: boolean;
}

export interface Stats {
  gamesPlayed: number;
  wins: number;
  roundsWon: number;
  favouriteCardId: string | null;
  lastPlayed: string | null;
}

/** Chat panel size (desktop width / mobile sheet height + preset). */
export interface ChatSize {
  width: number;
  height: number;
  preset: 'S' | 'M' | 'L';
}

const SETTINGS_KEY = 'khela-hobe:settings:v1';
const STATS_KEY = 'khela-hobe:stats:v1';
const CHAT_SIZE_KEY = 'khela-hobe:chat-size:v1';

const DEFAULT_SETTINGS: Settings = {
  sound: true,
  theme: 'dark',
  playerCount: 5,
  difficulty: 'normal',
  displayName: 'You',
  teamMode: false,
};

export const DEFAULT_CHAT_SIZE: ChatSize = { width: 340, height: 360, preset: 'M' };
export const CHAT_PRESETS: Record<'S' | 'M' | 'L', ChatSize> = {
  S: { width: 280, height: 240, preset: 'S' },
  M: { width: 340, height: 360, preset: 'M' },
  L: { width: 440, height: 520, preset: 'L' },
};
/** Desktop rail width limits (px). */
export const CHAT_WIDTH_MIN = 280;
export const CHAT_WIDTH_MAX = 480;
/** Mobile sheet height limits (px). */
export const CHAT_HEIGHT_MIN = 240;
export const CHAT_HEIGHT_MAX = 520;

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

export function loadChatSize(): ChatSize {
  try {
    if (typeof window === 'undefined') return DEFAULT_CHAT_SIZE;
    const raw = window.localStorage.getItem(CHAT_SIZE_KEY);
    if (!raw) return DEFAULT_CHAT_SIZE;
    const parsed = JSON.parse(raw) as Partial<ChatSize>;
    return {
      width: Math.min(CHAT_WIDTH_MAX, Math.max(CHAT_WIDTH_MIN, parsed.width ?? DEFAULT_CHAT_SIZE.width)),
      height: Math.min(CHAT_HEIGHT_MAX, Math.max(CHAT_HEIGHT_MIN, parsed.height ?? DEFAULT_CHAT_SIZE.height)),
      preset: parsed.preset ?? DEFAULT_CHAT_SIZE.preset,
    };
  } catch {
    return DEFAULT_CHAT_SIZE;
  }
}

export function saveChatSize(s: ChatSize): void {
  write(CHAT_SIZE_KEY, s);
}
