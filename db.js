const Database = require("better-sqlite3");

const DB_PATH = process.env.DB_PATH || "db.sqlite";

function openDb() {
  const db = new Database(DB_PATH);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  return db;
}

function migrate(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS meta (
      key TEXT PRIMARY KEY,
      value TEXT NOT NULL
    );

    CREATE TABLE IF NOT EXISTS wines (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      country_name TEXT NOT NULL,
      wine_name TEXT,
      flag_emoji TEXT
    );

    CREATE TABLE IF NOT EXISTS tables (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL UNIQUE
    );

    -- If locked=1, admin cannot change votes.
    INSERT OR IGNORE INTO meta(key, value) VALUES ('locked', '0');

    CREATE TABLE IF NOT EXISTS votes (
      table_id INTEGER NOT NULL,
      wine_id INTEGER NOT NULL,
      points INTEGER NOT NULL,
      PRIMARY KEY (table_id, wine_id),
      FOREIGN KEY (table_id) REFERENCES tables(id) ON DELETE CASCADE,
      FOREIGN KEY (wine_id) REFERENCES wines(id) ON DELETE CASCADE
    );

    CREATE INDEX IF NOT EXISTS idx_votes_table ON votes(table_id);
    CREATE INDEX IF NOT EXISTS idx_votes_wine ON votes(wine_id);
  `);
}

function getLocked(db) {
  const row = db.prepare("SELECT value FROM meta WHERE key='locked'").get();
  return row?.value === "1";
}

function setLocked(db, locked) {
  db.prepare("UPDATE meta SET value=? WHERE key='locked'").run(locked ? "1" : "0");
}

module.exports = { openDb, migrate, getLocked, setLocked, DB_PATH };
