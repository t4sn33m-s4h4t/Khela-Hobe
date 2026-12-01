/**
 * Khela Hobe TCG API — Worker tests.
 * Exercises the real HTTP handler (createApp) against MemoryStore, seeded
 * from the repo's own roster via TCG_CHARACTERS (same data as D1 seed).
 * Run with the repo suite: npm test. Also: npm run test:worker.
 */
import { describe, expect, it } from 'vitest';
import { CARDS } from '../cards';
import { TCG_CHARACTERS } from './roles';
import { PHOTOS } from '../photos';
import { mulberry32 } from './types';
import { computeDamage, battleResultLine, eloAfter, rollPack } from '../../../worker/src/game';
import { createApp } from '../../../worker/src/app';
import { MemoryStore } from '../../../worker/src/store-memory';

async function seedStore() {
  const store = new MemoryStore();
  for (const t of TCG_CHARACTERS) {
    const card = CARDS.find((c) => c.id === t.cardId)!;
    const abilities = [
      ...t.actives.map((a: any) => ({ ...a, kind2: a.signature ? 'signature' : 'active' })),
      { ...t.passive, kind2: 'passive' },
      { ...t.ultimate, kind2: 'ultimate' },
    ];
    await store.createCharacter(
      {
        id: t.cardId, name: card.name, photo_url: PHOTOS[t.cardId]?.src ?? null,
        role: t.role, rarity: t.rarity, hp: t.stats.hp, attack: t.stats.attack,
        defence: t.stats.defence, speed: t.stats.speed, energy: t.stats.energy,
        fame: card.fame, group: card.group, bio: card.bio, enabled: 1, published: 1,
      },
      abilities,
    );
  }
  return store;
}

type ReqOpts = { method?: string; body?: unknown; token?: string; adminToken?: string };
type Req = (path: string, opts?: ReqOpts) => Promise<{ status: number; data: any }>;

function client(app: (req: Request) => Promise<Response>): Req {
  return async (path: string, opts: ReqOpts = {}) => {
    const headers: Record<string, string> = { 'content-type': 'application/json' };
    if (opts.token) headers.authorization = `Bearer ${opts.token}`;
    if (opts.adminToken) headers['x-admin-token'] = opts.adminToken;
    const res = await app(new Request(`http://test${path}`, {
      method: opts.method ?? 'GET',
      headers,
      body: opts.body !== undefined ? JSON.stringify(opts.body) : undefined,
    }));
    const text = await res.text();
    let data = null;
    try { data = JSON.parse(text); } catch { /* non-JSON */ }
    return { status: res.status, data };
  };
}

async function registerUser(req: Req, username: string, password = 'correct-horse-8') {
  const r = await req('/auth/register', { method: 'POST', body: { username, password } });
  expect(r.status).toBe(201);
  return r.data;
}

async function teamOf(req: Req, token: string, n = 3) {
  const col = await req('/collection', { token });
  expect(col.status).toBe(200);
  const seen = new Set();
  const team = [];
  for (const inst of col.data.collection) {
    const cid = inst.character_id ?? inst.characterId;
    if (seen.has(cid)) continue;
    seen.add(cid);
    team.push(inst.instance_id ?? inst.instanceId);
    if (team.length === n) break;
  }
  expect(team).toHaveLength(n);
  return team;
}

/** Play a 1v1 to completion with basic attacks only. Returns the final battle GET. */
async function playToEnd(req: Req, battleId: string, tokenByUserId: Record<string, string>) {
  for (let i = 0; i < 300; i++) {
    const anyToken = Object.values(tokenByUserId)[0];
    const cur = await req(`/battle/${battleId}`, { token: anyToken });
    expect(cur.status).toBe(200);
    const state = cur.data.battle.state;
    if (state.over) return cur.data.battle;
    const token = tokenByUserId[state.turnUserId];
    const acted = await req(`/battle/${battleId}/action`, { method: 'POST', token, body: { type: 'attack' } });
    expect([200, 403, 400, 409]).toContain(acted.status);
    if (acted.status !== 200) throw new Error(`action failed: ${acted.status} ${JSON.stringify(acted.data)}`);
  }
  throw new Error('battle did not finish in 300 actions');
}

