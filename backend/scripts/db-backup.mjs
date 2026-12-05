#!/usr/bin/env node
/**
 * Logical PostgreSQL backup without pg_dump — pure Node (`pg` only).
 *
 *   npm run backup:db
 *
 * Reads DATABASE_URL_UNPOOLED (preferred) or DATABASE_URL and writes a gzipped
 * JSON snapshot into BACKUP_DIR (default `backups/`):
 *
 *   { format: "documind-json-backup", version: 1, createdAt, database,
 *     tables: [ { name, columns: [{ name, type, notNull }], rowCount, rows: [...] } ] }
 *
 * Every table is read inside ONE repeatable-read, read-only transaction, so the
 * snapshot is consistent (no half-written relations). Values keep their Postgres
 * types: timestamps become ISO strings, json/jsonb stay native JSON, bytea is
 * base64 with a `__bytes__` marker.
 *
 * This needs only a network connection and the `pg` driver that the API already
 * depends on, so it works on machines without the PostgreSQL client tools.
 * No external commands are run.
 *
 * Restore with `npm run restore:db -- <file> --yes` (see scripts/db-restore.mjs).
 * The snapshot contains DATA ONLY; the schema is created by Prisma.
 */
import { createWriteStream, mkdirSync, readdirSync, rmSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { createGzip } from 'node:zlib';
import pg from 'pg';

const FORMAT = 'documind-json-backup';
const VERSION = 1;

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error(
    'DATABASE_URL_UNPOOLED (or DATABASE_URL) is not set. Add it to backend/.env.',
  );
  process.exit(1);
}

const dir = resolve(process.env.BACKUP_DIR || 'backups');
const keep = Number.parseInt(process.env.BACKUP_KEEP || '14', 10);
mkdirSync(dir, { recursive: true });

const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
const file = join(dir, `documind-${stamp}.json.gz`);

/**
 * Timestamps and json values are read as TEXT so the snapshot keeps their exact
 * representation (a `timestamp` read as a JS Date would shift by the local UTC
 * offset, and a JSON string column would be ambiguous).
 */
const readAsText = (type) => /^(timestamp|date|time)|^json/.test(type);

/** Safety net for remaining types: bytea → base64 marker, bigint → string. */
const encodeValue = (_key, value) => {
  if (typeof value === 'bigint') return value.toString();
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return { __bytes__: value.toString('base64') };
  return value;
};

const client = new pg.Client({ connectionString: url });

const listTables = async () => {
  const { rows } = await client.query(`
    SELECT c.oid, c.relname AS name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      -- Prisma's own bookkeeping is rebuilt by prisma migrate deploy;
      -- restoring a stale copy of it would only confuse the migration engine.
      AND c.relname <> '_prisma_migrations'
    ORDER BY c.relname
  `);
  return rows;
};

const listColumns = async (oid) => {
  const { rows } = await client.query(
    `SELECT a.attname AS name,
            format_type(a.atttypid, a.atttypmod) AS type,
            a.attnotnull AS "notNull"
     FROM pg_attribute a
     WHERE a.attrelid = $1 AND a.attnum > 0 AND NOT a.attisdropped
     ORDER BY a.attnum`,
    [oid],
  );
  return rows;
};

const quoteIdent = (name) => `"${String(name).replace(/"/g, '""')}"`;

const main = async () => {
  await client.connect();

  const out = createWriteStream(file);
  const gzip = createGzip({ level: 9 });
  gzip.pipe(out);
  const done = new Promise((res, rej) => {
    out.on('finish', res);
    out.on('error', rej);
    gzip.on('error', rej);
  });
  const write = (text) =>
    new Promise((res) => {
      if (gzip.write(text)) res();
      else gzip.once('drain', res);
    });

  const totalRows = {};
  try {
    // Consistent snapshot across every table.
    await client.query('BEGIN');
    await client.query('SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY');

    const database = (await client.query('SELECT current_database() AS name')).rows[0]
      .name;
    const tables = await listTables();

    await write(
      `{"format":${JSON.stringify(FORMAT)},"version":${VERSION},` +
        `"createdAt":${JSON.stringify(new Date().toISOString())},` +
        `"database":${JSON.stringify(database)},"tables":[`,
    );

    for (const [index, table] of tables.entries()) {
      const columns = await listColumns(table.oid);
      const select = columns
        .map((c) =>
          readAsText(c.type)
            ? `${quoteIdent(c.name)}::text AS ${quoteIdent(c.name)}`
            : quoteIdent(c.name),
        )
        .join(', ');
      const { rows } = await client.query(
        `SELECT ${select} FROM ${quoteIdent(table.name)}`,
      );
      const encoded = rows.map((row) =>
        JSON.stringify(row, encodeValue),
      );
      totalRows[table.name] = rows.length;
      if (index > 0) await write(',');
      await write(
        `\n{"name":${JSON.stringify(table.name)},` +
          `"rowCount":${rows.length},` +
          `"columns":${JSON.stringify(columns)},` +
          `"rows":[${encoded.join(',')}]}`,
      );
      console.log(`  ${table.name}: ${rows.length} rows`);
    }

    await write('\n]}\n');
    await client.query('COMMIT');

    await new Promise((res) => gzip.end(res));
    await done;
  } catch (error) {
    gzip.destroy();
    out.destroy();
    rmSync(file, { force: true });
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end().catch(() => {});
  }

  const bytes = statSync(file).size;
  const rows = Object.values(totalRows).reduce((sum, n) => sum + n, 0);
  console.log(
    `Backup written: ${file} (${(bytes / 1024).toFixed(1)} KB, ${Object.keys(totalRows).length} tables, ${rows} rows)`,
  );

  // Retention: keep the newest `keep` snapshots, delete the rest.
  const snapshots = readdirSync(dir)
    .filter((name) => name.startsWith('documind-') && name.endsWith('.json.gz'))
    .sort()
    .reverse();
  for (const stale of snapshots.slice(keep)) {
    rmSync(join(dir, stale));
    console.log(`Removed old backup: ${stale}`);
  }
};

main().catch((error) => {
  console.error(`Backup failed: ${error.message}`);
  process.exit(1);
});
