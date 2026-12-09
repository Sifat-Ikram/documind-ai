# Commercial handover

This document lists what is transferred, what the buyer must own, and what the
software depends on externally. It makes no claim of ownership over third-party
software, services or assets.

## 1. What is transferred

- Complete source code of both applications (`frontend/`, `backend/`), the
  Prisma schema and all migrations, the Dockerfiles, `docker-compose.yml`, the
  documentation in `docs/`, and this repository's history as agreed in the sale.
- Configuration and deployment templates (`.env.example` files, compose file) —
  but **no** credentials, keys, database, Cloudinary account or hosting account
  of the original developer.

## 2. What the buyer must provide

| Item | Why | Notes |
| --- | --- | --- |
| Domain(s) | Public URL | One host is enough (frontend proxies `/api`), two are also supported |
| Hosting for the API | Runs Node 24 | Docker, VPS, Render/Railway/Fly, Vercel (serverless functions) |
| Hosting for the frontend | Runs Next.js | Vercel/Netlify/Node host/Docker |
| PostgreSQL 14+ | All data except files | Neon, Supabase, RDS, or the bundled Docker service |
| Cloudinary account | File storage + signing | Free tier is enough to start |
| AI provider account | Analysis, chat, writer, agents | OpenRouter, OpenAI, Gemini or any OpenAI-compatible endpoint |
| Admin email + password | First admin | Created with `npm run admin:create` |
| HTTPS certificate | Secure cookies, trusted uploads | Let's Encrypt/Caddy/Cloudflare |

No email, payment or SMS account is required: the product has no email sending
and no payment flow. Feedback and contact messages are stored in the database
and read in the admin panel.

## 3. Third-party services and costs

| Service | Required | Typical cost | What happens without it |
| --- | --- | --- | --- |
| PostgreSQL | Yes | Free tier (Neon/Supabase) to ~$15/mo | App cannot boot |
| Cloudinary | Yes | Free (25 credits/mo) to ~$99/mo depending on storage | Uploads fail |
| AI provider | Yes | Pay per token; free models on OpenRouter exist | AI features return an error; the rest of the app works |
| Hosting (API + frontend) | Yes | Free tiers up to ~$20/mo | Nothing is reachable |
| Domain | Yes | ~$10–20/year | — |
| Error monitoring | No | Free tiers | Logs only |

Costs are indicative and change; the buyer should confirm current pricing with
each provider.

## 4. Integration notes per service

- **Database:** set `DATABASE_URL` (pooled) and `DATABASE_URL_UNPOOLED` (direct,
  for migrations), then `npx prisma migrate deploy`.
- **Cloudinary:** `CLOUDINARY_CLOUD_NAME`, `CLOUDINARY_API_KEY`,
  `CLOUDINARY_API_SECRET`. Uploads are signed server-side, so unsigned upload
  presets are not needed.
- **AI:** `OPENROUTER_API_KEY` and `OPENROUTER_MODEL` (required), optional
  `OPENROUTER_FALLBACK_MODELS`, `AI_PROVIDER`/`AI_BASE_URL`. See [05-ai-configuration.md](./05-ai-configuration.md).
- **Cron:** any scheduler that can `curl` the purge endpoint with
  `Authorization: Bearer $CRON_SECRET`.

## 5. Files in the repository the buyer should review

| Path | Why |
| --- | --- |
| `README.md` | Product overview and quick start |
| `docs/` | All operator guides |
| `backend/prisma/schema.prisma` | Data model |
| `backend/src/config/env.ts` | Every environment requirement |
| `backend/src/ai/ai-provider.ts` | Provider switching logic |
| `backend/src/agents/` | Agents and orchestrator |
| `docker-compose.yml` | Self-hosted stack |
| `frontend/next.config.ts` | The `/api` rewrite (`BACKEND_URL`) |
| `frontend/src/app/globals.css` | Theme tokens |

## 6. Branding

Brand strings are currently in a few places; nothing else in the code depends on
them:

- `APP_NAME` (backend env) — sent to the AI provider.
- `frontend/src/app/layout.tsx` — page title/description metadata.
- `frontend/src/components/layout/*` — the wordmark and footer copy.
- `frontend/public/*` — logo/favicon and the README screenshots.

Replacing those strings and images is all that is required for white-labelling;
no build configuration changes.

## 7. Licences

The application code is delivered as proprietary software; the `LICENSE` file
at the repository root states "All rights reserved" with a placeholder
copyright holder — replace the holder name and year with the buyer's, or swap
the file for the licence agreed in the sale. Third-party packages keep their
own licences — the main ones:

| Package | Licence |
| --- | --- |
| NestJS, @nestjs/* | MIT |
| Next.js, React, react-dom | MIT |
| Prisma, @prisma/client | Apache-2.0 |
| Tailwind CSS | MIT |
| Framer Motion | MIT |
| openai (SDK) | Apache-2.0 |
| zod | MIT |
| bcryptjs | MIT |
| Cloudinary SDK | MIT |
| pdfkit, pdf-parse, mammoth, docx, marked | MIT |
| Jest, ESLint, oxlint, Prettier | MIT |
| Noto Sans / Noto Sans Bengali fonts (`backend/assets/fonts`) | SIL Open Font License 1.1 |
| react-icons (Feather icon set) | MIT |

Before publishing, run `npm ls --all` in each app or a licence scanner
(`license-checker`) on the delivered lockfiles to produce the full list for the
buyer's compliance records.

## 8. Ownership transfer checklist

- [ ] Sale agreement signed, including source code and documentation.
- [ ] Repository transferred (or a fresh repository pushed without the original
      remote) to the buyer's account.
- [ ] All buyer accounts created: database, Cloudinary, AI provider, hosting,
      domain, TLS.
- [ ] Buyer-generated `JWT_SECRET`, `CRON_SECRET`, admin password.
- [ ] Migrations applied on the buyer's database; first admin created.
- [ ] Health check, sign-up, upload, AI analysis, agent run and admin panel
      verified on the buyer's environment.
- [ ] Cron/scheduler configured with the new `CRON_SECRET`.
- [ ] Backups enabled and one restore tested.
- [ ] Seller revokes/rotates every key that was ever used for a demo deployment.
- [ ] Demo admin: the README documents `sifatikram@gmail.com` / `sifat123`.
      Treat that password as public — change it, or create the buyer's own admin
      with `npm run admin:create` and demote the demo account, before real users
      sign up.
- [ ] Backups: `npm run backup:db` scheduled (see 02-database.md). One restore
      was already verified during handover (production snapshot → scratch Neon
      database, 0 differences); repeat it on the buyer's infrastructure with
      `npm run restore:db -- <snapshot.json.gz> --yes`.
- [ ] Buyer confirms they can deploy from a clean checkout using
      `docs/03-deployment.md` without contacting the seller.

## 9. What is deliberately not included

These are product decisions, not missing work:

- Payments/subscriptions (the product has no paid tiers or billing).
- Email sending (verification, password reset, notifications).
- Two-factor authentication / SSO.
- A marketing/CMS backend beyond the static public pages.

Adding any of them is a new project with its own provider accounts.