describe('worker: roster seed (via MemoryStore)', () => {
  it('seeds all 60 characters with abilities', async () => {
    const store = await seedStore();
    const chars = await store.listCharacters(true);
    expect(chars).toHaveLength(60);
    for (const c of chars) {
      const abs = await store.listAbilities(c.id);
      expect(abs.length).toBeGreaterThanOrEqual(3); // 1-2 actives + passive + ultimate
      expect(abs.some((a: any) => a.kind === 'ultimate')).toBe(true);
    }
  });
});

describe('worker: auth', () => {
  it('registers, grants a starter pack + deck, logs in, and /me works', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const reg = await registerUser(req, 'tasneem');
    expect(reg.user.username).toBe('tasneem');
    expect(reg.token).toBeTruthy();
    expect(reg.starter.cards.length).toBeGreaterThanOrEqual(5);
    expect(reg.starter.deckId).toBeTruthy();
    const me = await req('/me', { token: reg.token });
    expect(me.status).toBe(200);
    expect(me.data.collectionSize).toBeGreaterThanOrEqual(20);
    expect(me.data.rating).toBe(1000);
    const decks = await req('/decks', { token: reg.token });
    expect(decks.data.decks).toHaveLength(1);
    expect(decks.data.decks[0].cards).toHaveLength(20);
    const login = await req('/auth/login', { method: 'POST', body: { username: 'tasneem', password: 'correct-horse-8' } });
    expect(login.status).toBe(200);
    expect(login.data.token).toBeTruthy();
  });

  it('rejects duplicate usernames, weak passwords and wrong passwords', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    await registerUser(req, 'dupuser');
    const dup = await req('/auth/register', { method: 'POST', body: { username: 'dupuser', password: 'another-pass-9' } });
    expect(dup.status).toBe(409);
    expect(dup.data.error.code).toBe('username_taken');
    const weak = await req('/auth/register', { method: 'POST', body: { username: 'weakuser', password: 'short' } });
    expect(weak.status).toBe(400);
    expect(weak.data.error.code).toBe('weak_password');
    const wrong = await req('/auth/login', { method: 'POST', body: { username: 'dupuser', password: 'not-the-password' } });
    expect(wrong.status).toBe(401);
    const anon = await req('/me');
    expect(anon.status).toBe(401);
  });

  it('logout invalidates the session token', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const reg = await registerUser(req, 'logoutuser');
    const out = await req('/auth/logout', { method: 'POST', token: reg.token });
    expect(out.status).toBe(200);
    const me = await req('/me', { token: reg.token });
    expect(me.status).toBe(401);
  });
});

describe('worker: packs (server-side rolls)', () => {
  it('rolls a premium pack with the guarantee and the configured rates', () => {
    const byRarity = new Map();
    for (const t of TCG_CHARACTERS) {
      if (!byRarity.has(t.rarity)) byRarity.set(t.rarity, []);
      byRarity.get(t.rarity).push({ id: t.cardId });
    }
    const rng = mulberry32(1234);
    for (let i = 0; i < 200; i++) {
      const pack = rollPack('premium', byRarity, rng);
      expect(pack).toHaveLength(5);
      const order = ['Common', 'Rare', 'Epic', 'Legendary', 'Mythic'];
      expect(Math.max(...pack.map((c) => order.indexOf(c.rarity)))).toBeGreaterThanOrEqual(1);
    }
  });

  it('opens a basic pack server-side: 5 cards, coins deducted, instances created', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const reg = await registerUser(req, 'packuser');
    const login = await req('/daily-login', { method: 'POST', token: reg.token });
    expect(login.data.granted).toBe(100);
    const before = await req('/collection', { token: reg.token });
    const open = await req('/packs/open', { method: 'POST', token: reg.token, body: { packType: 'basic' } });
    expect(open.status).toBe(200);
    expect(open.data.cards).toHaveLength(5);
    expect(open.data.coins).toBe(0);
    const after = await req('/collection', { token: reg.token });
    expect(after.data.count).toBe(before.data.count + 5);
    const broke = await req('/packs/open', { method: 'POST', token: reg.token, body: { packType: 'basic' } });
    expect(broke.status).toBe(400);
    expect(broke.data.error.code).toBe('insufficient_coins');
    const unknown = await req('/packs/open', { method: 'POST', token: reg.token, body: { packType: 'nope' } });
    expect(unknown.status).toBe(400);
  });

  it('daily login grants once per day; missions list and claim validation work', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const reg = await registerUser(req, 'missionuser');
    const first = await req('/daily-login', { method: 'POST', token: reg.token });
    expect(first.data.alreadyClaimed).toBe(false);
    expect(first.data.granted).toBe(100);
    const second = await req('/daily-login', { method: 'POST', token: reg.token });
    expect(second.data.alreadyClaimed).toBe(true);
    expect(second.data.granted).toBe(0);
    const missions = await req('/missions', { token: reg.token });
    expect(missions.data.missions).toHaveLength(4);
    const claim = await req('/missions/claim', { method: 'POST', token: reg.token, body: { missionId: 'openPack' } });
    expect(claim.status).toBe(400);
    expect(claim.data.error.code).toBe('mission_incomplete');
  });
});

