/**
 * Khela Hobe TCG — Online API client.
 *
 * Typed client for every endpoint in docs/tcg-api.md. ALL network access
 * for online play goes through this module — no fetch calls scattered in
 * components.
 *
 * - Base URL: `NEXT_PUBLIC_TCG_API_URL`, defaulting to the live Worker.
 * - Auth: session token held in memory here (`setSessionToken`) and
 *   persisted to localStorage by the session store (`onlineSession.ts`).
 *   The token is sent as `Authorization: Bearer <token>`.
 * - Admin: token held in memory here (`setAdminToken`), persisted to
 *   localStorage by the dev page, sent as `x-admin-token`. Admin routes
 *   ALSO require a logged-in session (the Worker returns 401 without one,
 *   and 503 `admin_not_configured` when the session is valid but the
 *   ADMIN_TOKEN secret is not set in the Cloudflare dashboard).
 * - The frontend NEVER computes or sends damage/HP numbers — actions only
 *   carry `{ type, abilityId?, toIndex? }`. Anything else is rejected
 *   server-side with `tampered_action`.
 * - Server rows arrive in snake_case (D1) or camelCase (MemoryStore in
 *   tests); normalisers below accept both.
 *
 * This module touches no browser storage, so it is unit-testable in Node.
 */

export const ONLINE_API_URL =
  process.env.NEXT_PUBLIC_TCG_API_URL ??
  'https://khela-hobe-tcg-api.mdtasneem6397.workers.dev';

export const ONLINE_SESSION_KEY = 'khela-hobe:tcg:online:token';
export const ONLINE_USER_KEY = 'khela-hobe:tcg:online:user';
export const ONLINE_ADMIN_TOKEN_KEY = 'khela-hobe:tcg:admin-token';
export const ONLINE_UNPUBLISHED_KEY = 'khela-hobe:tcg:admin:unpublished';

/* ------------------------------------------------------------------ */
/* Errors                                                              */
/* ------------------------------------------------------------------ */

export class OnlineApiError extends Error {
  code: string;
  status: number;
  constructor(code: string, message: string, status: number) {
    super(message);
    this.name = 'OnlineApiError';
    this.code = code;
    this.status = status;
  }
  /** 401 — the session expired or was invalidated (login elsewhere). */
  get isSessionExpired(): boolean {
    return this.status === 401;
  }
  /** 503 — ADMIN_TOKEN is not set in the Cloudflare dashboard yet. */
  get isAdminNotConfigured(): boolean {
    return this.status === 503 && this.code === 'admin_not_configured';
  }
}

export function isOnlineApiError(e: unknown): e is OnlineApiError {
  return e instanceof OnlineApiError;
}

/** Friendly one-liner for UI error boxes. */
export function onlineErrorMessage(e: unknown): string {
  if (e instanceof OnlineApiError) {
    if (e.isAdminNotConfigured) {
      return 'Admin is not configured yet — set the ADMIN_TOKEN secret in the Cloudflare dashboard (Worker → Settings → Variables → Secrets).';
    }
    if (e.isSessionExpired) return 'Your online session expired. Please log in again.';
    if (e.code === 'network_error') return 'Could not reach the game server. Check your connection and try again.';
    return e.message || `Server error (${e.code}).`;
  }
  return e instanceof Error ? e.message : 'Something went wrong.';
}

/* ------------------------------------------------------------------ */
/* Tokens (in-memory; persistence lives in the UI layer)               */
/* ------------------------------------------------------------------ */

let sessionToken: string | null = null;
let adminToken: string | null = null;

export function setSessionToken(token: string | null): void {
  sessionToken = token;
}
export function getSessionToken(): string | null {
  return sessionToken;
}
export function setAdminToken(token: string | null): void {
  adminToken = token;
}
export function getAdminToken(): string | null {
  return adminToken;
}

/* ------------------------------------------------------------------ */
/* Low-level request                                                   */
/* ------------------------------------------------------------------ */

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PATCH';
  body?: unknown;
  /** Override the stored session token (tests / explicit calls). */
  token?: string | null;
  /** Send the stored admin token as `x-admin-token`. */
  admin?: boolean;
}

