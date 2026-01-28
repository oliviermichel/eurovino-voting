const { openDb, migrate, setLocked, DB_PATH } = require("../db");

function seed(db) {
  // Example 6 wines (countries) - adjust in /admin Setup any time.
  const wines = [
    { country: "France", wine: "Bourgogne Blanc", flag: "🇫🇷" },
    { country: "Italy", wine: "Chianti Classico", flag: "🇮🇹" },
    { country: "Spain", wine: "Rioja Crianza", flag: "🇪🇸" },
    { country: "Sweden", wine: "Nordic White", flag: "🇸🇪" },
    { country: "Portugal", wine: "Douro Red", flag: "🇵🇹" },
    { country: "Germany", wine: "Riesling Kabinett", flag: "🇩🇪" },
  ];

  const insertWine = db.prepare("INSERT INTO wines(country_name, wine_name, flag_emoji) VALUES (?,?,?)");
  const insertTable = db.prepare("INSERT INTO tables(name) VALUES (?)");

  // Clear existing
  db.exec("DELETE FROM votes; DELETE FROM tables; DELETE FROM wines;");

  const tx = db.transaction(() => {
    for (const w of wines) insertWine.run(w.country, w.wine, w.flag);
    for (let i = 1; i <= 8; i++) insertTable.run(`Table ${i}`);
    setLocked(db, false);
  });
  tx();
}

function main() {
  const db = openDb();
  migrate(db);
  seed(db);
  db.close();
  console.log(`Database initialized and seeded: ${DB_PATH}`);
}

main();
