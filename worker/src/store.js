/**
 * D1 store — every D1 read/write the Worker does goes through here.
 * Rows are plain objects; JSON columns (decks.cards, battle state, etc.)
 * are parsed/stringified at this boundary.
 */
import { uid } from './util.js';

function parseRow(row) {
  if (!row) return null;
  return row;
}

export class D1Store {
  constructor(db) {
    this.db = db;
  }

  async q(sql, params = []) {
    const res = await this.db.prepare(sql).bind(...params).all();
    return res.results ?? [];
  }
  async one(sql, params = []) {
    const res = await this.db.prepare(sql).bind(...params).first();
    return res ?? null;
  }
  async run(sql, params = []) {
    await this.db.prepare(sql).bind(...params).run();
  }
  async batch(statements) {
    // statements: [{sql, params}]
    await this.db.batch(statements.map((s) => this.db.prepare(s.sql).bind(...(s.params ?? []))));
  }

  /* ---------------- users ---------------- */
  async createUser(u) {
    await this.run(
      'INSERT INTO users (id, username, password_hash, salt, session_token_hash, session_expires_at, coins, login_streak, last_login_date, created_at, last_login) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [u.id, u.username, u.password_hash, u.salt, u.session_token_hash ?? null, u.session_expires_at ?? null, u.coins ?? 0, u.login_streak ?? 0, u.last_login_date ?? null, u.created_at, u.last_login ?? null],
    );
    return u;
  }
  async getUserByUsername(username) {
    return this.one('SELECT * FROM users WHERE username = ? COLLATE NOCASE', [username]);
  }
  async getUserById(id) {
    return this.one('SELECT * FROM users WHERE id = ?', [id]);
  }
  async getUserBySessionHash(hash) {
    return this.one('SELECT * FROM users WHERE session_token_hash = ?', [hash]);
  }
  async updateUser(id, fields) {
    const keys = Object.keys(fields);
    if (keys.length === 0) return;
    const set = keys.map((k) => `${k} = ?`).join(', ');
    await this.run(`UPDATE users SET ${set} WHERE id = ?`, [...keys.map((k) => fields[k]), id]);
  }
  async listUsers(limit = 100) {
    return this.q('SELECT id, username, coins, login_streak, created_at, last_login FROM users ORDER BY created_at DESC LIMIT ?', [limit]);
  }

  /* ---------------- characters / abilities ---------------- */
  async getCharacter(id) {
    return this.one('SELECT * FROM characters WHERE id = ?', [id]);
  }
  async listCharacters(publishedOnly = true) {
    const rows = await this.q(
      publishedOnly
        ? 'SELECT * FROM characters WHERE published = 1 AND enabled = 1 ORDER BY name'
        : 'SELECT * FROM characters ORDER BY name',
    );
    return rows;
  }
  async listAbilities(characterId) {
    return this.q('SELECT * FROM abilities WHERE character_id = ? ORDER BY kind', [characterId]);
  }
  async createCharacter(character, abilities) {
    const now = new Date().toISOString();
    const stmts = [{
      sql: 'INSERT INTO characters (id, name, photo_url, role, rarity, hp, attack, defence, speed, energy, fame, "group", bio, enabled, published, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
      params: [character.id, character.name, character.photo_url ?? null, character.role, character.rarity, character.hp, character.attack, character.defence, character.speed, character.energy, character.fame, character.group, character.bio ?? '', character.enabled ?? 1, character.published ?? 0, now],
    }];
    for (const a of abilities) {
      stmts.push({
        sql: 'INSERT INTO abilities (id, character_id, kind, name, description, ability_kind, cost, power, effect) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
        params: [a.id, character.id, a.kind2, a.name, a.description, a.kind, a.cost, a.power, JSON.stringify({ kind: a.kind, cost: a.cost, power: a.power, signature: Boolean(a.signature) })],
      });
    }
    await this.batch(stmts);
    return character;
  }
  async updateCharacter(id, fields) {
    const keys = Object.keys(fields);
    if (keys.length === 0) return;
    const set = keys.map((k) => `${k} = ?`).join(', ');
    await this.run(`UPDATE characters SET ${set} WHERE id = ?`, [...keys.map((k) => fields[k]), id]);
  }

