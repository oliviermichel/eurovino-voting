const express = require("express");
const helmet = require("helmet");
const morgan = require("morgan");
const path = require("path");
const { openDb, migrate, getLocked, setLocked } = require("./db");

const PORT = process.env.PORT || 3000;

const POINTS = [12, 10, 8, 6, 4, 2];

const app = express();
app.use(helmet({ contentSecurityPolicy: false })); // keep simple for CDN Tailwind
app.use(morgan("dev"));
app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

const db = openDb();
migrate(db);

/**
 * SSE clients
 */
const clients = new Set();

function broadcast(event, payload) {
  const msg = `event: ${event}\ndata: ${JSON.stringify(payload)}\n\n`;
  for (const res of clients) {
    try { res.write(msg); } catch { /* ignore */ }
  }
}

function nowIso() {
  return new Date().toISOString();
}

function getState() {
  const locked = getLocked(db);
  const wines = db.prepare("SELECT id, country_name AS countryName, wine_name AS wineName, flag_emoji AS flagEmoji FROM wines ORDER BY id").all();
  const tables = db.prepare("SELECT id, name FROM tables ORDER BY id").all();

  const totals = db.prepare(`
    SELECT w.id AS wineId, COALESCE(SUM(v.points), 0) AS points
    FROM wines w
    LEFT JOIN votes v ON v.wine_id = w.id
    GROUP BY w.id
  `).all();

  const totalsMap = new Map(totals.map(r => [r.wineId, r.points]));

  const scoreboard = wines.map(w => ({
    ...w,
    totalPoints: totalsMap.get(w.id) ?? 0
  })).sort((a,b) => {
    if (b.totalPoints !== a.totalPoints) return b.totalPoints - a.totalPoints;
    return a.countryName.localeCompare(b.countryName);
  });

  const submittedTableIds = db.prepare("SELECT DISTINCT table_id AS tableId FROM votes").all().map(r => r.tableId);
  const submittedCount = submittedTableIds.length;

  return {
    locked,
    pointsSystem: POINTS,
    wines,
    tables,
    scoreboard,
    submittedCount,
    tablesCount: tables.length,
    lastUpdated: nowIso()
  };
}

function validateVotePayload(votes, wines) {
  if (!Array.isArray(votes) || votes.length !== 6) {
    return "Votes must contain exactly 6 entries (one per point value).";
  }
  const wineIds = new Set(wines.map(w => w.id));
  const seenWine = new Set();
  const seenPoints = new Set();

  for (const v of votes) {
    if (!v || typeof v.wineId !== "number" || typeof v.points !== "number") {
      return "Each vote entry must have wineId (number) and points (number).";
    }
    if (!wineIds.has(v.wineId)) return "Invalid wineId.";
    if (!POINTS.includes(v.points)) return "Invalid points value.";
    if (seenWine.has(v.wineId)) return "Duplicate wine selected in a vote set.";
    if (seenPoints.has(v.points)) return "Duplicate points value in a vote set.";
    seenWine.add(v.wineId);
    seenPoints.add(v.points);
  }
  return null;
}

/**
 * Pages
 */
app.get("/", (req, res) => {
  res.redirect("/public");
});

app.get("/admin", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "admin.html"));
});

app.get("/public", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "public.html"));
});

/**
 * SSE endpoint
 */
app.get("/events", (req, res) => {
  res.setHeader("Content-Type", "text/event-stream");
  res.setHeader("Cache-Control", "no-cache");
  res.setHeader("Connection", "keep-alive");
  res.flushHeaders?.();

  // Send initial state
  res.write(`event: state\ndata: ${JSON.stringify(getState())}\n\n`);

  clients.add(res);

  req.on("close", () => {
    clients.delete(res);
  });
});

/**
 * API
 */
app.get("/api/state", (req, res) => {
  res.json(getState());
});

app.post("/api/setup", (req, res) => {
  const { wines, tablesCount } = req.body || {};
  if (!Array.isArray(wines) || wines.length !== 6) {
    return res.status(400).json({ error: "wines must be an array of exactly 6 items." });
  }
  const n = Number(tablesCount);
  if (!Number.isInteger(n) || n < 6 || n > 10) {
    return res.status(400).json({ error: "tablesCount must be an integer between 6 and 10." });
  }

  const tx = db.transaction(() => {
    db.exec("DELETE FROM votes; DELETE FROM tables; DELETE FROM wines;");
    const insertWine = db.prepare("INSERT INTO wines(country_name, wine_name, flag_emoji) VALUES (?,?,?)");
    for (const w of wines) {
      const countryName = String(w.countryName || "").trim();
      if (!countryName) throw new Error("Each wine must have a countryName.");
      const wineName = (w.wineName != null) ? String(w.wineName).trim() : null;
      const flagEmoji = (w.flagEmoji != null) ? String(w.flagEmoji).trim() : null;
      insertWine.run(countryName, wineName || null, flagEmoji || null);
    }
    const insertTable = db.prepare("INSERT INTO tables(name) VALUES (?)");
    for (let i = 1; i <= n; i++) insertTable.run(`Table ${i}`);
    setLocked(db, false);
  });

  try {
    tx();
  } catch (e) {
    return res.status(400).json({ error: e.message || "Setup failed." });
  }

  const state = getState();
  broadcast("state", state);
  res.json(state);
});

app.post("/api/votes/:tableId", (req, res) => {
  if (getLocked(db)) {
    return res.status(423).json({ error: "Voting is locked. Unlock to edit votes." });
  }

  const tableId = Number(req.params.tableId);
  if (!Number.isInteger(tableId)) return res.status(400).json({ error: "Invalid tableId." });

  const table = db.prepare("SELECT id FROM tables WHERE id=?").get(tableId);
  if (!table) return res.status(404).json({ error: "Table not found." });

  const wines = db.prepare("SELECT id FROM wines").all();
  const { votes } = req.body || {};

  const validationError = validateVotePayload(votes, wines);
  if (validationError) return res.status(400).json({ error: validationError });

  const tx = db.transaction(() => {
    db.prepare("DELETE FROM votes WHERE table_id=?").run(tableId);
    const insert = db.prepare("INSERT INTO votes(table_id, wine_id, points) VALUES (?,?,?)");
    for (const v of votes) insert.run(tableId, v.wineId, v.points);
  });

  tx();

  const state = getState();
  broadcast("state", state);
  res.json(state);
});

app.get("/api/votes/:tableId", (req, res) => {
  const tableId = Number(req.params.tableId);
  if (!Number.isInteger(tableId)) return res.status(400).json({ error: "Invalid tableId." });

  const rows = db.prepare(`
    SELECT wine_id AS wineId, points
    FROM votes
    WHERE table_id=?
  `).all(tableId);

  res.json({ tableId, votes: rows });
});

app.post("/api/reset", (req, res) => {
  const tx = db.transaction(() => {
    db.exec("DELETE FROM votes;");
    setLocked(db, false);
  });
  tx();

  const state = getState();
  broadcast("state", state);
  res.json(state);
});

app.post("/api/lock", (req, res) => {
  const { locked } = req.body || {};
  setLocked(db, !!locked);

  const state = getState();
  broadcast("state", state);
  res.json(state);
});

app.listen(PORT, () => {
  console.log(`EuroVino Voting running on http://localhost:${PORT}`);
  console.log(`Admin:  http://localhost:${PORT}/admin`);
  console.log(`Public: http://localhost:${PORT}/public`);
});
