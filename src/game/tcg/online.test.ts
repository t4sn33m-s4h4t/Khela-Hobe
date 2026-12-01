/**
 * Khela Hobe TCG — Online API client tests.
 * fetch is stubbed; no network, no localStorage (the client module is
 * storage-free — tokens live in memory, persistence is the UI layer's job).
 */
import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  OnlineApiError,
  battleAction,
  battleResultLine,
  createDeck,
  elapsedSeconds,
  getCollection,
  getMatchmakingStatus,
  getMe,
  getOpponentCollection,
  isMyTurn,
  joinMatchmaking,
  login,
  normalizeCollectionItem,
  onlineErrorMessage,
  opponentTeamForSnatch,
  register,
  setSessionToken,
  snatchCard,
  snatchOptionsFromCollection,
  snatchStatus,
  validateOnlineDeck,
  validateTeam,
  type OnlineBattleState,
  type OnlineCardInstance,
} from './onlineApi';

function jsonResponse(status: number, data: unknown): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

function stubFetch(impl: (url: string, init?: RequestInit) => Response | Promise<Response>) {
  const calls: { url: string; init?: RequestInit }[] = [];
  const fn = vi.fn(async (url: string, init?: RequestInit) => {
    calls.push({ url, init });
    return impl(url, init);
  });
  vi.stubGlobal('fetch', fn);
  return { fn, calls };
}

const collection: OnlineCardInstance[] = Array.from({ length: 25 }, (_, i) => ({
  instanceId: `card_${i}`,
  // 25 instances across 10 characters: card_0..2 share char_0, etc.
  characterId: `char_${Math.floor(i / 3)}`,
  name: `Fighter ${i}`,
  rarity: 'Common' as const,
  edition: 'Standard',
  acquiredAt: '2026-12-01T00:00:00.000Z',
  acquiredVia: 'starter',
  characterName: `Fighter ${i}`,
}));

function battleState(overrides: Partial<OnlineBattleState> = {}): OnlineBattleState {
  const fighter = (cardId: string, instanceId: string, hp = 100) => ({
    cardId, instanceId, name: cardId, hp, maxHp: 100, attack: 20, defence: 10, speed: 10,
    energy: 3, attackBoost: 0, shield: 0, counter: 0, debuff: 0, silencedTurns: 0,
    transformed: false, ultimateUsed: false, kos: 0,
    abilities: { actives: [], passive: null, ultimate: null },
  });
  return {
    battleId: 'battle_1',
    mode: '1v1',
    ranked: true,
    sides: [
      { userId: 'user_a', username: 'alice', fighters: [fighter('char_0', 'card_0'), fighter('char_1', 'card_1'), fighter('char_2', 'card_2')], activeIndex: 0, equipment: null, equipmentUsed: false },
      { userId: 'user_b', username: 'bob', fighters: [fighter('char_3', 'card_3'), fighter('char_4', 'card_4'), fighter('char_5', 'card_5')], activeIndex: 0, equipment: null, equipmentUsed: false },
    ],
    turnUserId: 'user_a',
    turn: 1,
    log: ['Battle started.'],
    winnerUserId: null,
    over: false,
    snatched: {},
    ...overrides,
  };
}

beforeEach(() => {
  vi.unstubAllGlobals();
  setSessionToken(null);
});

