import pg from "pg";
const url = process.argv[2];
const c = new pg.Client({ connectionString: url, connectionTimeoutMillis: 20000 });
const t = setTimeout(() => { console.log("TIMEOUT"); process.exit(2); }, 25000);
try {
  await c.connect();
  const r = await c.query("select current_database() db, count(*)::int from documents");
  console.log("OK", JSON.stringify(r.rows[0]));
  await c.end();
} catch (e) {
  console.log("ERR", e.message);
}
clearTimeout(t);
