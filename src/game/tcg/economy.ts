/**
 * Khela Hobe TCG — economy.
 *
 * Coins come from battles, missions, daily login and weekly challenges.
 * Repeatable sources have daily caps (config ECONOMY) so farming is
 * bounded. Every coin movement is recorded as a Transaction so the
 * profile page can show a full reward history.
 */

import { ECONOMY, MISSIONS, RANKED_K, type MissionDef } from './config';
import { todayKey, uid, type MissionState, type TcgState, type Transaction } from './types';

export function addTransaction(state: TcgState, kind: Transaction['kind'], amount: number, note: string): TcgState {
  const tx: Transaction = { txId: uid('tx'), kind, amount, note, at: new Date().toISOString() };
  return {
    ...state,
    user: { ...state.user, coins: Math.max(0, state.user.coins + amount) },
    transactions: [tx, ...state.transactions].slice(0, 200),
  };
}

/** Coins earned today from repeatable (capped) sources. */
export function coinsEarnedToday(state: TcgState): number {
  return state.user.dailyCoinLedger[todayKey()] ?? 0;
}

/**
 * Grant battle coins, respecting the daily battle cap. Returns the new
 * state plus the amount actually granted.
 */
export function grantBattleCoins(
  state: TcgState,
  won: boolean,
  economy: typeof ECONOMY = ECONOMY,
): { state: TcgState; granted: number } {
  const base = won ? economy.battleWinCoins : economy.battleLossCoins;
  const today = todayKey();
  const earned = state.user.dailyCoinLedger[today] ?? 0;
  const room = Math.max(0, economy.dailyBattleCoinCap - earned);
  const granted = Math.min(base, room);
  const next: TcgState = {
    ...state,
    user: {
      ...state.user,
      dailyCoinLedger: { ...state.user.dailyCoinLedger, [today]: earned + granted },
    },
  };
  return {
    state: granted > 0 ? addTransaction(next, 'battle', granted, won ? 'Battle win' : 'Battle played') : next,
    granted,
  };
}

/** Daily login reward — once per day, streak tracked. */
export function claimDailyLogin(
  state: TcgState,
  economy: typeof ECONOMY = ECONOMY,
): { state: TcgState; granted: number; alreadyClaimed: boolean } {
  const today = todayKey();
  if (state.user.lastLoginDate === today) {
    return { state, granted: 0, alreadyClaimed: true };
  }
  const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
  const streak = state.user.lastLoginDate === yesterday ? state.user.loginStreak + 1 : 1;
  const bonus = economy.dailyLoginCoins + Math.min(50, (streak - 1) * 10);
  const next: TcgState = {
    ...state,
    user: { ...state.user, lastLoginDate: today, loginStreak: streak },
  };
  return { state: addTransaction(next, 'login', bonus, `Daily login (streak ${streak})`), granted: bonus, alreadyClaimed: false };
}

/** Fresh missions for today / this week. */
export function todaysMissions(state: TcgState): MissionState[] {
  const today = todayKey();
  const existing = state.missions.filter((m) => m.date === today);
  if (existing.length === MISSIONS.length) return existing;
  const fresh: MissionState[] = MISSIONS.map((m) => ({
    missionId: m.id,
    progress: 0,
    target: m.target,
    claimed: false,
    period: m.period,
    date: today,
  }));
  return fresh;
}

export function missionDef(id: string): MissionDef | undefined {
  return MISSIONS.find((m) => m.id === id);
}

/** Bump mission progress after an event (battle win, pack opened, ...). */
export function bumpMission(state: TcgState, missionId: string, amount = 1): TcgState {
  const missions = todaysMissions(state).map((m) =>
    m.missionId === missionId ? { ...m, progress: Math.min(m.target, m.progress + amount) } : m,
  );
  return { ...state, missions };
}

/** Claim a completed mission's reward (daily mission cap applies). */
export function claimMission(state: TcgState, missionId: string): { state: TcgState; granted: number; error?: string } {
  const def = missionDef(missionId);
  const m = todaysMissions(state).find((x) => x.missionId === missionId);
  if (!def || !m) return { state, granted: 0, error: 'Unknown mission.' };
  if (m.claimed) return { state, granted: 0, error: 'Already claimed.' };
  if (m.progress < m.target) return { state, granted: 0, error: 'Mission not complete yet.' };
  const today = todayKey();
  const earned = state.user.dailyCoinLedger[today] ?? 0;
  const room = Math.max(0, ECONOMY.dailyMissionCoinCap - earned);
  const granted = Math.min(def.reward, room);
  const next: TcgState = {
    ...state,
    user: { ...state.user, dailyCoinLedger: { ...state.user.dailyCoinLedger, [today]: earned + granted } },
    missions: todaysMissions(state).map((x) => (x.missionId === missionId ? { ...x, claimed: true } : x)),
  };
  return { state: addTransaction(next, 'mission', granted, `Mission: ${def.label}`), granted };
}

/** Ranked rating update (local ladder vs bots in v1). */
export function ratingAfter(won: boolean, rating: number): number {
  // Simple Elo-style step vs a fixed 1000-rated bot pool.
  const expected = 1 / (1 + Math.pow(10, (1000 - rating) / 400));
  const actual = won ? 1 : 0;
  return Math.max(0, Math.round(rating + RANKED_K * (actual - expected)));
}