async function request<T>(path: string, opts: RequestOptions = {}): Promise<T> {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  const token = opts.token !== undefined ? opts.token : sessionToken;
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.admin && adminToken) headers['x-admin-token'] = adminToken;
  let res: Response;
  try {
    res = await fetch(`${ONLINE_API_URL}${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    });
  } catch (e) {
    throw new OnlineApiError('network_error', `Could not reach the game server (${e instanceof Error ? e.message : 'network failure'}).`, 0);
  }
  let data: unknown = null;
  try {
    data = await res.json();
  } catch {
    data = null;
  }
  if (!res.ok) {
    const err = (data as { error?: { code?: string; message?: string } } | null)?.error;
    throw new OnlineApiError(
      err?.code ?? `http_${res.status}`,
      err?.message ?? `Request failed with status ${res.status}.`,
      res.status,
    );
  }
  return data as T;
}

/* ------------------------------------------------------------------ */
/* Types (camelCase in the UI; server may send snake_case)             */
/* ------------------------------------------------------------------ */

export type OnlineRarity = 'Common' | 'Rare' | 'Epic' | 'Legendary' | 'Mythic';

export interface OnlineUser {
  id: string;
  username: string;
  coins: number;
  loginStreak: number;
  createdAt: string;
}

export interface StarterGrant {
  cards: OnlineCardInstance[];
  deckId: string;
}

export interface AuthResult {
  user: OnlineUser;
  token: string;
  starter?: StarterGrant;
}

export interface MeResult {
  user: OnlineUser;
  collectionSize: number;
  rating: number;
  wins: number;
  losses: number;
}

export interface OnlinePackDef {
  id: string;
  name: string;
  price: number;
  cardsPerPack: number;
  rates: Record<string, number>;
  guarantee: string | null;
}

export interface OnlineAbility {
  id: string;
  kind: string;
  name: string;
  description: string;
  abilityKind: string;
  cost: number;
  power: number;
}

export interface OnlineCharacter {
  id: string;
  name: string;
  photoUrl: string | null;
  role: string;
  rarity: OnlineRarity;
  hp: number;
  attack: number;
  defence: number;
  speed: number;
  energy: number;
  fame: number;
  group: string;
  bio: string;
  abilities: OnlineAbility[];
}

export interface OnlineCardInstance {
  instanceId: string;
  characterId: string;
  name: string;
  rarity: OnlineRarity;
  edition: string;
  acquiredAt: string;
  acquiredVia: string;
  characterName: string;
  role?: string;
  photoUrl?: string | null;
  hp?: number;
  attack?: number;
  defence?: number;
  speed?: number;
  energy?: number;
}

export interface OnlineDeck {
  deckId: string;
  name: string;
  cards: string[];
  isStarter: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface OnlineTransaction {
  txId: string;
  kind: string;
  amount: number;
  note: string;
  relatedInstanceId: string | null;
  at: string;
}

export interface OnlineMission {
  missionId: string;
  label: string;
  progress: number;
  target: number;
  claimed: boolean;
  period: string;
  date: string;
  reward: number;
}

export interface RankingRow {
  rank: number;
  username: string;
  userId: string;
  rating: number;
  wins: number;
  losses: number;
}

export interface PublicProfile {
  username: string;
  collectionSize: number;
  rating: number;
  wins: number;
  losses: number;
  winRate: number | null;
  battles: { battleId: string; mode: string; opponent: string | null; result: string; playedAt: string }[];
}

export type BattleActionType = 'attack' | 'ability' | 'switch' | 'use-equipment' | 'forfeit';

export interface BattleAction {
  type: BattleActionType;
  abilityId?: string;
  toIndex?: number;
}

export interface OnlineFighter {
  cardId: string;
  instanceId: string;
  name: string;
  hp: number;
  maxHp: number;
  attack: number;
  defence: number;
  speed: number;
  energy: number;
  attackBoost: number;
  shield: number;
  counter: number;
  debuff: number;
  silencedTurns: number;
  transformed: boolean;
  ultimateUsed: boolean;
  kos: number;
  abilities: { actives: OnlineAbility[]; passive: OnlineAbility | null; ultimate: OnlineAbility | null };
}

export interface OnlineSide {
  userId: string;
  username: string;
  fighters: OnlineFighter[];
  activeIndex: number;
  equipment: { kind: string; label: string; power: number } | null;
  equipmentUsed: boolean;
}

export interface OnlineBattleState {
  battleId: string;
  mode: string;
  ranked: boolean;
  sides: OnlineSide[];
  turnUserId: string;
  turn: number;
  log: string[];
  winnerUserId: string | null;
  over: boolean;
  snatched: Record<string, string>;
}

export interface OnlineBattle {
  battleId: string;
  mode: string;
  players: { userId: string; username: string }[];
  status: string;
  winnerUserId: string | null;
  state: OnlineBattleState;
  createdAt: string;
  finishedAt: string | null;
}

export type MatchmakingStatus =
  | { status: 'idle' }
  | { status: 'waiting'; joinedAt?: string }
  | { status: 'matched'; battleId: string; joinedAt?: string };

export interface AdminCharacterResult {
  character: OnlineCharacter & { published?: boolean; enabled?: number };
  abilities: OnlineAbility[];
  balance: {
    rosterSize: number;
    meanHp: number;
    meanAttack: number;
    hpVsMeanPct: number;
    attackVsMeanPct: number;
    withinTenPctBand: boolean;
    rarity: string;
    note: string;
  };
  published: boolean;
  note: string;
}

export interface AdminUserRow {
  id: string;
  username: string;
  coins: number;
  login_streak: number;
  created_at: string;
  last_login: string | null;
}

export interface AdminEventResult {
  event: { id: string; name: string; packType: string; startsAt: string; endsAt: string };
}

/* ------------------------------------------------------------------ */
/* Normalisers (accept snake_case or camelCase)                        */
/* ------------------------------------------------------------------ */

function pick<T>(row: Record<string, unknown>, snake: string, camel: string): T | undefined {
  const v = row[snake] ?? row[camel];
  return v as T | undefined;
}

export function normalizeAbility(raw: Record<string, unknown>): OnlineAbility {
  return {
    id: String(raw.id ?? ''),
    kind: String(raw.kind ?? ''),
    name: String(raw.name ?? ''),
    description: String(raw.description ?? ''),
    abilityKind: String(pick(raw, 'ability_kind', 'abilityKind') ?? raw.kind ?? ''),
    cost: Number(raw.cost ?? 0),
    power: Number(raw.power ?? 0),
  };
}

export function normalizeCharacter(raw: Record<string, unknown>): OnlineCharacter {
  return {
    id: String(raw.id ?? ''),
    name: String(raw.name ?? ''),
    photoUrl: (pick<string>(raw, 'photo_url', 'photoUrl') ?? null) as string | null,
    role: String(raw.role ?? ''),
    rarity: (raw.rarity as OnlineRarity) ?? 'Common',
    hp: Number(raw.hp ?? 0),
    attack: Number(raw.attack ?? 0),
    defence: Number(raw.defence ?? 0),
    speed: Number(raw.speed ?? 0),
    energy: Number(raw.energy ?? 0),
    fame: Number(raw.fame ?? 0),
    group: String(raw.group ?? ''),
    bio: String(raw.bio ?? ''),
    abilities: Array.isArray(raw.abilities) ? raw.abilities.map((a) => normalizeAbility(a as Record<string, unknown>)) : [],
  };
}

export function normalizeCollectionItem(raw: Record<string, unknown>): OnlineCardInstance {
  return {
    instanceId: String(pick(raw, 'instance_id', 'instanceId') ?? ''),
    characterId: String(pick(raw, 'character_id', 'characterId') ?? ''),
    name: String(pick(raw, 'character_name', 'characterName') ?? raw.name ?? ''),
    rarity: (raw.rarity as OnlineRarity) ?? 'Common',
    edition: String(raw.edition ?? 'Standard'),
    acquiredAt: String(pick(raw, 'acquired_at', 'acquiredAt') ?? ''),
    acquiredVia: String(pick(raw, 'acquired_via', 'acquiredVia') ?? ''),
    characterName: String(pick(raw, 'character_name', 'characterName') ?? raw.name ?? ''),
    role: raw.role ? String(raw.role) : undefined,
    photoUrl: (pick<string>(raw, 'photo_url', 'photoUrl') ?? null) as string | null,
    hp: raw.hp !== undefined ? Number(raw.hp) : undefined,
    attack: raw.attack !== undefined ? Number(raw.attack) : undefined,
    defence: raw.defence !== undefined ? Number(raw.defence) : undefined,
    speed: raw.speed !== undefined ? Number(raw.speed) : undefined,
    energy: raw.energy !== undefined ? Number(raw.energy) : undefined,
  };
}

export function normalizeDeck(raw: Record<string, unknown>): OnlineDeck {
  return {
    deckId: String(pick(raw, 'deck_id', 'deckId') ?? ''),
    name: String(raw.name ?? ''),
    cards: Array.isArray(raw.cards) ? (raw.cards as string[]) : [],
    isStarter: Boolean(pick(raw, 'is_starter', 'isStarter')),
    createdAt: String(pick(raw, 'created_at', 'createdAt') ?? ''),
    updatedAt: String(pick(raw, 'updated_at', 'updatedAt') ?? ''),
  };
}

export function normalizeTransaction(raw: Record<string, unknown>): OnlineTransaction {
  return {
    txId: String(pick(raw, 'tx_id', 'txId') ?? ''),
    kind: String(raw.kind ?? ''),
    amount: Number(raw.amount ?? 0),
    note: String(raw.note ?? ''),
    relatedInstanceId: (pick<string>(raw, 'related_instance_id', 'relatedInstanceId') ?? null) as string | null,
    at: String(raw.at ?? ''),
  };
}

function normalizeUser(raw: Record<string, unknown>): OnlineUser {
  return {
    id: String(raw.id ?? ''),
    username: String(raw.username ?? ''),
    coins: Number(raw.coins ?? 0),
    loginStreak: Number(pick(raw, 'login_streak', 'loginStreak') ?? 0),
    createdAt: String(pick(raw, 'created_at', 'createdAt') ?? ''),
  };
}

/* ------------------------------------------------------------------ */
/* Public endpoints                                                    */
/* ------------------------------------------------------------------ */

export async function getServiceInfo(): Promise<{ ok: boolean; service: string; version: string }> {
  return request('/');
}

export async function getHealth(): Promise<{ ok: boolean }> {
  return request('/health');
}

export async function getPacks(): Promise<OnlinePackDef[]> {
  const data = await request<{ packs: Record<string, unknown>[] }>('/packs');
  return data.packs.map((p) => ({
    id: String(p.id ?? ''),
    name: String(p.name ?? ''),
    price: Number(p.price ?? 0),
    cardsPerPack: Number(p.cardsPerPack ?? p.cards_per_pack ?? 5),
    rates: (p.rates as Record<string, number>) ?? {},
    guarantee: (p.guarantee as string | null) ?? null,
  }));
}

export async function getCharacters(): Promise<OnlineCharacter[]> {
  const data = await request<{ characters: Record<string, unknown>[] }>('/characters');
  return data.characters.map(normalizeCharacter);
}

export async function getRankings(mode = '1v1', limit = 50): Promise<{ mode: string; rankings: RankingRow[] }> {
  return request(`/rankings?mode=${encodeURIComponent(mode)}&limit=${limit}`);
}

export async function getPublicProfile(username: string): Promise<PublicProfile> {
  return request(`/profile/${encodeURIComponent(username)}`);
}

/* ------------------------------------------------------------------ */
/* Auth                                                                */
/* ------------------------------------------------------------------ */

export async function register(username: string, password: string): Promise<AuthResult> {
  const data = await request<{ user: Record<string, unknown>; token: string; starter?: { cards: Record<string, unknown>[]; deckId: string } }>(
    '/auth/register',
    { method: 'POST', body: { username, password } },
  );
  return {
    user: normalizeUser(data.user),
    token: data.token,
    starter: data.starter
      ? { cards: data.starter.cards.map(normalizeCollectionItem), deckId: data.starter.deckId }
      : undefined,
  };
}

export async function login(username: string, password: string): Promise<AuthResult> {
  const data = await request<{ user: Record<string, unknown>; token: string }>('/auth/login', {
    method: 'POST',
    body: { username, password },
  });
  return { user: normalizeUser(data.user), token: data.token };
}

export async function logout(): Promise<void> {
  await request('/auth/logout', { method: 'POST' });
}

export async function getMe(): Promise<MeResult> {
  const data = await request<{ user: Record<string, unknown>; collectionSize: number; rating: number; wins: number; losses: number }>('/me');
  return {
    user: normalizeUser(data.user),
    collectionSize: data.collectionSize,
    rating: data.rating,
    wins: data.wins,
    losses: data.losses,
  };
}

/* ------------------------------------------------------------------ */
/* Packs / collection / decks (server inventories only)                */
/* ------------------------------------------------------------------ */

export interface OpenPackResult {
  pack: string;
  cards: OnlineCardInstance[];
  coins: number;
  refunds: number;
  price: number;
}

export async function openPack(packType: string): Promise<OpenPackResult> {
  const data = await request<{
    pack: string;
    cards: Record<string, unknown>[];
    coins: number;
    refunds: number;
    price: number;
  }>('/packs/open', { method: 'POST', body: { packType } });
  return {
    pack: data.pack,
    cards: data.cards.map((c) => normalizeCollectionItem({ ...c, character_name: c.name ?? c.character_name })),
    coins: data.coins,
    refunds: data.refunds,
    price: data.price,
  };
}

export async function getCollection(): Promise<{ collection: OnlineCardInstance[]; count: number }> {
  const data = await request<{ collection: Record<string, unknown>[]; count: number }>('/collection');
  return { collection: data.collection.map(normalizeCollectionItem), count: data.count };
}

export async function getDecks(): Promise<OnlineDeck[]> {
  const data = await request<{ decks: Record<string, unknown>[] }>('/decks');
  return data.decks.map(normalizeDeck);
}

/** Client-side deck validation (mirrors the server rules in docs/tcg-api.md).
 *  The server still validates — this only gives instant feedback. */
export function validateOnlineDeck(
  cardInstanceIds: string[],
  collection: OnlineCardInstance[],
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (cardInstanceIds.length !== 20) {
    errors.push(`Deck must have exactly 20 cards (has ${cardInstanceIds.length}).`);
  }
  const owned = new Map(collection.map((c) => [c.instanceId, c]));
  const byCharacter = new Map<string, number>();
  for (const id of cardInstanceIds) {
    const inst = owned.get(id);
    if (!inst) {
      errors.push(`Card instance ${id} is not owned.`);
    } else {
      byCharacter.set(inst.characterId, (byCharacter.get(inst.characterId) ?? 0) + 1);
    }
  }
  for (const [characterId, count] of byCharacter) {
    if (count > 3) errors.push(`Too many copies of ${characterId}: ${count} (max 3).`);
  }
  return { valid: errors.length === 0, errors };
}

export async function createDeck(name: string, cards: string[]): Promise<OnlineDeck> {
  const data = await request<{ deck: Record<string, unknown> }>('/decks', {
    method: 'POST',
    body: { name, cards },
  });
  return normalizeDeck(data.deck);
}

export async function getTransactions(): Promise<OnlineTransaction[]> {
  const data = await request<{ transactions: Record<string, unknown>[] }>('/transactions');
  return data.transactions.map(normalizeTransaction);
}

/* ------------------------------------------------------------------ */
/* Daily login & missions                                              */
/* ------------------------------------------------------------------ */

export async function claimDailyLogin(): Promise<{ alreadyClaimed: boolean; granted: number; streak: number; coins: number }> {
  return request('/daily-login', { method: 'POST' });
}

export async function getMissions(): Promise<OnlineMission[]> {
  const data = await request<{ missions: Record<string, unknown>[] }>('/missions');
  return data.missions.map((m) => ({
    missionId: String(pick(m, 'mission_id', 'missionId') ?? ''),
    label: String(m.label ?? ''),
    progress: Number(m.progress ?? 0),
    target: Number(m.target ?? 0),
    claimed: Boolean(m.claimed),
    period: String(m.period ?? ''),
    date: String(m.date ?? ''),
    reward: Number(m.reward ?? 0),
  }));
}

export async function claimMission(missionId: string): Promise<{ granted: number; coins: number; missionId: string }> {
  return request('/missions/claim', { method: 'POST', body: { missionId } });
}

/* ------------------------------------------------------------------ */
/* Matchmaking & battles                                               */
/* ------------------------------------------------------------------ */

/** Client-side team validation (server re-validates): exactly 3 owned
 *  instances, distinct characters. */
export function validateTeam(
  team: string[],
  collection: OnlineCardInstance[],
): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (team.length !== 3) errors.push(`A 1v1 team needs exactly 3 fighters (picked ${team.length}).`);
  if (new Set(team).size !== team.length) errors.push('Team card instances must be distinct.');
  const owned = new Map(collection.map((c) => [c.instanceId, c]));
  const chars = new Set<string>();
  for (const id of team) {
    const inst = owned.get(id);
    if (!inst) errors.push(`Card instance ${id} is not owned.`);
    else if (chars.has(inst.characterId)) errors.push('Team characters must be distinct.');
    else chars.add(inst.characterId);
  }
  return { valid: errors.length === 0, errors };
}

export async function joinMatchmaking(team: string[]): Promise<{ matched: boolean; status?: string; battleId?: string; opponent?: string }> {
  return request('/matchmaking/join', { method: 'POST', body: { mode: '1v1', team } });
}

export async function leaveMatchmaking(): Promise<{ ok: boolean; status: string }> {
  return request('/matchmaking/leave', { method: 'POST' });
}

export async function getMatchmakingStatus(): Promise<MatchmakingStatus> {
  return request('/matchmaking/status');
}

export async function getBattle(battleId: string): Promise<OnlineBattle> {
  const data = await request<{ battle: OnlineBattle }>(`/battle/${encodeURIComponent(battleId)}`);
  return data.battle;
}

/** Post one action. The body carries NO damage/HP numbers — the server
 *  computes everything. `tampered_action` is what the server returns if
 *  a client ever tries. */
export async function battleAction(
  battleId: string,
  action: BattleAction,
): Promise<{ state: OnlineBattleState; over: boolean; winnerUserId: string | null; status: string }> {
  const body: Record<string, unknown> = { type: action.type };
  if (action.abilityId !== undefined) body.abilityId = action.abilityId;
  if (action.toIndex !== undefined) body.toIndex = action.toIndex;
  return request(`/battle/${encodeURIComponent(battleId)}/action`, { method: 'POST', body });
}

export async function snatchCard(
  battleId: string,
  instanceId: string,
): Promise<{ ok: boolean; snatched: { instanceId: string; characterId: string } }> {
  return request(`/battle/${encodeURIComponent(battleId)}/snatch`, {
    method: 'POST',
    body: { instanceId },
  });
}

export interface OpponentCollectionResult {
  opponent: { userId: string; username: string };
  collection: OnlineCardInstance[];
  count: number;
}

/** Winner-only: the direct opponent's FULL collection for a finished
 *  ranked battle whose snatch has not been claimed yet. The server
 *  rejects everyone else (loser 403 `not_winner`, non-participant 403
 *  `forbidden`, unfinished battle 409 `battle_not_finished`,
 *  already-snatched 409 `already_snatched`) — so a failure here means
 *  "fall back to the battle team", never "show someone else's cards". */
export async function getOpponentCollection(battleId: string): Promise<OpponentCollectionResult> {
  const data = await request<{
    opponent: { userId: string; username: string };
    collection: Record<string, unknown>[];
    count: number;
  }>(`/battle/${encodeURIComponent(battleId)}/opponent-collection`);
  return {
    opponent: data.opponent,
    collection: data.collection.map(normalizeCollectionItem),
    count: data.count,
  };
}

/** One row of the snatch picker: an eligible opponent card. */
export interface SnatchOption {
  instanceId: string;
  name: string;
  rarity: OnlineRarity;
  /** Short secondary line, e.g. edition or HP at battle end. */
  detail: string;
  photoUrl?: string | null;
}

/** Picker options from the opponent's FULL collection (the preferred
 *  source — every card is eligible, not just the battle team). */
export function snatchOptionsFromCollection(collection: OnlineCardInstance[]): SnatchOption[] {
  return collection.map((c) => ({
    instanceId: c.instanceId,
    name: c.name,
    rarity: c.rarity,
    detail: c.edition,
    photoUrl: c.photoUrl ?? null,
  }));
}

/* ------------------------------------------------------------------ */
/* Pure battle helpers (render only server state)                      */
/* ------------------------------------------------------------------ */

export function mySide(state: OnlineBattleState, userId: string): OnlineSide | undefined {
  return state.sides.find((s) => s.userId === userId);
}

export function opponentSide(state: OnlineBattleState, userId: string): OnlineSide | undefined {
  return state.sides.find((s) => s.userId !== userId);
}

export function isMyTurn(state: OnlineBattleState, userId: string): boolean {
  return !state.over && state.turnUserId === userId;
}

export function isWinner(state: OnlineBattleState, userId: string): boolean {
  return state.over && state.winnerUserId === userId;
}

/** Human-readable battle result log line: "tasneem won against jabid". */
export function battleResultLine(winnerUsername: string, loserUsername: string): string {
  return `${winnerUsername} won against ${loserUsername}`;
}

/** Snatch status for one player, from server state only. */
export function snatchStatus(
  state: OnlineBattleState,
  userId: string,
): 'not-finished' | 'not-winner' | 'can-snatch' | 'already-snatched' {
  if (!state.over) return 'not-finished';
  if (state.winnerUserId !== userId) return 'not-winner';
  if (state.snatched?.[userId]) return 'already-snatched';
  return 'can-snatch';
}

/** The opponent's battle-team instances — the fallback the winner can
 *  see and pick from when the full-collection endpoint is unavailable
 *  (the server allows any card from the opponent's collection; prefer
 *  `getOpponentCollection` + `snatchOptionsFromCollection` and use this
 *  only if that call fails). */
export function opponentTeamForSnatch(state: OnlineBattleState, userId: string): OnlineFighter[] {
  return opponentSide(state, userId)?.fighters ?? [];
}

/** Whole seconds between an ISO timestamp and now (queue waiting time). */
export function elapsedSeconds(joinedAt: string | undefined, nowMs = Date.now()): number {
  if (!joinedAt) return 0;
  const t = Date.parse(joinedAt);
  if (Number.isNaN(t)) return 0;
  return Math.max(0, Math.floor((nowMs - t) / 1000));
}

/* ------------------------------------------------------------------ */
/* Admin (x-admin-token + logged-in session)                           */
/* ------------------------------------------------------------------ */

export interface CreateCharacterInput {
  name: string;
  photoUrl: string;
  abilityDescription: string;
  abilityName?: string;
  abilityKind?: string;
  abilityCost?: number;
  abilityPower?: number;
  group?: string;
  fame?: number;
  bio?: string;
}

export async function adminCreateCharacter(input: CreateCharacterInput): Promise<AdminCharacterResult> {
  const data = await request<AdminCharacterResult>('/admin/characters', {
    method: 'POST',
    admin: true,
    body: {
      name: input.name,
      photoUrl: input.photoUrl,
      abilityDescription: input.abilityDescription,
      abilityName: input.abilityName,
      abilityKind: input.abilityKind,
      abilityCost: input.abilityCost,
      abilityPower: input.abilityPower,
      group: input.group,
      fame: input.fame,
      bio: input.bio,
    },
  });
  return data;
}

export async function adminPublishCharacter(id: string): Promise<{ character: Record<string, unknown> }> {
  return request(`/admin/characters/${encodeURIComponent(id)}/publish`, { method: 'POST', admin: true });
}

export async function adminUpdateCharacter(
  id: string,
  patch: Record<string, unknown>,
): Promise<{ character: Record<string, unknown> }> {
  return request(`/admin/characters/${encodeURIComponent(id)}`, { method: 'PATCH', admin: true, body: patch });
}

export async function adminGetUsers(): Promise<AdminUserRow[]> {
  const data = await request<{ users: AdminUserRow[] }>('/admin/users', { admin: true });
  return data.users;
}

export async function adminGetBattles(): Promise<Record<string, unknown>[]> {
  const data = await request<{ battles: Record<string, unknown>[] }>('/admin/battles', { admin: true });
  return data.battles;
}

export async function adminGetTransfers(): Promise<Record<string, unknown>[]> {
  const data = await request<{ transfers: Record<string, unknown>[] }>('/admin/transfers', { admin: true });
  return data.transfers;
}

export async function adminCreateEvent(input: {
  name: string;
  startsAt: string;
  endsAt: string;
  packType?: string;
  rates?: Record<string, number> | null;
}): Promise<AdminEventResult> {
  return request('/admin/events', { method: 'POST', admin: true, body: input });
}
