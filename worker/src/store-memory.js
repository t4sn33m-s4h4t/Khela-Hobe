/**
 * In-memory implementation of the store interface (used by tests only).
 * Mirrors D1Store method-for-method so the app logic is tested, not SQL.
 * Seeded from the same generated data via seedMemory(store).
 */
import { uid } from './util.js';

function clone(x) {
  return x === undefined ? x : JSON.parse(JSON.stringify(x));
}

export class MemoryStore {
  constructor() {
    this.users = new Map();
    this.characters = new Map();
    this.abilities = new Map(); // characterId -> []
    this.instances = new Map();
    this.inventories = new Map(); // `${userId}:${characterId}` -> count
    this.decks = new Map();
    this.battles = new Map();
    this.queue = new Map();
    this.ratings = new Map(); // `${userId}:${mode}`
    this.transactions = [];
    this.currency = [];
    this.missions = new Map(); // `${userId}:${missionId}:${date}`
    this.equipment = [];
    this.events = new Map();
  }

  async createUser(u) { this.users.set(u.id, clone(u)); return clone(u); }
  async getUserByUsername(username) {
    for (const u of this.users.values()) if (u.username.toLowerCase() === username.toLowerCase()) return clone(u);
    return null;
  }
  async getUserById(id) { return clone(this.users.get(id)) ?? null; }
  async getUserBySessionHash(hash) {
    for (const u of this.users.values()) if (u.session_token_hash === hash) return clone(u);
    return null;
  }
  async updateUser(id, fields) { const u = this.users.get(id); if (u) Object.assign(u, clone(fields)); }
  async listUsers(limit = 100) {
    return [...this.users.values()].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, limit)
      .map((u) => ({ id: u.id, username: u.username, coins: u.coins, login_streak: u.login_streak, created_at: u.created_at, last_login: u.last_login }));
  }

  async getCharacter(id) { return clone(this.characters.get(id)) ?? null; }
  async listCharacters(publishedOnly = true) {
    return [...this.characters.values()].filter((c) => !publishedOnly || (c.published === 1 && c.enabled === 1)).sort((a, b) => a.name.localeCompare(b.name)).map(clone);
  }
  async listAbilities(characterId) { return clone(this.abilities.get(characterId) ?? []); }
  async createCharacter(character, abilities) {
    this.characters.set(character.id, clone({ ...character, created_at: new Date().toISOString() }));
    this.abilities.set(character.id, abilities.map((a) => ({
      id: a.id, character_id: character.id, kind: a.kind2, name: a.name, description: a.description,
      ability_kind: a.kind, cost: a.cost, power: a.power,
      effect: JSON.stringify({ kind: a.kind, cost: a.cost, power: a.power, signature: Boolean(a.signature) }),
    })));
    return clone(character);
  }
  async updateCharacter(id, fields) { const c = this.characters.get(id); if (c) Object.assign(c, clone(fields)); }

  async createInstances(list) {
    for (const i of list) {
      this.instances.set(i.instanceId, clone({ ...i, owner_user_id: i.ownerUserId, character_id: i.characterId, acquired_at: i.acquiredAt, acquired_via: i.acquiredVia ?? 'pack' }));
      const k = `${i.ownerUserId}:${i.characterId}`;
      this.inventories.set(k, (this.inventories.get(k) ?? 0) + 1);
    }
  }
  async listInstancesByOwner(userId) {
    const out = [];
    for (const inst of this.instances.values()) {
      if (inst.owner_user_id !== userId) continue;
      const c = this.characters.get(inst.character_id) ?? {};
      out.push({ ...clone(inst), character_name: c.name, role: c.role, character_rarity: c.rarity, photo_url: c.photo_url, hp: c.hp, attack: c.attack, defence: c.defence, speed: c.speed, energy: c.energy, fame: c.fame, character_group: c.group });
    }
    return out.sort((a, b) => (b.acquired_at ?? '').localeCompare(a.acquired_at ?? ''));
  }
  async getInstance(id) { return clone(this.instances.get(id)) ?? null; }
  async countByOwnerAndCard(userId, cardId) {
    let n = 0;
    for (const inst of this.instances.values()) if (inst.owner_user_id === userId && inst.character_id === cardId) n++;
    return n;
  }

  async listDecksByUser(userId) {
    return [...this.decks.values()].filter((d) => d.user_id === userId).sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).map((d) => ({ ...clone(d), cards: clone(d.cards) }));
  }
  async createDeck(deck) {
    const now = new Date().toISOString();
    const row = { deck_id: deck.deckId, user_id: deck.userId, name: deck.name, cards: clone(deck.cards), is_starter: deck.isStarter ? 1 : 0, created_at: now, updated_at: now };
    this.decks.set(deck.deckId, row);
    return clone(deck);
  }
  async getDeck(id) { const d = this.decks.get(id); return d ? { ...clone(d), cards: clone(d.cards) } : null; }

  async createBattle(rec) {
    // Store in D1 row shape (snake_case) so the app reads identical fields.
    const row = {
      battle_id: rec.battleId, mode: rec.mode, players: clone(rec.players),
      winner_user_id: rec.winnerUserId ?? null, state: clone(rec.state),
      status: rec.status, ranked: rec.ranked ? 1 : 0,
      created_at: rec.createdAt ?? new Date().toISOString(), finished_at: rec.finishedAt ?? null,
    };
    this.battles.set(rec.battleId, row);
    return clone(rec);
  }
  async getBattle(id) {
    const r = this.battles.get(id);
    return r ? { ...clone(r), players: clone(r.players), state: clone(r.state), ranked: r.ranked === 1 } : null;
  }
  async updateBattle(id, fields) {
    const r = this.battles.get(id);
    if (!r) return;
    for (const [k, v] of Object.entries(fields)) r[k] = (k === 'players' || k === 'state') ? clone(v) : (k === 'ranked' ? (v ? 1 : 0) : v);
  }
  async listBattlesByUser(userId, limit = 20) {
    return [...this.battles.values()].filter((r) => r.players.some((p) => p.userId === userId))
      .sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, limit)
      .map((r) => ({ ...clone(r), players: clone(r.players), state: clone(r.state) }));
  }
  async listBattles(limit = 50) {
    return [...this.battles.values()].sort((a, b) => (b.created_at ?? '').localeCompare(a.created_at ?? '')).slice(0, limit)
      .map((r) => ({ ...clone(r), players: clone(r.players), state: clone(r.state) }));
  }

  async enqueue(entry) { this.queue.set(entry.userId, clone(entry)); }
  async dequeue(userId) { this.queue.delete(userId); }
  async getQueueEntry(userId) { return clone(this.queue.get(userId)) ?? null; }
  async findOpponent(mode, rating, excludeUserId, maxDiff) {
    const cands = [...this.queue.values()].filter((e) => e.mode === mode && e.user_id !== excludeUserId && e.userId !== excludeUserId && Math.abs(e.rating - rating) <= maxDiff)
      .sort((a, b) => (a.joinedAt ?? '').localeCompare(b.joinedAt ?? ''));
    return cands[0] ? clone(cands[0]) : null;
  }

  async getRating(userId, mode = '1v1') { return clone(this.ratings.get(`${userId}:${mode}`)) ?? null; }
  async upsertRating(userId, mode, rating, wins, losses) { this.ratings.set(`${userId}:${mode}`, { user_id: userId, mode, rating, wins, losses }); }
  async listTopRatings(mode = '1v1', limit = 50) {
    return [...this.ratings.values()].filter((r) => r.mode === mode).sort((a, b) => b.rating - a.rating).slice(0, limit)
      .map((r) => ({ ...r, username: this.users.get(r.user_id)?.username ?? '?' }));
  }

  async addTransaction(tx) { this.transactions.push(clone(tx)); }
  async listTransactions(userId, limit = 50) {
    return this.transactions.filter((t) => t.user_id === userId || t.userId === userId).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')).slice(0, limit).map(clone);
  }
  async listTransactionsByKind(kind, limit = 50) {
    return this.transactions.filter((t) => t.kind === kind).sort((a, b) => (b.at ?? '').localeCompare(a.at ?? '')).slice(0, limit).map(clone);
  }
  async sumLedger(userId, date, source) {
    return this.currency.filter((c) => c.user_id === userId && c.date === date && c.source === source).reduce((s, c) => s + c.amount, 0);
  }
  async addLedger(entry) { this.currency.push({ id: entry.id ?? uid('cur'), user_id: entry.userId, date: entry.date, source: entry.source, amount: entry.amount, created_at: entry.createdAt ?? new Date().toISOString() }); }

  async getMissions(userId, date) {
    return [...this.missions.values()].filter((m) => m.user_id === userId && m.date === date).map(clone);
  }
  async upsertMission(m) { this.missions.set(`${m.userId}:${m.missionId}:${m.date}`, clone({ ...m, user_id: m.userId })); }

  async addEquipment(eq) { this.equipment.push(clone(eq)); }

  async createEvent(ev) { this.events.set(ev.id, clone(ev)); return clone(ev); }
  async listActiveEvents(now) {
    return [...this.events.values()].filter((e) => e.active !== 0 && e.starts_at <= now && e.ends_at >= now).map(clone);
  }

  async recordSnatch({ battleId, instanceId, winnerId, loserId, state }) {
    const inst = this.instances.get(instanceId);
    if (!inst || inst.owner_user_id !== loserId) throw new Error('snatch_not_owned_by_opponent');
    const now = new Date().toISOString();
    const charId = inst.character_id;
    inst.owner_user_id = winnerId;
    this.inventories.set(`${loserId}:${charId}`, Math.max(0, (this.inventories.get(`${loserId}:${charId}`) ?? 1) - 1));
    this.inventories.set(`${winnerId}:${charId}`, (this.inventories.get(`${winnerId}:${charId}`) ?? 0) + 1);
    this.transactions.push({ tx_id: uid('tx'), user_id: winnerId, kind: 'snatch', amount: 0, note: 'Card snatched after a ranked win', related_instance_id: instanceId, at: now });
    this.transactions.push({ tx_id: uid('tx'), user_id: loserId, kind: 'snatch', amount: 0, note: 'Card lost to the winner after a ranked loss', related_instance_id: instanceId, at: now });
    const b = this.battles.get(battleId);
    if (b) b.state = clone(state);
  }
}