  /* ---------------- card instances ---------------- */
  async createInstances(list) {
    const stmts = list.map((i) => ({
      sql: 'INSERT INTO card_instances (instance_id, owner_user_id, character_id, rarity, edition, acquired_at, acquired_via) VALUES (?, ?, ?, ?, ?, ?, ?)',
      params: [i.instanceId, i.ownerUserId, i.characterId, i.rarity, i.edition, i.acquiredAt, i.acquiredVia ?? 'pack'],
    }));
    if (stmts.length) await this.batch(stmts);
    // keep the per-user inventory counts in sync
    for (const i of list) {
      await this.run(
        'INSERT INTO inventories (user_id, character_id, count) VALUES (?, ?, 1) ON CONFLICT(user_id, character_id) DO UPDATE SET count = count + 1',
        [i.ownerUserId, i.characterId],
      );
    }
  }
  async listInstancesByOwner(userId) {
    const rows = await this.q(
      `SELECT ci.*, c.name AS character_name, c.role, c.rarity AS character_rarity, c.photo_url, c.hp, c.attack, c.defence, c.speed, c.energy, c.fame, c."group" AS character_group
       FROM card_instances ci JOIN characters c ON c.id = ci.character_id
       WHERE ci.owner_user_id = ? ORDER BY ci.acquired_at DESC`,
      [userId],
    );
    return rows;
  }
  async getInstance(id) {
    return this.one('SELECT * FROM card_instances WHERE instance_id = ?', [id]);
  }
  async countByOwnerAndCard(userId, cardId) {
    const row = await this.one('SELECT COUNT(*) AS n FROM card_instances WHERE owner_user_id = ? AND character_id = ?', [userId, cardId]);
    return row?.n ?? 0;
  }

  /* ---------------- decks ---------------- */
  async listDecksByUser(userId) {
    const rows = await this.q('SELECT * FROM decks WHERE user_id = ? ORDER BY created_at DESC', [userId]);
    return rows.map((r) => ({ ...r, cards: JSON.parse(r.cards ?? '[]') }));
  }
  async createDeck(deck) {
    const now = new Date().toISOString();
    await this.run(
      'INSERT INTO decks (deck_id, user_id, name, cards, is_starter, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [deck.deckId, deck.userId, deck.name, JSON.stringify(deck.cards), deck.isStarter ? 1 : 0, now, now],
    );
    return deck;
  }
  async getDeck(id) {
    const row = await this.one('SELECT * FROM decks WHERE deck_id = ?', [id]);
    return row ? { ...row, cards: JSON.parse(row.cards ?? '[]') } : null;
  }

