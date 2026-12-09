# Maintenance guide

## Logs

Both apps log to stdout/stderr (NestJS `Logger`, Next.js server logs). With
Docker:

```bash
docker compose logs -f backend
docker compose logs -f frontend
```

What to look for:

| Log line | Meaning |
| --- | --- |
| `AI provider "openrouter" ready (...) with models: ...` | Boot: provider resolved. |
| `Model X failed (429); falling back to Y` | Rate limit; verify the fallback list. |
| `Agent planning failed, using keyword routing` | Orchestrator classifier failed; agents still ran. |
| `Could not record AI usage: ...` | Analytics write failed; the feature itself still worked. |
| `Invalid environment variables:` | Boot refused — fix the listed variables. |

Errors returned to users are generic; the detail stays in the log on purpose.

Inside the app, two tables act as an audit trail: `AiUsage` (every model call)
and `ApiRequestLog` (every API request). Both are visible in the admin panel.

## Health and monitoring

- `GET /api/health` → `{"status":"ok","database":"up"}`. Point your uptime
  monitor (UptimeRobot, Betterstack, healthchecks.io) at it every minute.
- Admin → Monitoring shows database size, storage figures, failed uploads and
  the last purge result.
- Admin → System analytics shows request rate, status codes and slow endpoints.

### Error tracking

**Backend.** `@nestjs/observe` is wired in `src/observability/observe.ts`
(`ObserveModule.forRoot()` plus `NestFactory.create(..., { instrument })`) and
turns on only when `NODE_ENV=production` **and** `OBSERVE_APP_KEY` /
`OBSERVE_APP_SECRET` are set. It then reports traces, errors grouped by
fingerprint, logs and runtime metrics, with no span wiring:

```bash
cd backend
npx @nestjs/observe link      # writes OBSERVE_APP_KEY / OBSERVE_APP_SECRET to .env
```

Without credentials the app logs one startup line and sends nothing, so
nothing needs to be configured for local development.

**Frontend.** `ErrorReporter` (mounted in the root layout) captures `error` and
`unhandledrejection` events and POSTs them as JSON to
`NEXT_PUBLIC_ERROR_REPORT_URL` when that variable is set — a Sentry tunnel, an
OTLP/HTTP collector or any endpoint that accepts a JSON body. Without it the
errors only appear in the browser console. Because it is a `NEXT_PUBLIC_`
variable it is baked in at build time: set it before `npm run build`.

## Scheduled cleanup

`POST /api/cron/purge` (bearer `CRON_SECRET`) removes:

- trash items past their retention window,
- expired conversion jobs,
- old generation logs,
- expired/revoked refresh tokens.

Schedule it daily:

- Docker/VPS: cron entry from [03-deployment.md](./03-deployment.md).
- Vercel: `backend/vercel.json` already registers `0 3 * * *`.
- Render/Railway: their cron job feature, same curl command.

Lazy cleanup also runs when a user opens trash, so the endpoint is a safety net,
not the only mechanism.

## Storage management

Uploaded files live in Cloudinary under the app's folder. The database stores
metadata and extracted text only.

- Deleting a document in the UI removes the Cloudinary asset and the row.
- Trash items keep the asset until purge — check Cloudinary usage before
  changing the retention window.
- To free space quickly, empty trash as an admin or lower the retention window
  in the server code, then run the purge endpoint.
- Maximum upload size is 5 MB and limited to PDF, DOCX, TXT; signatures are
  validated, so renamed files are rejected.

## Database maintenance

- Size: `SELECT pg_size_pretty(pg_database_size(current_database()));`
- Longest tables: `AiUsage` and `ApiRequestLog` grow with traffic. Both are
  pruned by the cleanup job; you can also archive them monthly:
  `DELETE FROM "ApiRequestLog" WHERE "createdAt" < now() - interval '90 days';`
- `VACUUM (ANALYZE);` monthly on self-hosted PostgreSQL.
- Backups: `npm run backup:db` (see [02-database.md](./02-database.md)). Test
a restore with `npm run restore:db -- <snapshot.json.gz> --yes` quarterly,
preferably into a scratch database first.

## Rotating secrets

| Secret | Effect | Steps |
| --- | --- | --- |
| `JWT_SECRET` | Every session is invalidated | Change, restart, ask users to sign in |
| `OPENROUTER_API_KEY` | New provider key | Change, restart, run one analysis |
| `CLOUDINARY_API_SECRET` | New upload signing key | Change in Cloudinary + env, restart |
| `CRON_SECRET` | Cleanup endpoint token | Change both the env and the cron job |
| Admin password | Account access | Sign in → Settings → change password, or `npm run admin:create` |

## Troubleshooting

| Symptom | Likely cause | Fix |
| --- | --- | --- |
| Backend exits at boot with "Invalid environment variables" | Missing/short value | Read the list in the error; compare with `backend/.env.example` |
| Browser gets CORS errors | `FRONTEND_URL` ≠ the origin in the address bar | Set it exactly (scheme + host + port), restart |
| `403 This request came from a site that is not allowed` | A mutation sent an `Origin` different from `FRONTEND_URL` | Fix the origin, or use the app's own domain |
| Everything redirects to `/login` | `JWT_SECRET` changed or cookies blocked | Sign in again; ensure HTTPS with `NODE_ENV=production` (Secure cookies) |
| AI features return 502/503 | Provider key, credits or rate limit | Check the boot log and the provider dashboard |
| Agent request fails with "needs more documents" | Comparison picked with < 2 documents | Add a second document or pick another agent |
| Uploads fail | Cloudinary keys wrong, or file > 5 MB / unsupported type | Fix keys; convert the file |
| Purge returns 401/403 | `CRON_SECRET` missing or mismatched | Set it in env and in the cron header |
| Frontend shows old data after a deploy | Stale `.next` cache | Rebuild the frontend image/artifact |

## Upgrade procedure

1. Back up the database.
2. Pull the new code / image.
3. `npx prisma migrate deploy`.
4. Restart backend, then frontend.
5. Hit `/api/health`, sign in, run one AI analysis.
6. Watch logs for five minutes.
