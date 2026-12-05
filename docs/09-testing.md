# Testing

## Backend unit tests

`backend/src/**/*.spec.ts` runs with Jest through `npm test` (ts-jest):

| Suite | What it covers |
| --- | --- |
| `src/config/env.spec.ts` | Required secrets, short `JWT_SECRET`, missing AI key/model, legacy OpenRouter aliases, `custom` provider without base URL, invalid provider |
| `src/ai/ai-provider.spec.ts` | Provider defaults (OpenRouter/OpenAI/Gemini), custom base URL, model fallback order and de-duplication, readable configuration errors |
| `src/agents/orchestrator.service.spec.ts` | Agent registry, keyword routing when the classifier fails, filtering invented agent kinds, comparison with too few documents, partial success with per-agent failure, error when every agent fails |

```bash
cd backend
npm test          # 3 suites, 19 tests
npm run test:cov  # coverage report in coverage/
```

The AI client is mocked in these tests: they verify routing, validation and
error handling, **not** live provider responses.

## Backend HTTP e2e tests

`backend/test/app.e2e-spec.ts` boots the real `AppModule` with supertest and
exercises HTTP behaviour end to end:

- `GET /api/health` — the database answers.
- `GET /api/agents` without a session — 401.
- `POST /api/auth/refresh` with a foreign `Origin` — 403 (origin guard); with the
  app origin — 401 (no refresh cookie).
- `GET /api/cron/purge` without the bearer secret — 401.
- Register a user, then `GET /api/agents` with the session cookie — 200 and a
  non-empty agent list.

It needs a **throwaway** PostgreSQL database with the schema applied. It never
reads `DATABASE_URL` from `.env`, so your development or production database
cannot be written to by the suite:

```bash
cd backend
DATABASE_URL="postgresql://user:pass@host:5432/documind_e2e" npx prisma db push
E2E_DATABASE_URL="postgresql://user:pass@host:5432/documind_e2e" npm run test:e2e
```

Without `E2E_DATABASE_URL` the suite is skipped (not failed), which is what CI
does — GitHub Actions does not provision a database service for it.

The suite builds the app the way `main.ts` does (`cookieParser`, global `api`
prefix), so session cookies behave exactly as in production.

Verified on 2026-12-05 against a throwaway Neon database (`documind_e2e`, on the
same project as the app database): `prisma db push` then `npm run test:e2e` —
**6/6 pass**. The application's own `neondb` database was never used by the test
run; create a separate database (or a Neon branch) for it, never the live one.

The AI provider and Cloudinary are dummy values in this suite; neither is called.

## Frontend tests

`frontend/**/*.test.ts(x)` runs with Jest and React Testing Library
(`next/jest` provides the SWC transform):

| Suite | What it covers |
| --- | --- |
| `src/lib/api.test.ts` | Response parsing, `ApiError` mapping, one refresh for concurrent 401s, retry after refresh, session-expired listeners, network failure |
| `src/lib/validation.test.ts` | Password, login and register schemas |
| `src/lib/utils.test.ts` | `safeNextPath` (open-redirect guard), `formatBytes`, `initials`, `plural` |
| `src/components/ui/button.test.tsx` | Render, disabled state while loading, variant/size classes |

```bash
cd frontend
npm test          # 4 suites, 26 tests
npm run test:watch
```

## CI

`.github/workflows/ci.yml` runs on every push to `main`/`master` and on pull
requests:

- **backend** — `npm ci`, `prisma generate`, `npm run build`, `npm run lint`,
  `npm test`, and `npm run test:e2e` (skipped without a database).
- **frontend** — `npm ci`, `npm run lint`, `npm test`, `npm run build`.

No secrets are required: unit tests, the frontend suite and the build all run
without a database, Cloudinary or an AI key.

## What is still not covered automatically

- Browser end-to-end tests (Playwright/Cypress). The frontend suite renders
  components in jsdom; it does not drive a real browser.
- Live AI provider behaviour and prompt quality.
- Load testing.
- Cloudinary upload/download against the real service.

## Verification still required on the buyer's environment

These need real accounts and infrastructure:

1. `prisma migrate deploy` on a clean database.
2. Register, login, refresh, logout; blocked-account rejection.
3. Upload PDF/DOCX/TXT, preview, extract, delete, restore from trash.
4. Analysis, chat streaming, search, AI Writer quota, category suggestion.
5. `POST /api/agents/run` for each agent kind, including a two-document
   comparison.
6. Sharing/permissions: viewer cannot edit, editor can, non-member gets 404.
7. Admin panel: overview, users, documents, AI usage, monitoring, feedback.
8. Origin guard: a mutation with a foreign `Origin` returns 403.
9. `GET /api/cron/purge` with and without the bearer secret.
10. Frontend production build and one full deploy.

## Manual verification performed in this handover

- `npx prisma generate` and `npm run build` (backend) succeed.
- `npm test` — 19/19 pass; `npm run test:e2e` — 6/6 pass against a throwaway
  Neon Postgres database (`documind_e2e`), and 6 skipped (exit 0) without
  `E2E_DATABASE_URL` as on CI.
- `npm run lint` (oxlint, type-aware) — clean.
- `npm test` (frontend) — 26/26 pass; `npm run build` succeeds.
- `npm run admin:create` with missing variables exits with a clear message
  (the full path against a real database must be run on the buyer's environment).
- `prisma validate` / the migration SQL for `20261130120000_agents` matches the
  schema (`AgentRun`, `AgentKind`, `AiFeature.AGENT`).

## Performance notes

- AI latency dominates response time; token usage and latency per call are in
  `AiUsage` and the admin analytics.
- Document text is chunked on upload, so long documents are handled without
  sending the whole file to the model.
- No load test has been run. If you expect high traffic, load-test the analysis
  and agent endpoints first — they are the expensive paths.
