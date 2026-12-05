# Environment configuration

The backend validates its whole environment with zod at boot
(`backend/src/config/env.ts`). If anything is missing or malformed the process
stops with a list of the exact variables and reasons — it never starts half
configured.

Start from `backend/.env.example` and `frontend/.env.example`. Never commit a
filled `.env`; both are git-ignored.

## Backend (`backend/.env`)

### Server

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `NODE_ENV` | no | `development` | `production` turns session cookies `Secure`. |
| `PORT` | no | `4000` | Change it if the port is busy or behind a proxy. An empty value or `0` falls back to `4000` instead of binding a random port. |
| `APP_NAME` | no | `DocuMind AI` | Product name sent to the AI provider. |
| `FRONTEND_URL` | no | `http://localhost:3000` | The only CORS origin, the origin allowed for state-changing requests, and the base for links in emails/redirects. Must be an exact origin, no trailing slash. |
| `CRON_SECRET` | no* | — | Bearer token for `GET /api/cron/purge`. Without it the purge endpoint stays closed. |

\* Strongly recommended in production; without a cleanup job trash items and old
logs accumulate.

### Database

| Variable | Required | Notes |
| --- | --- | --- |
| `DATABASE_URL` | yes | Pooled connection string used by the running API. |
| `DATABASE_URL_UNPOOLED` | no | Direct connection used by `prisma migrate deploy`. Falls back to the schema datasource when absent. |

### Authentication

| Variable | Required | Notes |
| --- | --- | --- |
| `JWT_SECRET` | yes | At least 32 characters. Rotating it signs every user out. |
| `JWT_ACCESS_EXPIRES_SECONDS` | no | Default `1800` (30 min). |
| `JWT_REFRESH_EXPIRES_DAYS` | no | Default `30`. |
| `REFRESH_GRACE_SECONDS` | no | Default `20`; window in which a just-rotated refresh token is still accepted. |

### Storage (Cloudinary)

| Variable | Required |
| --- | --- |
| `CLOUDINARY_CLOUD_NAME` | yes |
| `CLOUDINARY_API_KEY` | yes |
| `CLOUDINARY_API_SECRET` | yes |

Uploads are signed on the server and the files are stored in the Cloudinary
account. Any Cloudinary plan works; the free tier is enough for evaluation.

### AI provider

| Variable | Required | Notes |
| --- | --- | --- |
| `AI_PROVIDER` | no | `openrouter` (default), `openai`, `gemini`, `custom`. |
| `AI_API_KEY` | yes* | Key for the chosen provider. Never sent to the browser. |
| `AI_BASE_URL` | conditional | Required for `custom`; optional override for the built-ins. |
| `AI_MODEL` | yes* | Primary model id. |
| `AI_FALLBACK_MODELS` | no | Comma separated list tried when the primary fails. |
| `AI_REQUEST_TIMEOUT_MS` | no | Default `60000`. |
| `AI_MAX_DOCUMENT_CHARS` | no | Default `40000`; how much document text goes to the model. |
| `CHAT_CONTEXT_CHARS` | no | Default `12000`; context window for document chat. |
| `OPENROUTER_API_KEY`, `OPENROUTER_MODEL`, `OPENROUTER_FALLBACK_MODELS` | legacy | Still accepted as aliases so old deployments keep booting. |

\* One of `AI_API_KEY`/`OPENROUTER_API_KEY` and one of
`AI_MODEL`/`OPENROUTER_MODEL` is required.

See [05-ai-configuration.md](./05-ai-configuration.md) for provider recipes.

### Quotas

| Variable | Default | Meaning |
| --- | --- | --- |
| `GENERATE_GUEST_PER_BROWSER` | 3 | AI Writer runs per guest browser. |
| `GENERATE_GUEST_POOL` | 15 | Shared pool across all guests. |
| `GENERATE_USER_LIMIT` | 10 | Runs per signed-in user per period. |

Set them to `0`-safe values only through the schema rules (they must stay ≥ 1).

### Error and performance monitoring (optional)

| Variable | Required | Notes |
| --- | --- | --- |
| `OBSERVE_APP_KEY` | no | NestJS Observe app key ([observe.nestjs.com](https://observe.nestjs.com)). |
| `OBSERVE_APP_SECRET` | no | Paired secret, shown once when issued. |

`@nestjs/observe` is wired in `src/observability/observe.ts` and enabled only
when `NODE_ENV=production`. Without both credentials it records nothing and
sends nothing; with them it captures traces, errors, logs and runtime metrics.
Get the pair with `npx @nestjs/observe link` inside `backend/` (it writes them
to `.env`). The free plan allows 300k events/month.

### Admin bootstrap (command only)

`ADMIN_EMAIL`, `ADMIN_PASSWORD`, `ADMIN_NAME` are read by
`npm run admin:create`, never by the running server. See
[04-admin-setup.md](./04-admin-setup.md).

## Frontend (`frontend/.env.local`)

| Variable | Required | Default | Notes |
| --- | --- | --- | --- |
| `BACKEND_URL` | no | `http://localhost:4000` | Backend origin, no trailing slash. Read by `next.config.ts` for the `/api/:path*` rewrite, so it is fixed at build/start time. |
| `NEXT_PUBLIC_ERROR_REPORT_URL` | no | — | Browser errors (`error` and `unhandledrejection`) are POSTed here as JSON — a Sentry tunnel, an OTLP/HTTP collector or any endpoint that accepts a JSON body. Leave empty to log them to the console only. |

All browser requests are relative (`/api/...`), which keeps the session cookies
same-origin. That is why `FRONTEND_URL` (backend) and the browser origin must be
the same host the user visits.

## Production checklist

- `NODE_ENV=production` so cookies are `Secure` (requires HTTPS).
- Random `JWT_SECRET` (≥ 32 chars) and `CRON_SECRET` (≥ 16 chars).
- `FRONTEND_URL` set to the real https origin.
- `BACKEND_URL` set to the real backend origin.
- `AI_*` and `CLOUDINARY_*` values belong to the buyer, never the seller.
- No `.env` file inside the container images or the repository.
