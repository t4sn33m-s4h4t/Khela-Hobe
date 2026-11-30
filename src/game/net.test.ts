import { describe, it, expect } from 'vitest';
import {
  generateRoomCode,
  roomLink,
  parseRoomCode,
  hostPeerId,
  encodeMessage,
  decodeMessage,
  isValidGameState,
} from './net';
import { createGame, finishDealing } from './engine';

describe('room codes and links', () => {
  it('generates KH-XXXX codes from the unambiguous alphabet', () => {
    for (let i = 0; i < 50; i++) {
      const code = generateRoomCode(() => Math.random());
      expect(code).toMatch(/^KH-[A-Z2-9]{4}$/);
      expect(code).not.toMatch(/[IL01]/);
    }
  });

  it('builds the shareable link in the required format', () => {
    expect(roomLink('KH-7Q2M')).toBe(
      'https://khela-hobe-eight.vercel.app/?room=KH-7Q2M',
    );
  });

  it('parses codes, links and sloppy pastes', () => {
    expect(parseRoomCode('KH-7Q2M')).toBe('KH-7Q2M');
    expect(parseRoomCode('kh-7q2m')).toBe('KH-7Q2M');
    expect(parseRoomCode('KH7Q2M')).toBe('KH-7Q2M');
    expect(parseRoomCode('https://khela-hobe-eight.vercel.app/?room=KH-7Q2M')).toBe(
      'KH-7Q2M',
    );
    expect(parseRoomCode('hello')).toBeNull();
    expect(parseRoomCode('KH-12')).toBeNull();
  });

  it('derives the host peer id from the code', () => {
    expect(hostPeerId('KH-7Q2M')).toBe('khela-hobe-kh-7q2m');
  });
});

describe('message encoding', () => {
  it('round-trips every message shape', () => {
    const messages = [
      { type: 'hello', peerId: 'x', name: 'Rafi' },
      { type: 'action', action: 'playCard', cardId: 'mujib' },
      { type: 'action', action: 'vote', cardId: 'zia' },
      { type: 'action', action: 'teamPick', teamId: 'bnp' },
      { type: 'action', action: 'kickVoteStart', targetId: 2 },
      { type: 'action', action: 'kickVoteCast', yes: true },
      { type: 'action', action: 'leave' },
      { type: 'hostLeft' },
      { type: 'error', message: 'nope' },
    ] as const;
    for (const m of messages) {
      expect(decodeMessage(encodeMessage(m))).toEqual(m);
    }
  });

  it('rejects junk payloads', () => {
    expect(decodeMessage('not json')).toBeNull();
    expect(decodeMessage(42)).toBeNull();
    expect(decodeMessage(null)).toBeNull();
    expect(decodeMessage('{"noType":1}')).toBeNull();
    expect(decodeMessage('[]')).toBeNull();
  });
});

describe('remote state validation', () => {
  it('accepts a real game state and rejects junk', () => {
    const game = finishDealing(createGame(5, 'normal', () => 0.5, 1));
    expect(isValidGameState(game)).toBe(true);
    expect(isValidGameState(null)).toBe(false);
    expect(isValidGameState({})).toBe(false);
    expect(isValidGameState({ ...game, players: [] })).toBe(false);
    expect(isValidGameState('game')).toBe(false);
  });
});
