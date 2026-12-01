-- Khela Hobe TCG — D1 schema (Phase 6 backend).
-- Database: khela-hobe-tcg (9ccc7463-9e18-4521-a4b4-5e7ea2e4fb2b)
-- Mirrors the localStorage shape in docs/tcg-architecture.md plus what
-- online play needs (auth sessions, matchmaking queue, server battles).
-- Applied with: python3 cf.py d1-import <account> <db-id> worker/schema.sql

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  salt TEXT NOT NULL,
  session_token_hash TEXT,
  session_expires_at TEXT,
  coins INTEGER NOT NULL DEFAULT 0,
  login_streak INTEGER NOT NULL DEFAULT 0,
  last_login_date TEXT,
  created_at TEXT NOT NULL,
  last_login TEXT
);
CREATE INDEX IF NOT EXISTS idx_users_session ON users(session_token_hash);

CREATE TABLE IF NOT EXISTS characters (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  photo_url TEXT,
  role TEXT NOT NULL,
  rarity TEXT NOT NULL,
  hp INTEGER NOT NULL,
  attack INTEGER NOT NULL,
  defence INTEGER NOT NULL,
  speed INTEGER NOT NULL,
  energy INTEGER NOT NULL DEFAULT 10,
  fame INTEGER NOT NULL DEFAULT 1,
  "group" TEXT NOT NULL DEFAULT 'Other',
  bio TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  published INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS abilities (
  id TEXT PRIMARY KEY,
  character_id TEXT NOT NULL REFERENCES characters(id),
  kind TEXT NOT NULL, -- active | passive | ultimate | signature
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  ability_kind TEXT NOT NULL, -- damage | heal | debuff | shield | energy | counter | status | rally | transform
  cost INTEGER NOT NULL DEFAULT 0,
  power INTEGER NOT NULL DEFAULT 0,
  effect TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_abilities_character ON abilities(character_id);

CREATE TABLE IF NOT EXISTS editions (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS card_instances (
  instance_id TEXT PRIMARY KEY,
  owner_user_id TEXT NOT NULL REFERENCES users(id),
  character_id TEXT NOT NULL REFERENCES characters(id),
  rarity TEXT NOT NULL,
  edition TEXT NOT NULL DEFAULT 'Standard',
  acquired_at TEXT NOT NULL,
  acquired_via TEXT NOT NULL DEFAULT 'pack'
);
CREATE INDEX IF NOT EXISTS idx_instances_owner ON card_instances(owner_user_id);
CREATE INDEX IF NOT EXISTS idx_instances_character ON card_instances(character_id);

-- Per-user coin ledger for daily caps (battle 300/day, missions 200/day).
CREATE TABLE IF NOT EXISTS currency (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  date TEXT NOT NULL,
  source TEXT NOT NULL, -- battle | mission | login | pack | snatch | admin
  amount INTEGER NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_currency_user_date ON currency(user_id, date, source);

CREATE TABLE IF NOT EXISTS inventories (
  user_id TEXT NOT NULL REFERENCES users(id),
  character_id TEXT NOT NULL REFERENCES characters(id),
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, character_id)
);

CREATE TABLE IF NOT EXISTS decks (
  deck_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  name TEXT NOT NULL,
  cards TEXT NOT NULL DEFAULT '[]', -- JSON array of card instance ids
  is_starter INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_decks_user ON decks(user_id);

CREATE TABLE IF NOT EXISTS battle_records (
  battle_id TEXT PRIMARY KEY,
  mode TEXT NOT NULL, -- 1v1 | 2v2 | 4v4
  players TEXT NOT NULL DEFAULT '[]', -- JSON array of {userId, username}
  winner_user_id TEXT,
  state TEXT NOT NULL DEFAULT '{}', -- full server-authoritative battle state JSON
  status TEXT NOT NULL DEFAULT 'waiting', -- waiting | active | finished | forfeited
  ranked INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL,
  finished_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_battles_status ON battle_records(status);

CREATE TABLE IF NOT EXISTS matchmaking_queue (
  user_id TEXT PRIMARY KEY REFERENCES users(id),
  mode TEXT NOT NULL DEFAULT '1v1',
  rating INTEGER NOT NULL DEFAULT 1000,
  team TEXT NOT NULL DEFAULT '[]', -- JSON array of 3 card instance ids
  joined_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ratings (
  user_id TEXT NOT NULL REFERENCES users(id),
  mode TEXT NOT NULL DEFAULT '1v1',
  rating INTEGER NOT NULL DEFAULT 1000,
  wins INTEGER NOT NULL DEFAULT 0,
  losses INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, mode)
);

CREATE TABLE IF NOT EXISTS equipment (
  id TEXT PRIMARY KEY,
  battle_id TEXT REFERENCES battle_records(battle_id),
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, -- heal | attack | defence | energy
  label TEXT NOT NULL,
  power INTEGER NOT NULL,
  used INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_equipment_battle ON equipment(battle_id);

CREATE TABLE IF NOT EXISTS transactions (
  tx_id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id),
  kind TEXT NOT NULL, -- pack | battle | mission | login | challenge | starter | snatch | refund | admin
  amount INTEGER NOT NULL,
  note TEXT NOT NULL DEFAULT '',
  related_instance_id TEXT,
  at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_tx_user ON transactions(user_id);
CREATE INDEX IF NOT EXISTS idx_tx_kind ON transactions(kind);

CREATE TABLE IF NOT EXISTS missions (
  user_id TEXT NOT NULL REFERENCES users(id),
  mission_id TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  target INTEGER NOT NULL,
  claimed INTEGER NOT NULL DEFAULT 0,
  period TEXT NOT NULL, -- daily | weekly
  date TEXT NOT NULL, -- YYYY-MM-DD the mission was generated for
  PRIMARY KEY (user_id, mission_id, date)
);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  pack_type TEXT NOT NULL DEFAULT 'event',
  rates TEXT, -- JSON rarity rates override, null = defaults
  starts_at TEXT NOT NULL,
  ends_at TEXT NOT NULL,
  active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL
);