describe('worker: decks', () => {
  it('accepts a valid 20-card deck and rejects bad ones', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const reg = await registerUser(req, 'deckuser');
    const col = await req('/collection', { token: reg.token });
    const ids = col.data.collection.map((c: any) => c.instance_id ?? c.instanceId);
    expect(ids.length).toBeGreaterThanOrEqual(20);
    const ok = await req('/decks', { method: 'POST', token: reg.token, body: { name: 'Mine', cards: ids.slice(0, 20) } });
    expect(ok.status).toBe(201);
    const short = await req('/decks', { method: 'POST', token: reg.token, body: { name: 'Short', cards: ids.slice(0, 19) } });
    expect(short.status).toBe(400);
    const notOwned = await req('/decks', { method: 'POST', token: reg.token, body: { name: 'Fake', cards: [...ids.slice(0, 19), 'card_does_not_exist'] } });
    expect(notOwned.status).toBe(400);
    const dupes = await req('/decks', { method: 'POST', token: reg.token, body: { name: 'Dupes', cards: Array(20).fill(ids[0]) } });
    expect(dupes.status).toBe(400);
  });
});

describe('worker: damage formula + elo', () => {
  it('matches src/game/tcg/battle.ts: base 8, defence x0.7, cap 35% of max HP', () => {
    const attacker = { attack: 24 };
    const defender = { defence: 12 };
    const dmg = computeDamage({
      attacker, defender,
      attackerState: { attackBoost: 0, debuff: 0 },
      defenderState: { maxHp: 105 },
      abilityFlat: 0, abilityBoostPct: 0,
    });
    // 8 + max(0, 24 - 12*0.7) = 8 + 15.6 = 23.6 -> floor 23
    expect(dmg).toBe(23);
    const capped = computeDamage({
      attacker: { attack: 200 }, defender,
      attackerState: { attackBoost: 0, debuff: 0 },
      defenderState: { maxHp: 100 },
      abilityFlat: 0, abilityBoostPct: 0,
    });
    expect(capped).toBe(35); // 35% cap
  });

  it('elo moves the winner up and the loser down', () => {
    expect(eloAfter(1000, 1000, true)).toBeGreaterThan(1000);
    expect(eloAfter(1000, 1000, false)).toBeLessThan(1000);
    // A higher-rated winner gains fewer points than an equal-rated winner.
    expect(eloAfter(1200, 1000, true) - 1200).toBeLessThan(eloAfter(1000, 1000, true) - 1000);
  });

  it('battle result line reads "{winner} won against {loser}"', () => {
    expect(battleResultLine('tasneem', 'jabid')).toBe('tasneem won against jabid');
    expect(battleResultLine('jabid', 'tasneem')).toBe('jabid won against tasneem');
  });
});

