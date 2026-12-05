# Database setup, migrations and backups

DocuMind AI stores everything except uploaded files in PostgreSQL through
Prisma 7. Uploaded files live in Cloudinary; the database keeps their metadata
and extracted text.

## 1. Create the database

Any PostgreSQL 14+ server works (self-hosted, Neon, Supabase, RDS, Azure).

```sql
CREATE DATABASE documind;
CREATE USER documind WITH ENCRYPTED PASSWORD 'change-me';
GRANT ALL PRIVILEGES ON DATABASE documind TO documind;
\c documind
GRANT ALL ON SCHEMA public TO documind;
```

Then set `DATABASE_URL` (and `DATABASE_URL_UNPOOLED` for migrations when your
provider offers a separate direct endpoint):

```
DATABASE_URL=postgresql://documind:change-me@host:5432/documind?sslmode=require
```

## 2. Apply the schema

```bash
cd backend
npm install          # postinstall runs `prisma generate`
npx prisma migrate deploy
```

`migrate deploy` applies every migration in
`backend/prisma/migrations/` in order and is safe to run repeatedly. On a clean
database this creates the whole schema, including the AI agent tables
(`20261130120000_agents`).

Verify:

```bash
npx prisma migrate status
curl http://localhost:4000/api/health   # {"status":"ok","database":"up"}
```

## 3. Create the first admin

No admin account is seeded by the migrations — the previous hardcoded
promotion was removed so the software is not tied to any developer account.

```bash
ADMIN_EMAIL=owner@example.com \
ADMIN_PASSWORD='a-long-random-password' \
ADMIN_NAME=Owner \
npm run admin:create
```

The script is idempotent (upsert on email) and promotes an existing account to
`ADMIN` if the email already exists. See [04-admin-setup.md](./04-admin-setup.md).

## 4. Managing schema changes later

```bash
# after editing prisma/schema.prisma
npx prisma migrate dev --name describe_the_change   # dev only, creates SQL
npx prisma migrate deploy                           # apply on servers
```

Never edit a migration that a production database has already applied —
create a new one instead. (This handover release did edit the old
`20261121140000_admin_panel` migration to delete a developer email; a database
that already applied it is unaffected, but a local `prisma migrate dev` may
report a changed checksum. In that case run `prisma migrate resolve --applied
20261121140000_admin_panel`, or start from a fresh database.)

## 5. Backup

```bash
cd backend
npm run backup:db
```

`scripts/db-backup.mjs` is **pure Node** — it uses the `pg` driver the API
already depends on, so it needs **no `pg_dump` and no PostgreSQL client tools**,
only the connection string. It reads every table inside one `REPEATABLE READ`,
read-only transaction (a consistent snapshot) and writes a gzipped JSON file:
`backups/documind-<timestamp>.json.gz`.

- **Data only.** The schema comes from Prisma, not from the snapshot. All
  `public` tables are included except `_prisma_migrations` (Prisma's own
  bookkeeping, which `prisma migrate deploy` owns).
- **No type drift.** Timestamps/dates and `json`/`jsonb` values are read as
  text, so nothing shifts by the server's time zone or gets re-quoted; `bytea`
  is stored as base64.
- **Inspectable.** It is plain gzipped JSON:
  `gunzip -c backups/documind-*.json.gz | jq '.tables[] | {name, rowCount}'`.
- Every table's row count is printed as the backup runs.

| Variable | Default | Meaning |
| --- | --- | --- |
| `BACKUP_DIR` | `backups` | Where snapshots are written (git-ignored). |
| `BACKUP_KEEP` | `14` | How many snapshots to keep; older ones are deleted. |

Daily at 03:15 with cron (Linux/macOS):

```cron
15 3 * * * cd /srv/documind/backend && /usr/bin/npm run backup:db >> /var/log/documind-backup.log 2>&1
```

On Windows, run the same command from Task Scheduler with
`npm run backup:db` in `backend/`. Copy the dumps off the machine (object
storage, another disk) — a backup on the same disk is not a backup.

Cloud providers (Neon, Supabase, RDS) offer managed PITR/backups — enable them
as well and keep one off-provider copy.

## 6. Restore

```bash
cd backend
npx prisma migrate deploy          # 1. target schema must exist first
npm run restore:db -- backups/documind-2026-12-05T03-15-00.json.gz --yes
```

`scripts/db-restore.mjs` is pure Node too. Against the database in
`DATABASE_URL_UNPOOLED`/`DATABASE_URL` it:

1. checks that every table and column in the snapshot exists (and stops with a
   readable list if the schema is older than the snapshot),
2. `TRUNCATE ... RESTART IDENTITY CASCADE` those tables,
3. inserts the rows parents-first, following the foreign-key graph,
4. resets sequences used by serial/identity columns,

all inside **one transaction** — if anything fails, the target is rolled back and
left exactly as it was. It refuses to run without `--yes`
(or `CONFIRM_RESTORE=yes`).

The snapshot holds no schema, so prepare the schema first: `npx prisma migrate
deploy` in production, or `npx prisma db push` on a scratch database. Restore
into a staging database first when you can — only that one command points at the
staging URL:

```bash
DATABASE_URL_UNPOOLED=postgresql://user:pass@host:5432/documind_restore \
  npm run restore:db -- backups/documind-2026-12-05.json.gz --yes
```

A restore replaces the target's contents: rows created after the snapshot are
gone, and rows missing from it are not re-created. Then start the API and check
`GET /api/health`.

Uploaded files are **not** in the database. Back up the Cloudinary account
separately (Cloudinary dashboard → export, or re-upload from your own copy), or
point `CLOUDINARY_*` at a paid plan with its own backups.

## 7. Recovery checks before handover

1. Restore the dump into a staging database.
2. Point `DATABASE_URL` at it and boot the backend.
3. `GET /api/health` returns `{"status":"ok","database":"up"}`.
4. Sign in, open a document, run one analysis.
5. Point the app back at the production database.

**Performed during this handover (2026-12-05), against the real Neon project but
never against the live `neondb` data:**

1. `npm run backup:db` on the production database (read-only) → 29 tables,
   496 rows, 26.7 KB.
2. A scratch database `documind_restore` was created on the same Neon project,
   schema applied with `prisma db push`.
3. `npm run restore:db -- <snapshot> --yes` → 496 rows restored in one
   transaction.
4. Every table compared row by row, column by column (values keyed by column
   name, not physical position) → **0 differences** across all 16 non-empty
   tables, counts included.
5. The scratch database was then deleted again.

Not exercised in that drill: booting the API against the restored database
(steps 2–4 above). Do that once on the buyer's infrastructure — it takes a
minute and it is the only step that also checks `CLOUDINARY_*` and the AI key.
Note that the restored database points at the same Cloudinary account, so
uploaded files are already there; on a different Cloudinary account the
`fileUrl`/`publicId` columns will point at files that account cannot read.
