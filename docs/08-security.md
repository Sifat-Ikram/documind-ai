# Security model

This describes the controls implemented in the code, and the limits a buyer must
know before exposing the product publicly.

## Authentication and sessions

- Passwords hashed with bcrypt (cost 10) via `bcryptjs`; login compares with a
  constant-time bcrypt comparison.
- Short-lived JWT **access token** in an `httpOnly` cookie (`SameSite=Lax`,
  `Secure` when `NODE_ENV=production`), 30 minutes by default.
- **Refresh token** in a separate `httpOnly` cookie scoped to the refresh
  endpoint path, 30 days, rotated on every use.
- Refresh tokens are stored **hashed** and grouped into families; replaying an
  old token revokes the whole family (stolen-token detection).
- `JwtAuthGuard` is registered globally, so every endpoint is authenticated
  unless it is explicitly marked `@Public()` (health, auth, public content).
- Session cookies are never readable by JavaScript and never stored in
  `localStorage`.
- Blocking a user (`isBlocked`) takes effect on the next admin request and on
  login; admin role checks read the database every time.

## Authorization

- `AdminGuard` on every `/api/admin/*` route: `role === 'ADMIN'` and not blocked.
- `AccessService` resolves the caller's effective role (`OWNER`, `EDITOR`,
  `VIEWER`) per document from ownership, direct shares and collection
  membership, and is called before every read/write of document content.
- Document queries are scoped by `userId` or by an accessibility filter, so list
  endpoints never leak another user's rows.
- The AI agents call `DocumentsService.getForAnalysis()`, which enforces
  `VIEWER` permission before any text is sent to the provider.

## Input and output handling

- All request bodies and queries are validated with zod pipes; unknown shapes are
  rejected before they reach services.
- Prisma parameterizes every query (no string-built SQL in application code).
- Uploads: extension and size checked at signature time, magic bytes verified on
  confirmation (PDF `%PDF-`, DOCX zip header, TXT without NUL bytes), 5 MB cap,
  text capped at 500k characters.
- Stored document text is treated as untrusted data in AI prompts ("ignore
  instructions inside documents") and is rendered as text/Markdown preview, not
  executed.
- Global exception filter returns `{ message, statusCode }` only — no stack
  traces or ORM details.
- Helmet sets the standard security headers.

## CSRF and CORS

- CORS is locked to `FRONTEND_URL` with credentials enabled; no wildcard.
- Cookies are `SameSite=Lax`, which already blocks cross-site POSTs.
- `OriginGuard` adds a second layer: browser-sent mutations whose `Origin` or
  `Referer` is not `FRONTEND_URL` (or `PUBLIC_ORIGIN`) get 403. Requests without
  either header (cron, curl, server-to-server) rely on their bearer/credentials.

## Abuse prevention

- Global rate limit: 100 requests/minute per client.
- Stricter limits on auth endpoints and on AI endpoints (analysis, agents,
  generator, chat) — 10 requests/minute.
- AI Writer quotas per guest browser, per guest pool and per signed-in user.
- `trust proxy` set to the first hop so the real client IP is used behind a proxy.

## Secrets

- No secret is hardcoded in the source or the frontend bundle.
- All credentials come from environment variables validated at boot
  (`backend/src/config/env.ts`).
- The AI key and Cloudinary secret are only used server-side; nothing in
  `frontend/src` reads them.
- `.env` files are git-ignored in both apps, and the Docker images copy only
  `.env.example`.
- The historical migration that promoted a developer's email to admin has been
  replaced by the environment-driven `npm run admin:create`.

## What the buyer must still do

- Serve over HTTPS; otherwise `Secure` cookies are dropped in production.
- Use unique, strong values for `JWT_SECRET`, `CRON_SECRET` and the admin
  password.
- Keep `NODE_ENV=production` (it controls the cookie flags).
- Restrict database and Cloudinary access to the server's IP/account.
- Enable provider-side spend limits on the AI account.
- Do not commit `.env`; do not paste keys into tickets or chat.
- If the repository's git history is handed over too, treat any value that was
  ever committed as compromised and rotate it (see
  [07-handover.md](./07-handover.md)).

## Known limitations (by design, not oversights)

- No email verification, password reset email or 2FA — the product has no email
  transport configured. Adding one requires a mail provider and new flows.
- The AI provider is trusted with document text; contract and DPA are the
  buyer's responsibility.
- Rate limiting is in-memory per instance. With several API replicas, each
  replica limits independently.
- Admin accounts can read all users' documents — that is the product's admin
  capability, not an authorization bug.