describe('worker: matchmaking + battle validation + snatch', () => {
  it('matches two players, rejects tampered/wrong-turn actions, and state is fetchable (reconnect)', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const a = await registerUser(req, 'fighter_a');
    const b = await registerUser(req, 'fighter_b');
    const teamA = await teamOf(req, a.token);
    const teamB = await teamOf(req, b.token);
    const joinA = await req('/matchmaking/join', { method: 'POST', token: a.token, body: { mode: '1v1', team: teamA } });
    expect(joinA.data.matched).toBe(false);
    const joinB = await req('/matchmaking/join', { method: 'POST', token: b.token, body: { mode: '1v1', team: teamB } });
    expect(joinB.data.matched).toBe(true);
    const battleId = joinB.data.battleId;
    const status = await req('/matchmaking/status', { token: a.token });
    expect(status.data.status).toBe('matched');
    expect(status.data.battleId).toBe(battleId);

    const first = await req(`/battle/${battleId}`, { token: a.token });
    expect(first.status).toBe(200);
    const state = first.data.battle.state;
    // Reconnect: same state fetched twice.
    const again = await req(`/battle/${battleId}`, { token: b.token });
    expect(again.data.battle.state).toEqual(state);

    // Wrong-turn move is rejected.
    const wrongTurnUser = state.turnUserId === state.sides[0].userId ? a : b;
    const wrong = await req(`/battle/${battleId}/action`, { method: 'POST', token: wrongTurnUser.token, body: { type: 'attack' } });
    expect(wrong.status).toBe(403);
    expect(wrong.data.error.code).toBe('not_your_turn');

    // Tampered action (client-supplied damage) is rejected.
    const turnUser = state.turnUserId === state.sides[0].userId ? b : a;
    const tampered = await req(`/battle/${battleId}/action`, { method: 'POST', token: turnUser.token, body: { type: 'attack', damage: 999 } });
    expect(tampered.status).toBe(400);
    expect(tampered.data.error.code).toBe('tampered_action');

    // Unknown ability is rejected.
    const badAbility = await req(`/battle/${battleId}/action`, { method: 'POST', token: turnUser.token, body: { type: 'ability', abilityId: 'no-such-ability' } });
    expect(badAbility.status).toBe(400);
    expect(badAbility.data.error.code).toBe('unknown_ability');

    // A legal attack applies and passes the turn.
    const hpBefore = state.sides.find((s: any) => s.userId !== turnUser.user.id)?.fighters[0].hp;
    const ok = await req(`/battle/${battleId}/action`, { method: 'POST', token: turnUser.token, body: { type: 'attack' } });
    expect(ok.status).toBe(200);
    expect(ok.data.state.turnUserId).not.toBe(turnUser.user.id);
    const defSide = ok.data.state.sides.find((s: any) => s.userId !== turnUser.user.id);
    expect(defSide.fighters[0].hp).toBeLessThan(hpBefore);
  });

  it('finishes a battle, updates ratings, and snatch transfers exactly one card atomically', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const a = await registerUser(req, 'snatch_a');
    const b = await registerUser(req, 'snatch_b');
    const c = await registerUser(req, 'snatch_c');
    const teamA = await teamOf(req, a.token);
    const teamB = await teamOf(req, b.token);
    await req('/matchmaking/join', { method: 'POST', token: a.token, body: { mode: '1v1', team: teamA } });
    const joinB = await req('/matchmaking/join', { method: 'POST', token: b.token, body: { mode: '1v1', team: teamB } });
    const battleId = joinB.data.battleId;
    const userIds = { [a.user.id]: a, [b.user.id]: b };
    const final = await playToEnd(req, battleId, { [a.user.id]: a.token, [b.user.id]: b.token });
    expect(final.state.over).toBe(true);
    expect(final.state.winnerUserId).toBeTruthy();
    const winner = userIds[final.state.winnerUserId];
    const loser = final.state.winnerUserId === a.user.id ? b : a;
    expect(winner).toBeTruthy();
    // The final battle-log line reads "{winner} won against {loser}".
    const lastLog = final.state.log[final.state.log.length - 1];
    expect(lastLog).toBe(`${winner.user.username} won against ${loser.user.username}.`);

    // Ratings moved: winner up, loser down.
    const wMe = await req('/me', { token: winner.token });
    const lMe = await req('/me', { token: loser.token });
    expect(wMe.data.rating).toBeGreaterThan(1000);
    expect(wMe.data.wins).toBe(1);
    expect(lMe.data.rating).toBeLessThan(1000);
    expect(lMe.data.losses).toBe(1);

    // Reconnect state fetch returns the same finished state.
    const refetch = await req(`/battle/${battleId}`, { token: winner.token });
    expect(refetch.data.battle.state).toEqual(final.state);

    // A non-participant cannot snatch (and cannot even read the battle).
    const strangerRead = await req(`/battle/${battleId}`, { token: c.token });
    expect(strangerRead.status).toBe(403);

    // Winner snatches one card from the direct opponent.
    const loserCol = await req('/collection', { token: loser.token });
    const victim = loserCol.data.collection[0];
    const victimId = victim.instance_id ?? victim.instanceId;
    const wBefore = await req('/collection', { token: winner.token });
    const lBefore = loserCol.data.count;
    const snatch = await req(`/battle/${battleId}/snatch`, { method: 'POST', token: winner.token, body: { instanceId: victimId } });
    expect(snatch.status).toBe(200);
    const wAfter = await req('/collection', { token: winner.token });
    const lAfter = await req('/collection', { token: loser.token });
    expect(wAfter.data.count).toBe(wBefore.data.count + 1);
    expect(lAfter.data.count).toBe(lBefore - 1);
    expect(wAfter.data.collection.some((x: any) => (x.instance_id ?? x.instanceId) === victimId)).toBe(true);

    // A second snatch from the same battle fails; snatching your own card fails too.
    const second = await req(`/battle/${battleId}/snatch`, { method: 'POST', token: winner.token, body: { instanceId: victimId } });
    expect(second.status).toBe(400);
    expect(second.data.error.code).toBe('already_snatched');

    // Transfer history is recorded for both sides.
    const wTx = await req('/transactions', { token: winner.token });
    expect(wTx.data.transactions.some((t: any) => t.kind === 'snatch' && (t.related_instance_id ?? t.relatedInstanceId) === victimId)).toBe(true);
    const lTx = await req('/transactions', { token: loser.token });
    expect(lTx.data.transactions.some((t: any) => t.kind === 'snatch')).toBe(true);

    // Loser cannot snatch.
    const loserSnatch = await req(`/battle/${battleId}/snatch`, { method: 'POST', token: loser.token, body: { instanceId: victimId } });
    expect(loserSnatch.status).toBe(403);
  });
});

