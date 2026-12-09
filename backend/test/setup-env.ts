/**
 * Environment for the e2e suite. Values are set before AppModule is imported so
 * ConfigModule validates them instead of failing on a missing secret, and they
 * take precedence over anything in `backend/.env` (ConfigModule does not
 * overwrite variables that already exist).
 *
 * The suite only runs against a throwaway database: set E2E_DATABASE_URL.
 * DATABASE_URL is always redirected here, so `backend/.env` can never point the
 * tests at a development or production database.
 */
const setIfMissing = (key: string, value: string) => {
  if (!process.env[key]) process.env[key] = value;
};

process.env.NODE_ENV = 'test';
// Some shells export PORT=0; the app never listens in these tests.
process.env.PORT = '4000';

// `||` (not `??`) so an empty E2E_DATABASE_URL still yields a valid, unreachable
// connection string instead of failing environment validation.
process.env.DATABASE_URL =
  process.env.E2E_DATABASE_URL ||
  'postgresql://e2e:e2e@127.0.0.1:1/documind_e2e_skipped';
process.env.DATABASE_URL_UNPOOLED = process.env.DATABASE_URL;

setIfMissing('JWT_SECRET', 'e2e-only-secret-that-is-at-least-32-characters-long');
setIfMissing('CRON_SECRET', 'e2e-cron-secret-0123456789');
setIfMissing('FRONTEND_URL', 'http://localhost:3000');

// Dummy third-party credentials: the suite never calls these services.
setIfMissing('CLOUDINARY_CLOUD_NAME', 'e2e-cloud');
setIfMissing('CLOUDINARY_API_KEY', 'e2e-key');
setIfMissing('CLOUDINARY_API_SECRET', 'e2e-secret');
setIfMissing('AI_PROVIDER', 'openrouter');
setIfMissing('OPENROUTER_API_KEY', 'sk-or-e2e-placeholder');
setIfMissing('OPENROUTER_MODEL', 'e2e/placeholder-model');
