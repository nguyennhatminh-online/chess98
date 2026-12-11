const sqlite3 = require('sqlite3').verbose();
const path = require('path');

const dbPath = path.join(__dirname, 'chess98.db');
const db = new sqlite3.Database(dbPath);

function safeAddColumn(table, columnDef) {
  db.run(`ALTER TABLE ${table} ADD COLUMN ${columnDef}`, () => {
    // Ignore error if column already exists
  });
}

db.serialize(() => {
  db.run(`PRAGMA foreign_keys = ON`);

  db.run(`
    CREATE TABLE IF NOT EXISTS users (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      username TEXT UNIQUE NOT NULL,
      password_hash TEXT,
      email TEXT,
      oauth_provider TEXT,
      oauth_id TEXT,
      dob TEXT DEFAULT '2000-01-01',
      gender TEXT DEFAULT 'other',
      nationality TEXT DEFAULT 'VN',
      avatar TEXT DEFAULT 'knight',
      elo INTEGER DEFAULT 1200,
      wins INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      draws INTEGER DEFAULT 0,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  // Non-destructive migrations for pre-existing databases
  safeAddColumn('users', 'email TEXT');
  safeAddColumn('users', 'oauth_provider TEXT');
  safeAddColumn('users', 'oauth_id TEXT');
  safeAddColumn('users', "nationality TEXT DEFAULT 'VN'");

  db.run(`
    CREATE UNIQUE INDEX IF NOT EXISTS idx_users_oauth
    ON users(oauth_provider, oauth_id)
    WHERE oauth_provider IS NOT NULL AND oauth_id IS NOT NULL
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash TEXT PRIMARY KEY,
      user_id INTEGER NOT NULL,
      remember INTEGER DEFAULT 0,
      expires_at INTEGER NOT NULL,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS relationships (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL,
      target_id INTEGER NOT NULL,
      status TEXT NOT NULL,
      updated_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      UNIQUE(user_id, target_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS tournaments (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      creator_id INTEGER NOT NULL,
      format TEXT DEFAULT 'arena',
      base_seconds INTEGER DEFAULT 300,
      increment_seconds INTEGER DEFAULT 3,
      rated INTEGER DEFAULT 1,
      max_players INTEGER DEFAULT 8,
      status TEXT DEFAULT 'open',
      winner_username TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS tournament_participants (
      tournament_id TEXT NOT NULL,
      user_id INTEGER NOT NULL,
      points REAL DEFAULT 0,
      wins INTEGER DEFAULT 0,
      draws INTEGER DEFAULT 0,
      losses INTEGER DEFAULT 0,
      streak INTEGER DEFAULT 0,
      eliminated INTEGER DEFAULT 0,
      joined_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (tournament_id, user_id)
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS tournament_matches (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      tournament_id TEXT NOT NULL,
      round INTEGER DEFAULT 1,
      white_id INTEGER NOT NULL,
      black_id INTEGER NOT NULL,
      room_id TEXT,
      result TEXT,
      status TEXT DEFAULT 'pending',
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);

  db.run(`
    CREATE TABLE IF NOT EXISTS match_history (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      white_id INTEGER NOT NULL,
      black_id INTEGER NOT NULL,
      winner_color TEXT NOT NULL,
      reason TEXT NOT NULL,
      variant TEXT DEFAULT 'standard',
      rated INTEGER DEFAULT 1,
      white_elo_before INTEGER,
      white_elo_after INTEGER,
      black_elo_before INTEGER,
      black_elo_after INTEGER,
      tournament_id TEXT,
      created_at DATETIME DEFAULT CURRENT_TIMESTAMP
    )
  `);
  safeAddColumn('match_history', "variant TEXT DEFAULT 'standard'");

  db.run(`
    CREATE TABLE IF NOT EXISTS puzzle_progress (
      user_id INTEGER NOT NULL,
      puzzle_id TEXT NOT NULL,
      solved_at DATETIME DEFAULT CURRENT_TIMESTAMP,
      PRIMARY KEY (user_id, puzzle_id)
    )
  `);
});

function dbGet(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.get(sql, params, (err, row) => {
      if (err) reject(err);
      else resolve(row);
    });
  });
}

function dbAll(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.all(sql, params, (err, rows) => {
      if (err) reject(err);
      else resolve(rows || []);
    });
  });
}

function dbRun(sql, params = []) {
  return new Promise((resolve, reject) => {
    db.run(sql, params, function (err) {
      if (err) reject(err);
      else resolve({ lastID: this.lastID, changes: this.changes });
    });
  });
}

module.exports = {
  db,
  dbGet,
  dbAll,
  dbRun
};
