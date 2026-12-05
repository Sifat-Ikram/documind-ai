# Deployment guide

The two apps deploy independently and only need each other's origin:

```
Browser ──https──> frontend (Next.js) ──/api/* rewrite──> backend (NestJS) ──> PostgreSQL
                                                              └──> Cloudinary + AI provider
```

There is no dependency on the original developer's Vercel account, database,
Cloudinary account or AI key. Everything below uses buyer-owned infrastructure.

Pick **one** of the two paths:

- **A. Docker Compose** (fastest, single server)
- **B. Managed hosting** (Vercel/Netlify for the frontend, any Node 24 host for the API)

---

## A. Docker Compose (self-hosted)

`docker-compose.yml` in the repository root runs PostgreSQL, the API and the
frontend.

```bash
cp backend/.env.example backend/.env       # fill in AI + Cloudinary keys
cp frontend/.env.example frontend/.env.local

docker compose up -d --build
docker compose ps
```

What happens:

1. `db` starts PostgreSQL 16 and becomes healthy.
2. `migrate` runs `prisma migrate deploy` against it.
3. `backend` builds and starts on port 4000.
4. `frontend` builds with `BACKEND_URL=http://backend:4000` and starts on 3000.

Set `FRONTEND_URL` and `BACKEND_URL` in the two env files to the public origins
before exposing the stack.

### TLS / domain

Put a reverse proxy in front of both containers (Caddy example):

```
app.example.com {
    reverse_proxy 127.0.0.1:3000
}
api.example.com {
    reverse_proxy 127.0.0.1:4000
}
```

or serve both from one host with an Nginx location block that proxies `/` to
3000 and `/api/` to 4000. With HTTPS enabled, set `NODE_ENV=production` so the
session cookies become `Secure`.

### Scheduled cleanup without Vercel

`backend/vercel.json` only matters on Vercel. On your own server use cron:

```cron
0 3 * * * curl -fsS -H "Authorization: Bearer $CRON_SECRET" https://api.example.com/api/cron/purge
```

Prefer the header form (`Authorization: Bearer ...`); the endpoint validates
that secret and rejects everything else.

---

## B. Managed hosting

### Backend (Node 24 host: Render, Railway, Fly.io, VPS, Azure, ECS)

Requirements: Node 24, outbound internet, a PostgreSQL connection string.

```
Build command:  npm ci && npx prisma generate && npm run build
Start command:  node dist/main
Health check:   GET /api/health
```

Set every variable from [01-environment.md](./01-environment.md). Run
`npx prisma migrate deploy` once per release against the direct database URL.
If your host does not run migrations for you, run them from CI or a one-off
shell before starting the new version.

The platform must send `X-Forwarded-*` headers and the app trusts the first
proxy (`trust proxy`), so rate limiting sees real client IPs.

### Frontend (Vercel, Netlify, Node host)

Requirements: Node 20+, `BACKEND_URL` at build time.

```
Build command:  npm ci && npm run build
Start command:  npm run start
Output:         .next
```

`BACKEND_URL` is baked into the `/api/:path*` rewrite, so changing the backend
origin requires a rebuild. That is why the browser never needs to know the API
host and cookies stay same-origin.

Set the backend's `FRONTEND_URL` to the exact frontend origin — CORS, the cookie
policy and the origin guard all compare against it.

---

## Admin and cleanup on a new environment

```bash
cd backend
npx prisma migrate deploy
ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='long-random-password' npm run admin:create
```

Then open `/login`, sign in and go to `/admin`.

## Production verification checklist

Run these against the deployed origins, in order:

1. `GET https://api.example.com/api/health` → `{"status":"ok","database":"up"}`.
2. `GET https://app.example.com/` renders the landing page (no console errors).
3. Register a normal user, upload a PDF and open it.
4. Run one AI analysis (proves the AI provider key works).
5. Run one agent request: `POST /api/agents/run` with a document id.
6. Sign in as the admin and open `/admin` (overview numbers load).
7. Sign out; confirm `/admin` and `/dashboard` redirect to `/login`.
8. Upload a file over 5 MB and confirm it is rejected.
9. Trigger `GET /api/cron/purge` without the secret and confirm a 401.
10. Wait for one cleanup cron run and check the logs.

Checks 1–2 and the build were verified locally in this handover; 3–10 need the
buyer's own infrastructure, accounts and domain, so they must be repeated after
deployment.

## Rollback

- **Code:** redeploy the previous image/build artifact.
- **Database:** migrations are additive in this release (`AgentRun` table,
  `AGENT` enum value), so the previous app version keeps working after an
  upgrade. A full rollback of data needs a restore from backup —
  see [02-database.md](./02-database.md).

## Known deployment notes

- Running behind a path prefix (e.g. `/documind/`) is **not** supported; both
  apps expect to sit at the root of their own host.
- The frontend and backend may live on different hosts; that is the tested
  configuration (backend CORS is locked to `FRONTEND_URL`).
- Do not put a CDN cache in front of `/api/*`; responses are per-user.
