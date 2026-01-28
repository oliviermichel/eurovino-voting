# EuroVino Voting (Eurovision-style wine scoring)

A lightweight web app for a wine evening where tables vote Eurovision-style and the audience sees a live scoreboard.

## Features
- 6 wines (countries) and 6–10 tables
- Each table assigns points: **12, 10, 8, 6, 4, 2**
- **Admin** view to register votes per table
- **Public** projector view with **live updates** (Server-Sent Events / SSE)
- Data persisted to **SQLite** (`db.sqlite`) so refreshes are safe

---

## Requirements
- Node.js 18+ recommended

---

## Quick start (from scratch)

1. Install dependencies:
   ```bash
   npm install
   ```

2. Initialize the database (creates `db.sqlite` and seeds example wines/tables):
   ```bash
   npm run init-db
   ```

3. Start the server:
   ```bash
   npm start
   ```

4. Open:
   - Admin: http://localhost:3000/admin
   - Public scoreboard (projector): http://localhost:3000/public

---

## How it works
- The server stores wines, tables, and votes in SQLite.
- Admin saves votes per table (one set per table, overwrite allowed unless locked).
- The public scoreboard listens on `/events` (SSE). Whenever votes change, the server broadcasts an update and the scoreboard refreshes instantly.

---

## Admin workflow
1. Go to `/admin`
2. (Optional) Use **Setup** to define wines and number of tables.
3. Select a table and assign wines to the point values (12/10/8/6/4/2).
4. Click **Save votes**. The public view updates immediately.
5. Use **Reset votes** to clear all voting (with confirmation).
6. Use **Lock/Unlock** to prevent/allow edits.

---

## Data notes
- Each table can vote once; saving again overwrites previous selections (unless locked).
- Validation prevents duplicate wines or duplicate point values in the same vote set.
- Ties are broken alphabetically by country name.

---

## Troubleshooting
- If you change the schema manually, delete `db.sqlite` and rerun:
  ```bash
  npm run init-db
  ```
- If port 3000 is in use, set `PORT`:
  ```bash
  PORT=4000 npm start
  ```

---

## License
MIT
