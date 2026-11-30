/**
 * Khela Hobe — online multiplayer over PeerJS (free public PeerServer
 * cloud at 0.peerjs.com). No accounts, no servers of our own.
 *
 * How it works:
 * - The host creates a Peer with id `khela-hobe-kh-xxxx` (from the room
 *   code) and waits for connections. The room code is the only thing
 *   players need to share; the link is just the site URL + ?room=KH-XXXX.
 * - A client creates an anonymous Peer and connects to the host's peer id.
 * - The host is authoritative: it owns the engine state and broadcasts the
 *   full game state (plus chat, lobby and kick-vote state) after every
 *   change. Clients send only actions (play a card, vote, chat, kick vote)
 *   and render whatever state the host sends.
 * - The game state is plain JSON, so it travels over the data channel as-is.
 *   A received state is structurally validated before it is accepted.
 *
 * This module is the protocol layer only (pure functions + the PeerJS
 * wiring in `createPeerConnection`). The store owns the live connection.
 */

import type { GameState } from './engine';
import type { ChatMessage } from './chat';
import type { KickVoteState } from './kick';

export const APP_URL = 'https://khela-hobe-eight.vercel.app';
export const PEER_HOST = '0.peerjs.com';
export const PEER_PREFIX = 'khela-hobe';

const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';

/** A room code like KH-7Q2M (no look-alike letters: no I, L, O, 0, 1). */
export function generateRoomCode(rng: () => number = Math.random): string {
  let code = '';
  for (let i = 0; i < 4; i++) {
    code += CODE_ALPHABET[Math.floor(rng() * CODE_ALPHABET.length)];
  }
  return `KH-${code}`;
}

/** Shareable join link for a room code. */
export function roomLink(code: string): string {
  return `${APP_URL}/?room=${code.toUpperCase()}`;
}

/**
 * Normalise anything a player might paste — a bare code (KH-XXXX or
 * KHXXXX), a lower-case code, or a full share link — into a clean `KH-XXXX`
 * code, or null when it doesn't look like a room code at all.
 */
export function parseRoomCode(input: string): string | null {
  const m = input.match(/KH[- ]?([A-Z0-9]{4})/i);
  if (!m) return null;
  return `KH-${m[1].toUpperCase()}`;
}

/** The PeerJS id the host of a room listens on. */
export function hostPeerId(code: string): string {
  return `${PEER_PREFIX}-${code.toLowerCase()}`;
}

/* ------------------------------------------------------------------ */
/* protocol messages (JSON over the PeerJS data channel)               */
/* ------------------------------------------------------------------ */

export interface LobbyPlayer {
  peerId: string;
  /** seat index in the game (0 = host) */
  seat: number;
  name: string;
}

export interface LobbyState {
  code: string;
  players: LobbyPlayer[];
  /** team picks in seating order; null = not picked yet (team mode only) */
  teamPicks: (string | null)[];
  teamMode: boolean;
  /** seat index whose turn it is to pick a team, or null */
  pickTurn: number | null;
  started: boolean;
}

/** Plain-data multiplayer session state kept in the Zustand store. The
 *  live PeerJS connection itself lives outside the store (module level). */
export interface RoomState {
  mode: 'host' | 'client';
  code: string;
  /** my seat index (0 = host) */
  mySeat: number;
  myName: string;
  lobby: LobbyState;
  connected: boolean;
  /** the host left mid-game (client only) */
  hostLeft: boolean;
  error: string | null;
  kickVote: KickVoteState | null;
  /** playerId → timestamp (ms) when the kick cooldown ends */
  kickCooldowns: Record<number, number>;
}

export type NetMessage =
  | { type: 'hello'; peerId: string; name: string }
  | { type: 'lobby'; lobby: LobbyState }
  | { type: 'start'; lobby: LobbyState }
  | { type: 'state'; game: GameState; turnDeadline: number | null; chat: ChatMessage[] }
  | { type: 'action'; action: 'playCard'; cardId: string }
  | { type: 'action'; action: 'vote'; cardId: string }
  | { type: 'action'; action: 'teamPick'; teamId: string }
  | { type: 'action'; action: 'kickVoteStart'; targetId: number }
  | { type: 'action'; action: 'kickVoteCast'; yes: boolean }
  | { type: 'action'; action: 'leave' }
  | { type: 'chat'; message: ChatMessage }
  | { type: 'kickVote'; vote: KickVoteState | null }
  | { type: 'hostLeft' }
  | { type: 'error'; message: string };

export function encodeMessage(msg: NetMessage): string {
  return JSON.stringify(msg);
}

/** Parse an incoming data-channel payload. Returns null for junk. */
export function decodeMessage(raw: unknown): NetMessage | null {
  if (typeof raw !== 'string') return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const type = (parsed as { type?: unknown }).type;
    if (typeof type !== 'string') return null;
    return parsed as NetMessage;
  } catch {
    return null;
  }
}

/**
 * Structural check for a game state received from the host. The host is
 * trusted (it is the room's host), but a corrupted or truncated payload
 * must never crash the client — it is simply ignored.
 */
export function isValidGameState(v: unknown): v is GameState {
  if (typeof v !== 'object' || v === null) return false;
  const s = v as Record<string, unknown>;
  return (
    typeof s.gameId === 'number' &&
    typeof s.phase === 'string' &&
    typeof s.playerCount === 'number' &&
    Array.isArray(s.players) &&
    s.players.length === s.playerCount &&
    Array.isArray(s.deck) &&
    typeof s.round === 'number'
  );
}
