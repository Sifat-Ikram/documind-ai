/**
 * Creates (or promotes) an administrator from environment variables instead of
 * a hardcoded email:
 *
 *   ADMIN_EMAIL=you@example.com ADMIN_PASSWORD='a-long-random-password' npm run admin:create
 *
 * Uses plain SQL through `pg` so it works straight after `prisma migrate deploy`
 * without a build step. Safe to run more than once; it never prints the password.
 */
import 'dotenv/config';
import { randomUUID } from 'node:crypto';
import { hash } from 'bcryptjs';
import pg from 'pg';

const MIN_PASSWORD_LENGTH = 8;

async function main() {
  const email = (process.env.ADMIN_EMAIL ?? '').trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD ?? '';
  const name = (process.env.ADMIN_NAME ?? 'Administrator').trim();
  const connectionString = process.env.DATABASE_URL;

  if (!email || !email.includes('@')) {
    throw new Error('Set ADMIN_EMAIL to the admin account email.');
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    throw new Error(
      `Set ADMIN_PASSWORD to at least ${MIN_PASSWORD_LENGTH} characters (use a long random password).`,
    );
  }
  if (!connectionString) {
    throw new Error('DATABASE_URL is not set.');
  }

  const client = new pg.Client({
    connectionString,
    ssl: /sslmode=(require|verify)/.test(connectionString)
      ? { rejectUnauthorized: false }
      : undefined,
  });

  await client.connect();
  try {
    const passwordHash = await hash(password, 10);
    const { rows } = await client.query(
      `INSERT INTO "User" ("id", "name", "email", "password", "role", "updatedAt")
       VALUES ($1, $2, $3, $4, 'ADMIN', NOW())
       ON CONFLICT ("email") DO UPDATE
         SET "role" = 'ADMIN',
             "password" = EXCLUDED."password",
             "isBlocked" = false,
             "blockedAt" = NULL,
             "updatedAt" = NOW()
       RETURNING "id", "role", (xmax = 0) AS inserted`,
      [randomUUID(), name || 'Administrator', email, passwordHash],
    );

    const row = rows[0];
    console.log(
      row?.inserted
        ? `Created admin account ${email}.`
        : `Updated ${email}: role ADMIN and a new password.`,
    );
    console.log('Sign in at /login, then open /admin.');
  } finally {
    await client.end();
  }
}

void main().catch((error) => {
  console.error(
    `Could not set up the admin account: ${
      error instanceof Error ? error.message : String(error)
    }`,
  );
  process.exitCode = 1;
});