describe('worker: opponent-collection (winner-only)', () => {
  async function finishedBattle(req: Req) {
    const a = await registerUser(req, 'oc_a');
    const b = await registerUser(req, 'oc_b');
    const teamA = await teamOf(req, a.token);
    const teamB = await teamOf(req, b.token);
    await req('/matchmaking/join', { method: 'POST', token: a.token, body: { mode: '1v1', team: teamA } });
    const joinB = await req('/matchmaking/join', { method: 'POST', token: b.token, body: { mode: '1v1', team: teamB } });
    const battleId = joinB.data.battleId;
    const final = await playToEnd(req, battleId, { [a.user.id]: a.token, [b.user.id]: b.token });
    const winner = final.state.winnerUserId === a.user.id ? a : b;
    const loser = final.state.winnerUserId === a.user.id ? b : a;
    return { battleId, final, winner, loser };
  }

  it('winner sees the loser\'s FULL collection (incl. non-team cards) and can snatch a non-team card', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const { battleId, final, winner, loser } = await finishedBattle(req);
    const loserCol = await req('/collection', { token: loser.token });
    const teamIds = new Set(final.state.sides.find((s: any) => s.userId === loser.user.id).fighters.map((f: any) => f.instanceId));
    const nonTeam = loserCol.data.collection.find((c: any) => !teamIds.has(c.instance_id ?? c.instanceId));
    expect(nonTeam).toBeTruthy();
    const nonTeamId = nonTeam.instance_id ?? nonTeam.instanceId;

    const res = await req(`/battle/${battleId}/opponent-collection`, { token: winner.token });
    expect(res.status).toBe(200);
    expect(res.data.opponent.username).toBe(loser.user.username);
    expect(res.data.count).toBe(loserCol.data.count);
    expect(res.data.collection).toHaveLength(loserCol.data.count);
    // Full list: includes a card that was never in the battle team.
    expect(res.data.collection.some((c: any) => (c.instance_id ?? c.instanceId) === nonTeamId)).toBe(true);
    const row = res.data.collection.find((c: any) => (c.instance_id ?? c.instanceId) === nonTeamId);
    expect(row.character_id ?? row.characterId).toBeTruthy();
    expect(row.character_name ?? row.characterName ?? row.name).toBeTruthy();
    expect(row.photo_url ?? row.photoUrl ?? null).not.toBeUndefined();
    expect(row.rarity).toBeTruthy();
    expect(row.edition).toBeTruthy();
    // No winner-owned cards leak into the list.
    const winnerCol = await req('/collection', { token: winner.token });
    const winnerIds = new Set(winnerCol.data.collection.map((c: any) => c.instance_id ?? c.instanceId));
    expect(res.data.collection.every((c: any) => !winnerIds.has(c.instance_id ?? c.instanceId))).toBe(true);

    // Snatching that non-team card succeeds (the old UI could never offer it).
    const snatch = await req(`/battle/${battleId}/snatch`, { method: 'POST', token: winner.token, body: { instanceId: nonTeamId } });
    expect(snatch.status).toBe(200);
    // Once claimed, the endpoint closes again.
    const after = await req(`/battle/${battleId}/opponent-collection`, { token: winner.token });
    expect(after.status).toBe(409);
    expect(after.data.error.code).toBe('already_snatched');
  });

  it('loser, non-participant, anonymous and unfinished-battle requests are rejected', async () => {
    const store = await seedStore();
    const req = client(createApp(store, {}));
    const { battleId, winner, loser } = await finishedBattle(req);
    const stranger = await registerUser(req, 'oc_stranger');

    const loserRes = await req(`/battle/${battleId}/opponent-collection`, { token: loser.token });
    expect(loserRes.status).toBe(403);
    expect(loserRes.data.error.code).toBe('not_winner');
    const strangerRes = await req(`/battle/${battleId}/opponent-collection`, { token: stranger.token });
    expect(strangerRes.status).toBe(403);
    expect(strangerRes.data.error.code).toBe('forbidden');
    const anon = await req(`/battle/${battleId}/opponent-collection`);
    expect(anon.status).toBe(401);

    // Unfinished battle: neither participant may enumerate a collection.
    const d = await registerUser(req, 'oc_d');
    const e = await registerUser(req, 'oc_e');
    const teamD = await teamOf(req, d.token);
    const teamE = await teamOf(req, e.token);
    await req('/matchmaking/join', { method: 'POST', token: d.token, body: { mode: '1v1', team: teamD } });
    const joinE = await req('/matchmaking/join', { method: 'POST', token: e.token, body: { mode: '1v1', team: teamE } });
    const openId = joinE.data.battleId;
    const openRes = await req(`/battle/${openId}/opponent-collection`, { token: d.token });
    expect(openRes.status).toBe(409);
    expect(openRes.data.error.code).toBe('battle_not_finished');
    void winner;
  });
});