describe('onlineApi: auth', () => {
  it('registers and returns the starter grant', async () => {
    stubFetch(() =>
      jsonResponse(201, {
        user: { id: 'user_1', username: 'tasneem', coins: 0, login_streak: 0, created_at: '2026-12-01T00:00:00.000Z' },
        token: 'tok_abc',
        starter: {
          cards: [{ instance_id: 'card_1', character_id: 'mujib', character_name: 'Mujib', rarity: 'Mythic', edition: 'Standard', acquired_at: '2026-12-01T00:00:00.000Z', acquired_via: 'starter' }],
          deckId: 'deck_1',
        },
      }),
    );
    const res = await register('tasneem', 'correct-horse-8');
    expect(res.user.username).toBe('tasneem');
    expect(res.token).toBe('tok_abc');
    expect(res.starter?.cards).toHaveLength(1);
    expect(res.starter?.deckId).toBe('deck_1');
  });

  it('logs in and then sends the session token as a Bearer header', async () => {
    const { calls } = stubFetch((url) => {
      if (url.endsWith('/auth/login')) {
        return jsonResponse(200, {
          user: { id: 'user_1', username: 'tasneem', coins: 50, login_streak: 1, created_at: '2026-12-01T00:00:00.000Z' },
          token: 'tok_xyz',
        });
      }
      return jsonResponse(200, { user: { id: 'user_1', username: 'tasneem', coins: 50, login_streak: 1, created_at: '2026-12-01T00:00:00.000Z' }, collectionSize: 20, rating: 1000, wins: 0, losses: 0 });
    });
    const res = await login('tasneem', 'correct-horse-8');
    expect(res.token).toBe('tok_xyz');
    setSessionToken(res.token);
    await getMe();
    const meCall = calls.find((c) => c.url.endsWith('/me'));
    expect((meCall?.init?.headers as Record<string, string>).authorization).toBe('Bearer tok_xyz');
  });

  it('turns a 401 into a session-expired error', async () => {
    stubFetch(() => jsonResponse(401, { error: { code: 'unauthorized', message: 'Missing or invalid session token.' } }));
    await expect(getMe()).rejects.toMatchObject({ code: 'unauthorized', status: 401 });
    try {
      await getMe();
    } catch (e) {
      expect(e).toBeInstanceOf(OnlineApiError);
      expect((e as OnlineApiError).isSessionExpired).toBe(true);
      expect(onlineErrorMessage(e)).toMatch(/session expired/i);
    }
  });

  it('turns a 503 admin_not_configured into the not-configured message', async () => {
    stubFetch(() => jsonResponse(503, { error: { code: 'admin_not_configured', message: 'ADMIN_TOKEN is not set.' } }));
    try {
      await getMe();
      expect.unreachable();
    } catch (e) {
      expect((e as OnlineApiError).isAdminNotConfigured).toBe(true);
      expect(onlineErrorMessage(e)).toMatch(/not configured yet/i);
    }
  });

  it('turns a network failure into a network_error with a clear message', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('fetch failed'); }));
    await expect(getMe()).rejects.toMatchObject({ code: 'network_error' });
    try {
      await getMe();
    } catch (e) {
      expect(onlineErrorMessage(e)).toMatch(/could not reach the game server/i);
    }
  });
});

describe('onlineApi: collection normalisation', () => {
  it('accepts snake_case and camelCase rows', () => {
    const snake = normalizeCollectionItem({
      instance_id: 'card_1', character_id: 'mujib', character_name: 'Mujib', rarity: 'Mythic',
      edition: 'Standard', acquired_at: '2026-12-01T00:00:00.000Z', acquired_via: 'starter',
      photo_url: 'https://example.com/m.jpg', hp: 120,
    });
    expect(snake.instanceId).toBe('card_1');
    expect(snake.characterId).toBe('mujib');
    expect(snake.photoUrl).toBe('https://example.com/m.jpg');
    expect(snake.hp).toBe(120);
    const camel = normalizeCollectionItem({
      instanceId: 'card_2', characterId: 'zia', characterName: 'Zia', rarity: 'Rare',
      edition: 'Holographic', acquiredAt: '2026-12-01T00:00:00.000Z', acquiredVia: 'pack:basic',
    });
    expect(camel.instanceId).toBe('card_2');
    expect(camel.characterId).toBe('zia');
  });

  it('returns the collection with a count', async () => {
    stubFetch(() => jsonResponse(200, { collection: [{ instance_id: 'card_1', character_id: 'mujib', rarity: 'Mythic', edition: 'Standard', acquired_at: '2026-12-01T00:00:00.000Z', acquired_via: 'starter' }], count: 1 }));
    const res = await getCollection();
    expect(res.count).toBe(1);
    expect(res.collection[0].name).toBe('');
  });
});

describe('onlineApi: deck validation via the client', () => {
  it('accepts a valid 20-card deck', () => {
    const ids = collection.slice(0, 20).map((c) => c.instanceId);
    expect(validateOnlineDeck(ids, collection).valid).toBe(true);
  });

  it('rejects a 19-card deck', () => {
    const ids = collection.slice(0, 19).map((c) => c.instanceId);
    const v = validateOnlineDeck(ids, collection);
    expect(v.valid).toBe(false);
    expect(v.errors.join(' ')).toMatch(/exactly 20/);
  });

  it('rejects unowned instances', () => {
    const ids = [...collection.slice(0, 19).map((c) => c.instanceId), 'card_ghost'];
    const v = validateOnlineDeck(ids, collection);
    expect(v.valid).toBe(false);
    expect(v.errors.join(' ')).toMatch(/not owned/);
  });

  it('rejects 4 copies of one character', () => {
    // char_0 has instances card_0, card_1, card_2 — add a 4th copy of it.
    const four = { ...collection[0], instanceId: 'card_0b' };
    const col = [...collection, four];
    const ids = ['card_0', 'card_1', 'card_2', 'card_0b', ...collection.slice(3, 19).map((c) => c.instanceId)];
    const v = validateOnlineDeck(ids, col);
    expect(v.valid).toBe(false);
    expect(v.errors.join(' ')).toMatch(/max 3/);
  });

  it('createDeck posts exactly { name, cards } and returns the deck', async () => {
    const { calls } = stubFetch(() =>
      jsonResponse(201, { deck: { deck_id: 'deck_9', name: 'Mine', cards: [], is_starter: false, created_at: '2026-12-01T00:00:00.000Z', updated_at: '2026-12-01T00:00:00.000Z' } }),
    );
    const ids = collection.slice(0, 20).map((c) => c.instanceId);
    const deck = await createDeck('Mine', ids);
    expect(deck.deckId).toBe('deck_9');
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body).toEqual({ name: 'Mine', cards: ids });
  });
});

