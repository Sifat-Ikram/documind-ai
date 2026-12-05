#!/usr/bin/env node
/**
 * Restore a snapshot created by `npm run backup:db` — pure Node (`pg` only).
 *
 *   npm run restore:db -- backups/documind-2026-12-05T03-15-00.json.gz --yes
 *
 * What it does, in ONE transaction against the target database:
 *   1. checks that every table/column in the snapshot exists (schema first!)
 *   2. TRUNCATE ... RESTART IDENTITY CASCADE the snapshot's tables
 *   3. inserts the rows parents-first, following the foreign-key graph
 *   4. resets sequences used by serial/identity columns
 *   5. COMMIT — a failure rolls everything back, leaving the target untouched
 *
 * The snapshot holds DATA ONLY. Prepare the schema before restoring, e.g.
 *   npx prisma migrate deploy   (or `prisma db push` on a scratch database)
 *
 * Requires confirmation: pass --yes (or CONFIRM_RESTORE=yes).
 */
import { existsSync, readFileSync } from 'node:fs';
import { extname, resolve } from 'node:path';
import { gunzipSync } from 'node:zlib';
import pg from 'pg';

const FORMAT = 'documind-json-backup';
const VERSION = 1;

const args = process.argv.slice(2);
const file = args.find((arg) => !arg.startsWith('--'));
const confirmed = args.includes('--yes') || process.env.CONFIRM_RESTORE === 'yes';

if (!file) {
  console.error(
    'Usage: npm run restore:db -- path/to/documind-YYYY-MM-DDThh-mm-ss.json.gz --yes',
  );
  process.exit(1);
}

const path = resolve(file);
if (!existsSync(path)) {
  console.error(`Snapshot not found: ${path}`);
  process.exit(1);
}

const url = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
if (!url) {
  console.error(
    'DATABASE_URL_UNPOOLED (or DATABASE_URL) is not set. Add it to backend/.env.',
  );
  process.exit(1);
}

if (!confirmed) {
  console.error(
    'This replaces the current contents of the target database.\n' +
      'Re-run with --yes (or CONFIRM_RESTORE=yes) once you are sure:\n' +
      `  npm run restore:db -- ${file} --yes`,
  );
  process.exit(1);
}

const quoteIdent = (name) => `"${String(name).replace(/"/g, '""')}"`;

/** Identity/serial columns are the only ones needing a sequence touch-up. */
const listSequences = async (client) => {
  const { rows } = await client.query(`
    SELECT c.relname AS table_name, a.attname AS column_name
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    JOIN pg_attribute a ON a.attrelid = c.oid
    JOIN pg_attrdef d ON d.adrelid = c.oid AND d.adnum = a.attnum
    WHERE n.nspname = 'public' AND c.relkind = 'r'
      AND a.attnum > 0 AND NOT a.attisdropped
      AND pg_get_expr(d.adbin, d.adrelid) LIKE 'nextval%'
  `);
  return rows;
};

