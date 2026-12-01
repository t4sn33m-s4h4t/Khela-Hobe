/**
 * Khela Hobe TCG — Online session store.
 *
 * The online account (server-side inventory, rating, battles) is kept
 * separate from the local bot-play save: bot play keeps using the
 * localStorage TCG save, online play only ever reads server data.
 * The session token lives in localStorage so a reload stays logged in;
 * a 401 from any call means the session expired and the store clears it.
 */
'use client';

import { create } from 'zustand';
import {
  ONLINE_SESSION_KEY,
  ONLINE_USER_KEY,
  getMe,
  login as apiLogin,
  logout as apiLogout,
  onlineErrorMessage,
  register as apiRegister,
  setSessionToken,
  type AuthResult,
  type OnlineUser,
} from './onlineApi';

function readStored(): { token: string | null; user: OnlineUser | null } {
  if (typeof window === 'undefined') return { token: null, user: null };
  try {
    const token = window.localStorage.getItem(ONLINE_SESSION_KEY);
    const rawUser = window.localStorage.getItem(ONLINE_USER_KEY);
    return { token, user: rawUser ? (JSON.parse(rawUser) as OnlineUser) : null };
  } catch {
    return { token: null, user: null };
  }
}

function persist(token: string | null, user: OnlineUser | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (token) window.localStorage.setItem(ONLINE_SESSION_KEY, token);
    else window.localStorage.removeItem(ONLINE_SESSION_KEY);
    if (user) window.localStorage.setItem(ONLINE_USER_KEY, JSON.stringify(user));
    else window.localStorage.removeItem(ONLINE_USER_KEY);
  } catch {
    /* storage unavailable — session still works in memory */
  }
}

interface OnlineSessionState {
  token: string | null;
  user: OnlineUser | null;
  hydrated: boolean;
  /** Read the stored token and validate it against /me. */
  hydrate: () => Promise<void>;
  login: (username: string, password: string) => Promise<void>;
  register: (username: string, password: string) => Promise<AuthResult>;
  logout: () => Promise<void>;
  refreshMe: () => Promise<void>;
  clearSession: () => void;
}

function applyAuth(result: AuthResult): void {
  setSessionToken(result.token);
  persist(result.token, result.user);
  useOnlineSession.setState({ token: result.token, user: result.user });
}

export const useOnlineSession = create<OnlineSessionState>()((set, get) => ({
  token: null,
  user: null,
  hydrated: false,

  hydrate: async () => {
    if (get().hydrated) return;
    const stored = readStored();
    if (!stored.token) {
      set({ hydrated: true });
      return;
    }
    setSessionToken(stored.token);
    set({ token: stored.token, user: stored.user });
    try {
      const me = await getMe();
      persist(stored.token, me.user);
      set({ user: me.user, hydrated: true });
    } catch {
      // Token invalid/expired — drop it quietly; the user logs in again.
      setSessionToken(null);
      persist(null, null);
      set({ token: null, user: null, hydrated: true });
    }
  },

  login: async (username, password) => {
    const result = await apiLogin(username, password);
    applyAuth(result);
  },

  register: async (username, password) => {
    const result = await apiRegister(username, password);
    applyAuth(result);
    return result;
  },

  logout: async () => {
    try {
      await apiLogout();
    } catch {
      /* session already dead server-side — still clear locally */
    }
    get().clearSession();
  },

  refreshMe: async () => {
    const me = await getMe();
    persist(get().token, me.user);
    set({ user: me.user });
  },

  clearSession: () => {
    setSessionToken(null);
    persist(null, null);
    set({ token: null, user: null });
  },
}));

/** Re-throw helper for form handlers: returns a display message. */
export function sessionErrorMessage(e: unknown): string {
  return onlineErrorMessage(e);
}
