/**
 * Khela Hobe TCG API — HTTP router.
 * createApp(store, env) -> fetch handler. The store is the only persistence
 * seam: D1Store in production, MemoryStore in tests.
 */
import {
  BATTLE_RULES, DECK_RULES, ECONOMY, MISSIONS, PACKS, RANKED_START_RATING, ALLOWED_ORIGINS,
} from './config.js';
import { authenticate, hashPassword, isAdmin, newSession, verifyPassword } from './auth.js';
import { balanceReport, buildCharacter } from './generator.js';
import {
  applyBattleAction, battleCoinsGranted, createBattleState, eloAfter,
  makeFighter, rollEquipment, rollPack, rollStarterPack,
} from './game.js';
import { err, json, nowIso, secureInt, todayKey, uid } from './util.js';

const USERNAME_RE = /^[a-zA-Z0-9_]{3,20}$/;

export function createApp(store, env = {}) {
  const corsHeaders = (request) => {
    const origin = request.headers.get('origin') ?? '';
    return ALLOWED_ORIGINS.includes(origin) ? { 'access-control-allow-origin': origin, 'access-control-allow-methods': 'GET, POST, PATCH, OPTIONS', 'access-control-allow-headers': 'content-type, authorization, x-admin-token', 'access-control-max-age': '86400' } : {};
  };
  const reply = (request, res) => {
    const h = corsHeaders(request);
    const out = new Response(res.body, res);
    for (const [k, v] of Object.entries(h)) out.headers.set(k, v);
    return out;
  };

  async function body(request) {
    try {
      const text = await request.text();
      if (!text) return {};
      return JSON.parse(text);
    } catch {
      return null;
    }
  }

  async function requireAuth(request) {
    const user = await authenticate(request, store);
    if (!user) return null;
    return user;
  }

  function publicUser(u) {
    return { id: u.id, username: u.username, coins: u.coins, loginStreak: u.login_streak ?? 0, createdAt: u.created_at };
  }

  async function collectionSize(userId) {
    return (await store.listInstancesByOwner(userId)).length;
  }

  async function ensureMissions(userId) {
    const today = todayKey();
    const existing = await store.getMissions(userId, today);
    const have = new Set(existing.map((m) => m.mission_id ?? m.missionId));
    for (const def of MISSIONS) {
      if (!have.has(def.id)) {
        await store.upsertMission({ userId, missionId: def.id, progress: 0, target: def.target, claimed: false, period: def.period, date: today });
      }
    }
    const rows = await store.getMissions(userId, today);
    return rows.map((r) => {
      const def = MISSIONS.find((d) => d.id === (r.mission_id ?? r.missionId));
      return {
        missionId: r.mission_id ?? r.missionId, progress: r.progress, target: r.target,
        claimed: Boolean(r.claimed), period: r.period, date: r.date,
        label: def?.label ?? '', reward: def?.reward ?? 0,
      };
    });
  }

  async function bumpMission(userId, missionId, amount = 1) {
    const today = todayKey();
    await ensureMissions(userId);
    const rows = await store.getMissions(userId, today);
    const row = rows.find((r) => (r.mission_id ?? r.missionId) === missionId);
    if (!row) return;
    const progress = Math.min(row.target, (row.progress ?? 0) + amount);
    await store.upsertMission({ userId, missionId, progress, target: row.target, claimed: Boolean(row.claimed), period: row.period, date: today });
  }

  async function grantStarter(userId) {
    const characters = await store.listCharacters(true);
    const pack = rollStarterPack(characters);
    const instances = [...pack];
    // Starter deck: 4 fame-3, 10 fame-2, 6 fame-1, shuffled (mirrors persistence.grantStarter).
    const shuffled = [...characters];
    for (let i = shuffled.length - 1; i > 0; i--) {
      const j = secureInt(i + 1);
      [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
    }
    const deckCardIds = [
      ...shuffled.filter((c) => c.fame === 3).slice(0, 4),
      ...shuffled.filter((c) => c.fame === 2).slice(0, 10),
      ...shuffled.filter((c) => c.fame === 1).slice(0, 6),
    ].map((c) => c.id);
    const now = nowIso();
    const deckInstances = [];
    for (const cardId of deckCardIds) {
      const reusable = instances.find((c) => c.characterId === cardId && !deckInstances.includes(c.instanceId));
      if (reusable) {
        deckInstances.push(reusable.instanceId);
      } else {
        const ch = characters.find((c) => c.id === cardId);
        const inst = { instanceId: uid('card'), characterId: cardId, rarity: ch?.rarity ?? 'Common', edition: 'Standard', acquiredAt: now, acquiredVia: 'starter' };
        instances.push(inst);
        deckInstances.push(inst.instanceId);
      }
    }
    const withOwner = instances.map((i) => ({ ...i, ownerUserId: userId }));
    await store.createInstances(withOwner);
    const deck = { deckId: uid('deck'), userId, name: 'Starter Deck', cards: deckInstances, isStarter: true };
    await store.createDeck(deck);
    await store.addTransaction({ txId: uid('tx'), userId, kind: 'starter', amount: 0, note: 'Starter pack + starter deck', at: now });
    return { cards: withOwner, deck };
  }

  /** Apply win/loss consequences once when a battle finishes. */
  async function finishBattle(battle) {
    const state = battle.state;
    const winnerId = state.winnerUserId;
    if (!winnerId) return;
    const loserId = state.sides.find((s) => s.userId !== winnerId)?.userId;
    const today = todayKey();
    const now = nowIso();
    for (const side of state.sides) {
      const won = side.userId === winnerId;
      const opp = state.sides.find((s) => s.userId !== side.userId);
      const myRating = (await store.getRating(side.userId, '1v1')) ?? { rating: RANKED_START_RATING, wins: 0, losses: 0 };
      const oppRating = (await store.getRating(opp.userId, '1v1')) ?? { rating: RANKED_START_RATING, wins: 0, losses: 0 };
      const newRating = eloAfter(myRating.rating, oppRating.rating, won);
      await store.upsertRating(side.userId, '1v1', newRating, myRating.wins + (won ? 1 : 0), myRating.losses + (won ? 0 : 1));
      const earnedToday = await store.sumLedger(side.userId, today, 'battle');
      const granted = battleCoinsGranted(won, earnedToday);
      if (granted > 0) {
        const user = await store.getUserById(side.userId);
        await store.updateUser(side.userId, { coins: (user?.coins ?? 0) + granted });
        await store.addLedger({ userId: side.userId, date: today, source: 'battle', amount: granted, createdAt: now });
        await store.addTransaction({ txId: uid('tx'), userId: side.userId, kind: 'battle', amount: granted, note: won ? 'Ranked battle win' : 'Ranked battle played', at: now });
      }
      if (won) {
        await bumpMission(side.userId, 'winBattle', 1);
        await bumpMission(side.userId, 'winTwoBattles', 1);
      }
    }
    await store.updateBattle(battle.battle_id, {
      status: 'finished', winner_user_id: winnerId, finished_at: now, state,
    });
    void loserId;
  }

  async function fightersForTeam(userId, username, teamInstanceIds) {
    const fighters = [];
    for (const instanceId of teamInstanceIds) {
      const inst = await store.getInstance(instanceId);
      if (!inst) throw new Error('team_instance_missing');
      const owner = inst.owner_user_id ?? inst.ownerUserId;
      if (owner !== userId) throw new Error('team_not_owned');
      const ch = await store.getCharacter(inst.character_id ?? inst.characterId);
      if (!ch) throw new Error('team_character_missing');
      const abilities = (await store.listAbilities(ch.id)).map((a) => ({
        ...a, ability_kind: a.ability_kind, kind: a.kind,
      }));
      fighters.push(makeFighter(ch, instanceId, abilities));
    }
    return { userId, username, fighters };
  }

  const ACTION_ERROR_STATUS = {
    not_your_turn: 403, battle_over: 409, tampered_action: 400,
    not_a_participant: 403, silenced: 400, not_enough_energy: 400,
    unknown_ability: 400, ability_required: 400, invalid_switch_target: 400,
    already_active: 400, switch_target_fainted: 400, no_equipment: 400,
    unknown_action: 400,
  };

  async function handle(request) {
    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const method = request.method.toUpperCase();
    if (method === 'OPTIONS') return reply(request, new Response(null, { status: 204 }));

    /* ---------------- public ---------------- */
    if (path === '/' && method === 'GET') return reply(request, json({ ok: true, service: 'khela-hobe-tcg-api', version: '1.0.0' }));
    if (path === '/health' && method === 'GET') return reply(request, json({ ok: true }));
    if (path === '/packs' && method === 'GET') {
      return reply(request, json({ packs: Object.values(PACKS).map((p) => ({ id: p.id, name: p.name, price: p.price, cardsPerPack: p.cardsPerPack, rates: p.rates, guarantee: p.guarantee })) }));
    }
    if (path === '/characters' && method === 'GET') {
      const chars = await store.listCharacters(true);
      const out = [];
      for (const c of chars) out.push({ ...c, abilities: await store.listAbilities(c.id) });
      return reply(request, json({ characters: out }));
    }
    if (path === '/rankings' && method === 'GET') {
      const mode = url.searchParams.get('mode') ?? '1v1';
      const limit = Math.min(100, Math.max(1, Number(url.searchParams.get('limit') ?? 50) || 50));
      const rows = await store.listTopRatings(mode, limit);
      return reply(request, json({ mode, rankings: rows.map((r, i) => ({ rank: i + 1, username: r.username, userId: r.user_id, rating: r.rating, wins: r.wins, losses: r.losses })) }));
    }
    if (path.startsWith('/profile/') && method === 'GET') {
      const username = decodeURIComponent(path.slice('/profile/'.length));
      const user = await store.getUserByUsername(username);
      if (!user) return reply(request, err('user_not_found', 'No such user.', 404));
      const rating = (await store.getRating(user.id, '1v1')) ?? { rating: RANKED_START_RATING, wins: 0, losses: 0 };
      const battles = (await store.listBattlesByUser(user.id, 10)).map((b) => {
        const opp = (b.players ?? []).find((p) => p.userId !== user.id);
        return { battleId: b.battle_id, mode: b.mode, opponent: opp?.username ?? null, result: b.winner_user_id === user.id ? 'win' : b.status === 'finished' ? 'loss' : b.status, playedAt: b.created_at };
      });
      return reply(request, json({
        username: user.username, collectionSize: await collectionSize(user.id),
        rating: rating.rating, wins: rating.wins, losses: rating.losses,
        winRate: rating.wins + rating.losses > 0 ? Math.round((rating.wins / (rating.wins + rating.losses)) * 1000) / 10 : null,
        battles,
      }));
    }

    /* ---------------- auth ---------------- */
    if (path === '/auth/register' && method === 'POST') {
      const b = await body(request);
      if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
      const username = String(b.username ?? '').trim();
      const password = String(b.password ?? '');
      if (!USERNAME_RE.test(username)) return reply(request, err('invalid_username', 'Username must be 3-20 letters, numbers or underscores.', 400));
      if (password.length < 8) return reply(request, err('weak_password', 'Password must be at least 8 characters.', 400));
      if (await store.getUserByUsername(username)) return reply(request, err('username_taken', 'That username is already taken.', 409));
      const { hash, salt } = await hashPassword(password);
      const session = await newSession();
      const user = {
        id: uid('user'), username, password_hash: hash, salt,
        session_token_hash: session.tokenHash, session_expires_at: session.expiresAt,
        coins: ECONOMY.startingCoins, login_streak: 0, last_login_date: null,
        created_at: nowIso(), last_login: nowIso(),
      };
      await store.createUser(user);
      const starter = await grantStarter(user.id);
      return reply(request, json({ user: publicUser(user), token: session.token, starter: { cards: starter.cards, deckId: starter.deck.deckId } }, 201));
    }
    if (path === '/auth/login' && method === 'POST') {
      const b = await body(request);
      if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
      const user = await store.getUserByUsername(String(b.username ?? ''));
      if (!user) return reply(request, err('invalid_credentials', 'Wrong username or password.', 401));
      if (!(await verifyPassword(String(b.password ?? ''), user.salt, user.password_hash))) {
        return reply(request, err('invalid_credentials', 'Wrong username or password.', 401));
      }
      const session = await newSession();
      await store.updateUser(user.id, { session_token_hash: session.tokenHash, session_expires_at: session.expiresAt, last_login: nowIso() });
      const fresh = await store.getUserById(user.id);
      return reply(request, json({ user: publicUser(fresh), token: session.token }));
    }
    if (path === '/auth/logout' && method === 'POST') {
      const user = await requireAuth(request);
      if (!user) return reply(request, err('unauthorized', 'Missing or invalid session token.', 401));
      await store.updateUser(user.id, { session_token_hash: null, session_expires_at: null });
      return reply(request, json({ ok: true }));
    }
    if (path === '/me' && method === 'GET') {
      const user = await requireAuth(request);
      if (!user) return reply(request, err('unauthorized', 'Missing or invalid session token.', 401));
      const rating = (await store.getRating(user.id, '1v1')) ?? { rating: RANKED_START_RATING, wins: 0, losses: 0 };
      return reply(request, json({ user: publicUser(user), collectionSize: await collectionSize(user.id), rating: rating.rating, wins: rating.wins, losses: rating.losses }));
    }

    /* ---------------- authed routes ---------------- */
    const user = await requireAuth(request);
    if (!user) {
      // Public routes above already returned; anything left needs auth.
      if (['/packs/open', '/collection', '/decks', '/matchmaking/join', '/matchmaking/leave', '/matchmaking/status', '/missions', '/missions/claim', '/daily-login', '/transactions'].includes(path) || path.startsWith('/battle/')) {
        return reply(request, err('unauthorized', 'Missing or invalid session token.', 401));
      }
      if (path.startsWith('/admin/')) return reply(request, err('unauthorized', 'Missing or invalid session token.', 401));
      return reply(request, err('not_found', 'Unknown route.', 404));
    }

    if (path === '/packs/open' && method === 'POST') {
      const b = await body(request);
      if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
      const packType = String(b.packType ?? '');
      const def = PACKS[packType];
      if (!def) return reply(request, err('unknown_pack', `Unknown pack type: ${packType}.`, 400));
      let ratesOverride = null;
      if (packType === 'event') {
        const active = await store.listActiveEvents(nowIso());
        if (active.length === 0) return reply(request, err('event_not_active', 'No special event pack is active right now.', 400));
        ratesOverride = active[0].rates ?? null;
      }
      const fresh = await store.getUserById(user.id);
      if ((fresh.coins ?? 0) < def.price) return reply(request, err('insufficient_coins', `This pack costs ${def.price} coins.`, 400));
      const characters = await store.listCharacters(true);
      const byRarity = new Map();
      for (const c of characters) {
        if (!byRarity.has(c.rarity)) byRarity.set(c.rarity, []);
        byRarity.get(c.rarity).push(c);
      }
      const rolled = rollPack(packType, byRarity, undefined, ratesOverride);
      let refunds = 0;
      for (const card of rolled) {
        const owned = await store.countByOwnerAndCard(user.id, card.characterId);
        if (owned >= 3) refunds += ECONOMY.duplicateRefund;
      }
      const instances = rolled.map((c) => ({ ...c, ownerUserId: user.id }));
      await store.createInstances(instances);
      const newCoins = (fresh.coins ?? 0) - def.price + refunds;
      await store.updateUser(user.id, { coins: newCoins });
      const now = nowIso();
      await store.addTransaction({ txId: uid('tx'), userId: user.id, kind: 'pack', amount: -def.price, note: `Opened a ${def.name}`, at: now });
      if (refunds > 0) await store.addTransaction({ txId: uid('tx'), userId: user.id, kind: 'refund', amount: refunds, note: `Duplicate refund (${refunds / ECONOMY.duplicateRefund} cards)`, at: now });
      await bumpMission(user.id, 'openPack', 1);
      const named = instances.map((i) => ({ ...i, name: characters.find((c) => c.id === i.characterId)?.name ?? i.characterId }));
      return reply(request, json({ pack: packType, cards: named, coins: newCoins, refunds, price: def.price }));
    }

    if (path === '/collection' && method === 'GET') {
      const instances = await store.listInstancesByOwner(user.id);
      return reply(request, json({ collection: instances, count: instances.length }));
    }

    if (path === '/decks' && method === 'GET') {
      return reply(request, json({ decks: await store.listDecksByUser(user.id) }));
    }
    if (path === '/decks' && method === 'POST') {
      const b = await body(request);
      if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
      const name = String(b.name ?? 'My Deck').slice(0, 60);
      const cards = Array.isArray(b.cards) ? b.cards : [];
      const errors = [];
      if (cards.length !== DECK_RULES.deckSize) errors.push(`Deck must have exactly ${DECK_RULES.deckSize} cards (has ${cards.length}).`);
      const owned = await store.listInstancesByOwner(user.id);
      const ownedIds = new Set(owned.map((c) => c.instance_id ?? c.instanceId));
      const byCard = new Map();
      for (const id of cards) {
        const inst = owned.find((c) => (c.instance_id ?? c.instanceId) === id);
        if (!inst) errors.push(`Card instance ${id} is not owned.`);
        else byCard.set(inst.character_id ?? inst.characterId, (byCard.get(inst.character_id ?? inst.characterId) ?? 0) + 1);
      }
      for (const [cardId, count] of byCard) {
        if (count > DECK_RULES.maxCopiesPerCard) errors.push(`Too many copies of ${cardId}: ${count} (max ${DECK_RULES.maxCopiesPerCard}).`);
      }
      if (errors.length) return reply(request, err('invalid_deck', errors.join(' '), 400));
      const deck = { deckId: uid('deck'), userId: user.id, name, cards, isStarter: false };
      await store.createDeck(deck);
      return reply(request, json({ deck }, 201));
    }

    if (path === '/transactions' && method === 'GET') {
      return reply(request, json({ transactions: await store.listTransactions(user.id, 50) }));
    }

    if (path === '/daily-login' && method === 'POST') {
      const today = todayKey();
      const fresh = await store.getUserById(user.id);
      if (fresh.last_login_date === today) {
        return reply(request, json({ alreadyClaimed: true, granted: 0, streak: fresh.login_streak ?? 0, coins: fresh.coins }));
      }
      const yesterday = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
      const streak = fresh.last_login_date === yesterday ? (fresh.login_streak ?? 0) + 1 : 1;
      const granted = ECONOMY.dailyLoginCoins + Math.min(50, (streak - 1) * 10);
      await store.updateUser(user.id, { coins: (fresh.coins ?? 0) + granted, last_login_date: today, login_streak: streak });
      await store.addTransaction({ txId: uid('tx'), userId: user.id, kind: 'login', amount: granted, note: `Daily login (streak ${streak})`, at: nowIso() });
      return reply(request, json({ alreadyClaimed: false, granted, streak, coins: (fresh.coins ?? 0) + granted }));
    }

    if (path === '/missions' && method === 'GET') {
      return reply(request, json({ missions: await ensureMissions(user.id) }));
    }
    if (path === '/missions/claim' && method === 'POST') {
      const b = await body(request);
      if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
      const def = MISSIONS.find((m) => m.id === b.missionId);
      if (!def) return reply(request, err('unknown_mission', 'Unknown mission.', 400));
      const missions = await ensureMissions(user.id);
      const m = missions.find((x) => x.missionId === def.id);
      if (m.claimed) return reply(request, err('already_claimed', 'Mission already claimed.', 400));
      if (m.progress < m.target) return reply(request, err('mission_incomplete', 'Mission not complete yet.', 400));
      const today = todayKey();
      const earned = await store.sumLedger(user.id, today, 'mission');
      const granted = Math.min(def.reward, Math.max(0, ECONOMY.dailyMissionCoinCap - earned));
      const fresh = await store.getUserById(user.id);
      await store.updateUser(user.id, { coins: (fresh.coins ?? 0) + granted });
      if (granted > 0) await store.addLedger({ userId: user.id, date: today, source: 'mission', amount: granted });
      await store.addTransaction({ txId: uid('tx'), userId: user.id, kind: 'mission', amount: granted, note: `Mission: ${def.label}`, at: nowIso() });
      await store.upsertMission({ userId: user.id, missionId: def.id, progress: m.progress, target: m.target, claimed: true, period: def.period, date: today });
      return reply(request, json({ granted, coins: (fresh.coins ?? 0) + granted, missionId: def.id }));
    }

    /* ---------------- matchmaking ---------------- */
    if (path === '/matchmaking/join' && method === 'POST') {
      const b = await body(request);
      if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
      const mode = String(b.mode ?? '1v1');
      if (mode !== '1v1') return reply(request, err('unsupported_mode', 'Only 1v1 matchmaking is live; 2v2/4v4 are planned.', 400));
      const team = Array.isArray(b.team) ? b.team : [];
      if (team.length !== BATTLE_RULES.normalTeamSize) return reply(request, err('invalid_team', `A 1v1 team needs exactly ${BATTLE_RULES.normalTeamSize} card instances.`, 400));
      if (new Set(team).size !== team.length) return reply(request, err('invalid_team', 'Team card instances must be distinct.', 400));
      const owned = await store.listInstancesByOwner(user.id);
      const ownedIds = new Set(owned.map((c) => c.instance_id ?? c.instanceId));
      for (const id of team) if (!ownedIds.has(id)) return reply(request, err('invalid_team', `Card instance ${id} is not owned.`, 400));
      const teamChars = team.map((id) => (owned.find((c) => (c.instance_id ?? c.instanceId) === id)?.character_id ?? owned.find((c) => (c.instance_id ?? c.instanceId) === id)?.characterId));
      if (new Set(teamChars).size !== team.length) return reply(request, err('invalid_team', 'Team characters must be distinct.', 400));
      const existing = await store.getQueueEntry(user.id);
      if (existing) return reply(request, json({ matched: false, status: 'waiting', joinedAt: existing.joinedAt ?? existing.joined_at }));
      const rating = (await store.getRating(user.id, '1v1'))?.rating ?? RANKED_START_RATING;
      const now = new Date();
      // Find the longest-waiting opponent within a range that widens with their wait.
      let opponent = null;
      for (const maxDiff of [100, 300, 500]) {
        opponent = await store.findOpponent('1v1', rating, user.id, maxDiff);
        if (opponent) {
          const joinedAt = new Date(opponent.joinedAt ?? opponent.joined_at ?? nowIso());
          const waitedMin = (now - joinedAt) / 60000;
          const allowed = waitedMin >= 5 ? 500 : waitedMin >= 2 ? 300 : 100;
          if (Math.abs(opponent.rating - rating) <= allowed) break;
          opponent = null;
        }
      }
      if (opponent) {
        const oppUser = await store.getUserById(opponent.userId ?? opponent.user_id);
        const myTeam = await fightersForTeam(user.id, user.username, team);
        const oppTeamIds = opponent.team;
        const oppTeam = await fightersForTeam(oppUser.id, oppUser.username, oppTeamIds);
        const battleId = uid('battle');
        const state = createBattleState(battleId, [myTeam, oppTeam]);
        await store.createBattle({
          battleId, mode: '1v1',
          players: [{ userId: user.id, username: user.username }, { userId: oppUser.id, username: oppUser.username }],
          winnerUserId: null, state, status: 'active', ranked: true, createdAt: nowIso(),
        });
        await store.dequeue(oppUser.id);
        return reply(request, json({ matched: true, battleId, opponent: oppUser.username }));
      }
      await store.enqueue({ userId: user.id, mode: '1v1', rating, team, joinedAt: nowIso() });
      return reply(request, json({ matched: false, status: 'waiting' }));
    }
    if (path === '/matchmaking/leave' && method === 'POST') {
      await store.dequeue(user.id);
      return reply(request, json({ ok: true, status: 'idle' }));
    }
    if (path === '/matchmaking/status' && method === 'GET') {
      const entry = await store.getQueueEntry(user.id);
      if (entry) return reply(request, json({ status: 'waiting', joinedAt: entry.joinedAt ?? entry.joined_at }));
      const active = (await store.listBattlesByUser(user.id, 5)).find((b) => b.status === 'active');
      if (active) return reply(request, json({ status: 'matched', battleId: active.battle_id }));
      return reply(request, json({ status: 'idle' }));
    }

    /* ---------------- battles ---------------- */
    const battleMatch = path.match(/^\/battle\/([^/]+)(\/(action|snatch|opponent-collection))?$/);
    if (battleMatch) {
      const battleId = decodeURIComponent(battleMatch[1]);
      const sub = battleMatch[3] ?? null;
      const battle = await store.getBattle(battleId);
      if (!battle) return reply(request, err('battle_not_found', 'No such battle.', 404));
      const isParticipant = (battle.players ?? []).some((p) => p.userId === user.id);
      if (!isParticipant) return reply(request, err('forbidden', 'You are not a participant in this battle.', 403));

      if (!sub && method === 'GET') {
        return reply(request, json({
          battle: {
            battleId: battle.battle_id, mode: battle.mode, players: battle.players,
            status: battle.status, winnerUserId: battle.winner_user_id,
            state: battle.state, createdAt: battle.created_at, finishedAt: battle.finished_at,
          },
        }));
      }
      if (sub === 'action' && method === 'POST') {
        if (battle.status === 'finished') return reply(request, err('battle_over', 'This battle is finished.', 409));
        const b = await body(request);
        if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
        const state = battle.state;
        try {
          applyBattleAction(state, user.id, b);
        } catch (e) {
          const code = String(e.message);
          return reply(request, err(code, `Illegal action: ${code}.`, ACTION_ERROR_STATUS[code] ?? 400));
        }
        if (state.over) {
          await store.updateBattle(battleId, { state });
          const refreshed = await store.getBattle(battleId);
          await finishBattle(refreshed);
          const done = await store.getBattle(battleId);
          return reply(request, json({ state: done.state, over: true, winnerUserId: done.state.winnerUserId, status: 'finished' }));
        }
        await store.updateBattle(battleId, { state });
        return reply(request, json({ state, over: false, winnerUserId: null, status: 'active' }));
      }
      if (sub === 'opponent-collection' && method === 'GET') {
        // Winner-only enumeration of the direct opponent's FULL collection,
        // so the winner can snatch ANY eligible card (not just battle-team
        // cards). Same gate as POST /snatch, minus the transfer: the
        // battle must be finished and ranked, the caller must be the
        // winner, and the snatch must not have been claimed yet. Anything
        // else is rejected — a collection is never exposed outside this
        // exact situation.
        if (battle.status !== 'finished') return reply(request, err('battle_not_finished', 'The battle is not finished yet.', 409));
        const state = battle.state;
        if (battle.ranked === false) return reply(request, err('not_ranked', 'Snatching is only possible after a ranked win.', 403));
        if (state.winnerUserId !== user.id) return reply(request, err('not_winner', 'Only the winner can see the opponent collection.', 403));
        if (state.snatched?.[user.id]) return reply(request, err('already_snatched', 'You already snatched a card from this battle.', 409));
        const opponent = (battle.players ?? []).find((p) => p.userId !== user.id);
        if (!opponent) return reply(request, err('not_found', 'No opponent in this battle.', 404));
        const collection = await store.listInstancesByOwner(opponent.userId);
        return reply(request, json({
          opponent: { userId: opponent.userId, username: opponent.username },
          collection,
          count: collection.length,
        }));
      }
      if (sub === 'snatch' && method === 'POST') {
        const b = await body(request);
        if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
        if (battle.status !== 'finished') return reply(request, err('battle_not_finished', 'Snatching is only possible after a ranked win.', 400));
        const state = battle.state;
        if (state.winnerUserId !== user.id) return reply(request, err('not_winner', 'Only the winner can snatch a card.', 403));
        if (state.snatched?.[user.id]) return reply(request, err('already_snatched', 'You already snatched a card from this battle.', 400));
        const instanceId = String(b.instanceId ?? '');
        const inst = await store.getInstance(instanceId);
        if (!inst) return reply(request, err('instance_not_found', 'No such card instance.', 404));
        const opponent = (battle.players ?? []).find((p) => p.userId !== user.id);
        const owner = inst.owner_user_id ?? inst.ownerUserId;
        if (!opponent || owner !== opponent.userId) {
          return reply(request, err('not_opponent_card', 'You can only snatch a card from your direct opponent.', 403));
        }
        state.snatched = { ...(state.snatched ?? {}), [user.id]: instanceId };
        try {
          await store.recordSnatch({ battleId, instanceId, winnerId: user.id, loserId: opponent.userId, state });
        } catch (e) {
          return reply(request, err('snatch_failed', String(e.message), 400));
        }
        return reply(request, json({ ok: true, snatched: { instanceId, characterId: inst.character_id ?? inst.characterId } }));
      }
      return reply(request, err('not_found', 'Unknown battle route.', 404));
    }

    /* ---------------- admin ---------------- */
    if (path.startsWith('/admin/')) {
      if (!env.ADMIN_TOKEN) return reply(request, err('admin_not_configured', 'ADMIN_TOKEN is not set on the Worker. Set it in the Cloudflare dashboard (Settings → Variables → Secrets).', 503));
      if (!isAdmin(request, env)) return reply(request, err('admin_forbidden', 'Admin token required (x-admin-token header).', 403));

      if (path === '/admin/characters' && method === 'POST') {
        const b = await body(request);
        if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
        const name = String(b.name ?? '').trim();
        if (!name) return reply(request, err('invalid_character', 'name is required.', 400));
        if (!b.abilityDescription) return reply(request, err('invalid_character', 'abilityDescription is required.', 400));
        const slug = String(b.id ?? '').trim() || name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
        if (await store.getCharacter(slug)) return reply(request, err('character_exists', `A character with id ${slug} already exists.`, 409));
        const { character, abilities, upgrade } = buildCharacter(
          { id: slug, name, group: b.group ?? 'Other', fame: Number(b.fame ?? 1), bio: b.bio ?? '', photoUrl: b.photoUrl ?? null },
          { name: b.abilityName, description: b.abilityDescription, kind: b.abilityKind, cost: b.abilityCost, power: b.abilityPower },
        );
        await store.createCharacter(character, abilities);
        const roster = await store.listCharacters(true);
        const report = balanceReport(character, roster);
        return reply(request, json({ character: { ...character, upgrade }, abilities, balance: report, published: false, note: 'Unpublished — not in the roster until POST /admin/characters/:id/publish.' }, 201));
      }
      const pubMatch = path.match(/^\/admin\/characters\/([^/]+)\/publish$/);
      if (pubMatch && method === 'POST') {
        const ch = await store.getCharacter(decodeURIComponent(pubMatch[1]));
        if (!ch) return reply(request, err('character_not_found', 'No such character.', 404));
        await store.updateCharacter(ch.id, { published: 1, enabled: 1 });
        return reply(request, json({ character: { ...(await store.getCharacter(ch.id)), published: true } }));
      }
      const charMatch = path.match(/^\/admin\/characters\/([^/]+)$/);
      if (charMatch && method === 'PATCH') {
        const ch = await store.getCharacter(decodeURIComponent(charMatch[1]));
        if (!ch) return reply(request, err('character_not_found', 'No such character.', 404));
        const b = await body(request);
        if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
        const allowed = ['name', 'photo_url', 'role', 'rarity', 'hp', 'attack', 'defence', 'speed', 'energy', 'fame', 'group', 'bio', 'enabled', 'published'];
        const patch = {};
        for (const k of allowed) if (b[k] !== undefined) patch[k] = b[k];
        if (Object.keys(patch).length === 0) return reply(request, err('invalid_character', 'Nothing to update.', 400));
        await store.updateCharacter(ch.id, patch);
        return reply(request, json({ character: await store.getCharacter(ch.id) }));
      }
      if (path === '/admin/users' && method === 'GET') return reply(request, json({ users: await store.listUsers(100) }));
      if (path === '/admin/battles' && method === 'GET') return reply(request, json({ battles: await store.listBattles(50) }));
      if (path === '/admin/transfers' && method === 'GET') return reply(request, json({ transfers: await store.listTransactionsByKind('snatch', 100) }));
      if (path === '/admin/events' && method === 'POST') {
        const b = await body(request);
        if (b === null) return reply(request, err('invalid_json', 'Body must be JSON.', 400));
        if (!b.name || !b.startsAt || !b.endsAt) return reply(request, err('invalid_event', 'name, startsAt and endsAt are required.', 400));
        const ev = await store.createEvent({ id: uid('event'), name: b.name, packType: b.packType ?? 'event', rates: b.rates ?? null, startsAt: b.startsAt, endsAt: b.endsAt });
        return reply(request, json({ event: ev }, 201));
      }
      return reply(request, err('not_found', 'Unknown admin route.', 404));
    }

    return reply(request, err('not_found', 'Unknown route.', 404));
  }

  return async (request) => {
    try {
      return await handle(request);
    } catch (e) {
      console.error('tcg-api error', e);
      return reply(request, err('internal_error', 'Internal server error.', 500));
    }
  };
}