/** Parents before children, from the target database's foreign keys. */
const orderByForeignKeys = async (client, names) => {
  const { rows } = await client.query(`
    SELECT c.conrelid::regclass::text AS child,
           c.confrelid::regclass::text AS parent
    FROM pg_constraint c
    JOIN pg_namespace n ON n.oid = c.connamespace
    WHERE c.contype = 'f' AND n.nspname = 'public'
  `);
  const parents = new Map(names.map((name) => [name, new Set()]));
  const clean = (name) => name.replace(/^public\./, '').replace(/"/g, '');
  for (const row of rows) {
    const child = clean(row.child);
    const parent = clean(row.parent);
    if (child === parent) continue;
    if (parents.has(child) && parents.has(parent)) parents.get(child).add(parent);
  }

  const ordered = [];
  const remaining = new Set(names);
  while (remaining.size > 0) {
    const ready = [...remaining].filter((name) =>
      [...parents.get(name)].every((parent) => !remaining.has(parent)),
    );
    if (ready.length === 0) {
      // Cycle in the FK graph: fall back to plain order, FK checks still apply.
      ordered.push(...remaining);
      break;
    }
    for (const name of ready) {
      ordered.push(name);
      remaining.delete(name);
    }
  }
  return ordered;
};

const loadSnapshot = () => {
  const raw = readFileSync(path);
  const text =
    extname(path) === '.gz' ? gunzipSync(raw).toString('utf8') : raw.toString('utf8');
  const data = JSON.parse(text);
  if (data.format !== FORMAT || data.version !== VERSION) {
    throw new Error(
      `Unsupported snapshot format (${data.format} v${data.version}); expected ${FORMAT} v${VERSION}.`,
    );
  }
  return data;
};

const main = async () => {
  const snapshot = loadSnapshot();
  const client = new pg.Client({ connectionString: url });
  await client.connect();

  try {
    const { rows: existing } = await client.query(`
      SELECT table_name AS name, column_name AS column
      FROM information_schema.columns
      WHERE table_schema = 'public'
    `);
    const available = new Map();
    for (const row of existing) {
      if (!available.has(row.name)) available.set(row.name, new Set());
      available.get(row.name).add(row.column);
    }

    const missing = [];
    for (const table of snapshot.tables) {
      if (!available.has(table.name)) {
        missing.push(`table ${table.name}`);
        continue;
      }
      const columns = available.get(table.name);
      for (const column of table.columns) {
        if (!columns.has(column.name)) {
          missing.push(`column ${table.name}.${column.name}`);
        }
      }
    }
    if (missing.length > 0) {
      throw new Error(
        `The target schema does not match the snapshot:\n  ${missing.join('\n  ')}\n` +
          'Run `npx prisma migrate deploy` (or `prisma db push`) against the target first.',
      );
    }

    const tables = snapshot.tables.map((table) => table.name);
    const order = await orderByForeignKeys(client, tables);
    const byName = new Map(snapshot.tables.map((table) => [table.name, table]));

    await client.query('BEGIN');
    await client.query('SET CONSTRAINTS ALL IMMEDIATE');

    // Start from an empty schema so the rows go back exactly as they were.
    const truncate = tables.map(quoteIdent).join(', ');
    await client.query(`TRUNCATE TABLE ${truncate} RESTART IDENTITY CASCADE`);

    let restored = 0;
    for (const name of order) {
      const table = byName.get(name);
      if (!table || table.rows.length === 0) continue;
      const columns = table.columns.map((column) => column.name);
      const columnList = columns.map(quoteIdent).join(', ');
      const decoders = table.columns.map((column) => decoderFor(column.type));
      // 65535 bind parameters per statement → cap the batch by column count.
      const perBatch = Math.max(1, Math.floor(60000 / columns.length));

      for (let start = 0; start < table.rows.length; start += perBatch) {
        const batch = table.rows.slice(start, start + perBatch);
        const params = [];
        const tuples = batch.map((row) => {
          const placeholders = columns.map((column, index) => {
            params.push(decoders[index](row[column]));
            return `$${params.length}`;
          });
          return `(${placeholders.join(', ')})`;
        });
        await client.query(
          `INSERT INTO ${quoteIdent(name)} (${columnList}) VALUES ${tuples.join(', ')}`,
          params,
        );
        restored += batch.length;
      }
      console.log(`  ${name}: ${table.rows.length} rows`);
    }

    // Keep sequences (if any) ahead of the restored rows.
    const sequences = await listSequences(client);
    for (const sequence of sequences) {
      if (!tables.includes(sequence.table_name)) continue;
      await client.query(
        `SELECT setval(pg_get_serial_sequence($1, $2),
                       COALESCE((SELECT MAX(${quoteIdent(sequence.column_name)})
                                 FROM ${quoteIdent(sequence.table_name)}), 0) + 1,
                       false)`,
        [`public.${quoteIdent(sequence.table_name)}`, sequence.column_name],
      );
    }

    await client.query('COMMIT');

    console.log(
      `Restore finished into "${snapshot.database}" → target: ${restored} rows, ${tables.length} tables (snapshot from ${snapshot.createdAt}).`,
    );
    console.log('Verify with:');
    console.log('  npx prisma migrate deploy');
    console.log('  curl http://localhost:4000/api/health');
  } catch (error) {
    await client.query('ROLLBACK').catch(() => {});
    throw error;
  } finally {
    await client.end().catch(() => {});
  }
};

/**
 * Snapshot values are JSON; only bytea needs rehydrating from its base64 marker.
 * Timestamps, dates, json/jsonb, numerics and arrays were stored as TEXT, so
 * Postgres casts the bind parameters back to the column type on its own.
 */
const decoderFor = (type) => (value) => {
  if (value === undefined || value === null) return null;
  if (type === 'bytea') {
    return Buffer.from(value.__bytes__ ?? '', 'base64');
  }
  return value;
};

main().catch((error) => {
  console.error(`Restore failed: ${error.message}`);
  process.exitCode = 1;
});