describe('onlineApi: matchmaking flow states', () => {
  it('join returns waiting, then status returns matched with a battle id', async () => {
    stubFetch((url) => {
      if (url.endsWith('/matchmaking/join')) return jsonResponse(200, { matched: false, status: 'waiting' });
      if (url.endsWith('/matchmaking/status')) return jsonResponse(200, { status: 'matched', battleId: 'battle_9' });
      return jsonResponse(404, { error: { code: 'not_found', message: 'x' } });
    });
    const join = await joinMatchmaking(['card_0', 'card_3', 'card_6']);
    expect(join.matched).toBe(false);
    const status = await getMatchmakingStatus();
    expect(status.status).toBe('matched');
    if (status.status === 'matched') expect(status.battleId).toBe('battle_9');
  });

  it('join posts mode 1v1 and the team', async () => {
    const { calls } = stubFetch(() => jsonResponse(200, { matched: false, status: 'waiting' }));
    await joinMatchmaking(['card_0', 'card_3', 'card_6']);
    const body = JSON.parse(String(calls[0].init?.body));
    expect(body).toEqual({ mode: '1v1', team: ['card_0', 'card_3', 'card_6'] });
  });

  it('validateTeam requires exactly 3 distinct characters', () => {
    expect(validateTeam(['card_0', 'card_3', 'card_6'], collection).valid).toBe(true);
    expect(validateTeam(['card_0', 'card_3'], collection).valid).toBe(false);
    // card_0 and card_1 share char_0.
    expect(validateTeam(['card_0', 'card_1', 'card_6'], collection).valid).toBe(false);
    expect(validateTeam(['card_0', 'card_0', 'card_6'], collection).valid).toBe(false);
  });

  it('elapsedSeconds counts whole seconds from joinedAt', () => {
    expect(elapsedSeconds('2026-12-01T00:00:00.000Z', Date.parse('2026-12-01T00:01:30.000Z'))).toBe(90);
    expect(elapsedSeconds(undefined)).toBe(0);
    expect(elapsedSeconds('not-a-date')).toBe(0);
  });
});

describe('onlineApi: battle polling / reconnect + actions', () => {
  it('isMyTurn follows the server turnUserId, never local state', () => {
    const s = battleState();
    expect(isMyTurn(s, 'user_a')).toBe(true);
    expect(isMyTurn(s, 'user_b')).toBe(false);
    expect(isMyTurn(battleState({ over: true, winnerUserId: 'user_a' }), 'user_a')).toBe(false);
  });

  it('battle actions never carry damage/hp/dealt numbers', async () => {
    const { calls } = stubFetch(() =>
      jsonResponse(200, { state: battleState({ turnUserId: 'user_b', turn: 2 }), over: false, winnerUserId: null, status: 'active' }),
    );
    await battleAction('battle_1', { type: 'attack' });
    await battleAction('battle_1', { type: 'ability', abilityId: 'char_0-a1' });
    await battleAction('battle_1', { type: 'switch', toIndex: 1 });
    for (const c of calls) {
      const body = JSON.parse(String(c.init?.body));
      expect(body).not.toHaveProperty('damage');
      expect(body).not.toHaveProperty('hp');
      expect(body).not.toHaveProperty('dealt');
    }
    expect(JSON.parse(String(calls[1].init?.body))).toEqual({ type: 'ability', abilityId: 'char_0-a1' });
    expect(JSON.parse(String(calls[2].init?.body))).toEqual({ type: 'switch', toIndex: 1 });
  });
});