  /* ---------------- battles ---------------- */
  async createBattle(rec) {
    await this.run(
      'INSERT INTO battle_records (battle_id, mode, players, winner_user_id, state, status, ranked, created_at, finished_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [rec.battleId, rec.mode, JSON.stringify(rec.players), rec.winnerUserId ?? null, JSON.stringify(rec.state), rec.status, rec.ranked ? 1 : 0, rec.createdAt, rec.finishedAt ?? null],
    );
    return rec;
  }
  async getBattle(id) {
    const row = await this.one('SELECT * FROM battle_records WHERE battle_id = ?', [id]);
    if (!row) return null;
    return { ...row, players: JSON.parse(row.players ?? '[]'), state: JSON.parse(row.state ?? '{}'), ranked: row.ranked === 1 };
  }
  async updateBattle(id, fields) {
    const patch = { ...fields };
    if (patch.players) patch.players = JSON.stringify(patch.players);
    if (patch.state) patch.state = JSON.stringify(patch.state);
    if (patch.ranked !== undefined) patch.ranked = patch.ranked ? 1 : 0;
    const keys = Object.keys(patch);
    if (keys.length === 0) return;
    const set = keys.map((k) => `${k} = ?`).join(', ');
    await this.run(`UPDATE battle_records SET ${set} WHERE battle_id = ?`, [...keys.map((k) => patch[k]), id]);
  }
  async listBattlesByUser(userId, limit = 20) {
    const rows = await this.q('SELECT * FROM battle_records ORDER BY created_at DESC LIMIT 200');
    return rows
      .filter((r) => JSON.parse(r.players ?? '[]').some((p) => p.userId === userId))
      .slice(0, limit)
      .map((r) => ({ ...r, players: JSON.parse(r.players ?? '[]'), state: JSON.parse(r.state ?? '{}') }));
  }
  async listBattles(limit = 50) {
    const rows = await this.q('SELECT * FROM battle_records ORDER BY created_at DESC LIMIT ?', [limit]);
    return rows.map((r) => ({ ...r, players: JSON.parse(r.players ?? '[]'), state: JSON.parse(r.state ?? '{}') }));
  }

  /* ---------------- matchmaking queue ---------------- */
  async enqueue(entry) {
    await this.run(
      'INSERT OR REPLACE INTO matchmaking_queue (user_id, mode, rating, team, joined_at) VALUES (?, ?, ?, ?, ?)',
      [entry.userId, entry.mode, entry.rating, JSON.stringify(entry.team), entry.joinedAt],
    );
  }
  async dequeue(userId) {
    await this.run('DELETE FROM matchmaking_queue WHERE user_id = ?', [userId]);
  }
  async getQueueEntry(userId) {
    const row = await this.one('SELECT * FROM matchmaking_queue WHERE user_id = ?', [userId]);
    return row ? { ...row, team: JSON.parse(row.team ?? '[]') } : null;
  }
  async findOpponent(mode, rating, excludeUserId, maxDiff) {
    const rows = await this.q(
      'SELECT * FROM matchmaking_queue WHERE mode = ? AND user_id != ? ORDER BY joined_at ASC',
      [mode, excludeUserId],
    );
    return rows
      .filter((r) => Math.abs(r.rating - rating) <= maxDiff)
      .map((r) => ({ ...r, team: JSON.parse(r.team ?? '[]') }))[0] ?? null;
  }

  /* ---------------- ratings ---------------- */
  async getRating(userId, mode = '1v1') {
    return this.one('SELECT * FROM ratings WHERE user_id = ? AND mode = ?', [userId, mode]);
  }
  async upsertRating(userId, mode, rating, wins, losses) {
    await this.run(
      'INSERT INTO ratings (user_id, mode, rating, wins, losses) VALUES (?, ?, ?, ?, ?) ON CONFLICT(user_id, mode) DO UPDATE SET rating = excluded.rating, wins = excluded.wins, losses = excluded.losses',
      [userId, mode, rating, wins, losses],
    );
  }
  async listTopRatings(mode = '1v1', limit = 50) {
    const rows = await this.q(
      `SELECT r.*, u.username FROM ratings r JOIN users u ON u.id = r.user_id
       WHERE r.mode = ? ORDER BY r.rating DESC LIMIT ?`,
      [mode, limit],
    );
    return rows;
  }

  /* ---------------- transactions / currency ---------------- */
  async addTransaction(tx) {
    await this.run(
      'INSERT INTO transactions (tx_id, user_id, kind, amount, note, related_instance_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)',
      [tx.txId, tx.userId, tx.kind, tx.amount, tx.note ?? '', tx.relatedInstanceId ?? null, tx.at],
    );
  }
  async listTransactions(userId, limit = 50) {
    return this.q('SELECT * FROM transactions WHERE user_id = ? ORDER BY at DESC LIMIT ?', [userId, limit]);
  }
  async listTransactionsByKind(kind, limit = 50) {
    return this.q('SELECT * FROM transactions WHERE kind = ? ORDER BY at DESC LIMIT ?', [kind, limit]);
  }
  async sumLedger(userId, date, source) {
    const row = await this.one('SELECT COALESCE(SUM(amount), 0) AS total FROM currency WHERE user_id = ? AND date = ? AND source = ?', [userId, date, source]);
    return row?.total ?? 0;
  }
  async addLedger(entry) {
    await this.run(
      'INSERT INTO currency (id, user_id, date, source, amount, created_at) VALUES (?, ?, ?, ?, ?, ?)',
      [entry.id ?? uid('cur'), entry.userId, entry.date, entry.source, entry.amount, entry.createdAt ?? new Date().toISOString()],
    );
  }