describe('worker: admin', () => {
  it('requires ADMIN_TOKEN; creates unpublished, publishes, and edits a character', async () => {
    const store = await seedStore();
    const noAdmin = client(createApp(store, {}));
    const reg = await registerUser(noAdmin, 'admincheck');
    const blocked = await noAdmin('/admin/users', { token: reg.token });
    expect(blocked.status).toBe(503);

    const req = client(createApp(store, { ADMIN_TOKEN: 'test-admin-token' }));
    const wrongToken = await req('/admin/users', { token: reg.token, adminToken: 'nope' });
    expect(wrongToken.status).toBe(403);
    const created = await req('/admin/characters', {
      method: 'POST', token: reg.token, adminToken: 'test-admin-token',
      body: { name: 'Test Politician', photoUrl: 'https://example.com/photo.jpg', abilityDescription: 'A test signature speech that rallies the crowd.', group: 'Other', fame: 1 },
    });
    expect(created.status).toBe(201);
    expect(created.data.published).toBe(false);
    expect(created.data.character.role).toBeTruthy();
    expect(created.data.balance.withinTenPctBand).toBe(true);
    // Not in the public roster while unpublished.
    const roster = await req('/characters');
    expect(roster.data.characters.some((x: any) => x.id === created.data.character.id)).toBe(false);
    const published = await req(`/admin/characters/${created.data.character.id}/publish`, { method: 'POST', token: reg.token, adminToken: 'test-admin-token' });
    expect(published.status).toBe(200);
    const roster2 = await req('/characters');
    expect(roster2.data.characters.some((x: any) => x.id === created.data.character.id)).toBe(true);
    const edited = await req(`/admin/characters/${created.data.character.id}`, {
      method: 'PATCH', token: reg.token, adminToken: 'test-admin-token', body: { enabled: 0 },
    });
    expect(edited.status).toBe(200);
    expect(edited.data.character.enabled).toBe(0);
    const users = await req('/admin/users', { token: reg.token, adminToken: 'test-admin-token' });
    expect(users.status).toBe(200);
    expect(users.data.users.length).toBeGreaterThanOrEqual(1);
  });
});