describe('onlineApi: snatch picker behaviour', () => {
  it('winner can snatch, loser cannot, second snatch is already-snatched', () => {
    const finished = battleState({ over: true, winnerUserId: 'user_a' });
    expect(snatchStatus(finished, 'user_a')).toBe('can-snatch');
    expect(snatchStatus(finished, 'user_b')).toBe('not-winner');
    expect(snatchStatus(battleState({ over: true, winnerUserId: 'user_a', snatched: { user_a: 'card_3' } }), 'user_a')).toBe('already-snatched');
    expect(snatchStatus(battleState(), 'user_a')).toBe('not-finished');
  });

  it('snatch picker lists the opponent team fighters', () => {
    const finished = battleState({ over: true, winnerUserId: 'user_a' });
    const team = opponentTeamForSnatch(finished, 'user_a');
    expect(team).toHaveLength(3);
    expect(team.map((f) => f.instanceId)).toEqual(['card_3', 'card_4', 'card_5']);
  });

  it('snatch posts only the instance id', async () => {
    const { calls } = stubFetch(() =>
      jsonResponse(200, { ok: true, snatched: { instanceId: 'card_3', characterId: 'char_3' } }),
    );
    const res = await snatchCard('battle_1', 'card_3');
    expect(res.snatched.characterId).toBe('char_3');
    expect(JSON.parse(String(calls[0].init?.body))).toEqual({ instanceId: 'card_3' });
  });

  it('opponent-collection fetches the winner-only full list and normalises snake_case rows', async () => {
    const { calls } = stubFetch((url) => {
      expect(url).toContain('/battle/battle_1/opponent-collection');
      return jsonResponse(200, {
        opponent: { userId: 'user_b', username: 'bob' },
        collection: [
          { instance_id: 'card_9', character_id: 'char_9', character_name: 'Bench Star', rarity: 'Epic', edition: 'Gold', photo_url: 'https://example.com/9.jpg', acquired_at: '2026-12-01T00:00:00.000Z', acquired_via: 'pack' },
          { instance_id: 'card_3', character_id: 'char_3', character_name: 'Team Star', rarity: 'Rare', edition: 'Standard', photo_url: null, acquired_at: '2026-12-01T00:00:00.000Z', acquired_via: 'starter' },
        ],
        count: 2,
      });
    });
    const res = await getOpponentCollection('battle_1');
    expect(res.opponent.username).toBe('bob');
    expect(res.count).toBe(2);
    expect(res.collection).toHaveLength(2);
    expect(res.collection[0]).toMatchObject({ instanceId: 'card_9', characterId: 'char_9', name: 'Bench Star', rarity: 'Epic', edition: 'Gold', photoUrl: 'https://example.com/9.jpg' });
    expect(calls[0].init?.method ?? 'GET').toBe('GET');
  });

  it('opponent-collection surfaces the server rejection (loser / already-snatched)', async () => {
    stubFetch(() => jsonResponse(403, { error: { code: 'not_winner', message: 'Only the winner can see the opponent collection.' } }));
    try {
      await getOpponentCollection('battle_1');
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(OnlineApiError);
      expect((e as OnlineApiError).code).toBe('not_winner');
      expect((e as OnlineApiError).status).toBe(403);
    }
  });

  it('picker options from the full list include non-team cards, unlike the battle-team fallback', () => {
    const full = snatchOptionsFromCollection(collection.slice(0, 5));
    expect(full).toHaveLength(5);
    expect(full.map((o) => o.instanceId)).toEqual(['card_0', 'card_1', 'card_2', 'card_3', 'card_4']);
    expect(full[0]).toMatchObject({ name: 'Fighter 0', rarity: 'Common', detail: 'Standard' });
    // The fallback only ever offers the 3 fighters that fought.
    const finished = battleState({ over: true, winnerUserId: 'user_a' });
    expect(opponentTeamForSnatch(finished, 'user_a')).toHaveLength(3);
    expect(full.length).toBeGreaterThan(opponentTeamForSnatch(finished, 'user_a').length);
  });
});

describe('onlineApi: admin 503 handling', () => {
  it('classifies admin_not_configured as not-configured', async () => {
    stubFetch(() => jsonResponse(503, { error: { code: 'admin_not_configured', message: 'ADMIN_TOKEN is not set.' } }));
    try {
      await getMe();
      expect.unreachable();
    } catch (e) {
      expect(e).toBeInstanceOf(OnlineApiError);
      expect((e as OnlineApiError).isAdminNotConfigured).toBe(true);
    }
  });
});

describe('onlineApi: battle result line', () => {
  it('reads "{winner} won against {loser}" with the winner first', () => {
    expect(battleResultLine('tasneem', 'jabid')).toBe('tasneem won against jabid');
    expect(battleResultLine('jabid', 'tasneem')).toBe('jabid won against tasneem');
  });
});