  /* ---------------- missions ---------------- */
  async getMissions(userId, date) {
    return this.q('SELECT * FROM missions WHERE user_id = ? AND date = ?', [userId, date]);
  }
  async upsertMission(m) {
    await this.run(
      'INSERT INTO missions (user_id, mission_id, progress, target, claimed, period, date) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(user_id, mission_id, date) DO UPDATE SET progress = excluded.progress, claimed = excluded.claimed',
      [m.userId, m.missionId, m.progress, m.target, m.claimed ? 1 : 0, m.period, m.date],
    );
  }

  /* ---------------- equipment ---------------- */
  async addEquipment(eq) {
    await this.run(
      'INSERT INTO equipment (id, battle_id, user_id, kind, label, power, used, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [eq.id ?? uid('eq'), eq.battleId ?? null, eq.userId, eq.kind, eq.label, eq.power, eq.used ? 1 : 0, eq.createdAt ?? new Date().toISOString()],
    );
  }

  /* ---------------- events ---------------- */
  async createEvent(ev) {
    await this.run(
      'INSERT INTO events (id, name, pack_type, rates, starts_at, ends_at, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
      [ev.id, ev.name, ev.packType ?? 'event', ev.rates ? JSON.stringify(ev.rates) : null, ev.startsAt, ev.endsAt, 1, new Date().toISOString()],
    );
    return ev;
  }
  async listActiveEvents(now) {
    const rows = await this.q('SELECT * FROM events WHERE active = 1 AND starts_at <= ? AND ends_at >= ? ORDER BY starts_at DESC', [now, now]);
    return rows.map((r) => ({ ...r, rates: r.rates ? JSON.parse(r.rates) : null }));
  }

  /* ---------------- snatch (atomic) ---------------- */
  async recordSnatch({ battleId, instanceId, winnerId, loserId, state }) {
    const now = new Date().toISOString();
    await this.batch([
      { sql: 'UPDATE card_instances SET owner_user_id = ? WHERE instance_id = ? AND owner_user_id = ?', params: [winnerId, instanceId, loserId] },
      { sql: 'UPDATE inventories SET count = count - 1 WHERE user_id = ? AND character_id = (SELECT character_id FROM card_instances WHERE instance_id = ?)', params: [loserId, instanceId] },
      { sql: 'INSERT INTO transactions (tx_id, user_id, kind, amount, note, related_instance_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)', params: [uid('tx'), winnerId, 'snatch', 0, 'Card snatched after a ranked win', instanceId, now] },
      { sql: 'INSERT INTO transactions (tx_id, user_id, kind, amount, note, related_instance_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)', params: [uid('tx'), loserId, 'snatch', 0, 'Card lost to the winner after a ranked loss', instanceId, now] },
      { sql: 'UPDATE battle_records SET state = ? WHERE battle_id = ?', params: [JSON.stringify(state), battleId] },
    ]);
    // Winner inventory count (separate: needs the character id, read after transfer)
    const inst = await this.getInstance(instanceId);
    if (inst) {
      await this.run(
        'INSERT INTO inventories (user_id, character_id, count) VALUES (?, ?, 1) ON CONFLICT(user_id, character_id) DO UPDATE SET count = count + 1',
        [winnerId, inst.character_id],
      );
    }
  }
}
