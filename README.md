# DocuMind AI

DocuMind AI is a full-stack document intelligence platform. Upload a PDF, DOCX or TXT file and let AI summarize it, extract key points and data, answer questions about it, simplify it, translate it, or pull out action items. You can also chat with a document, generate new documents from a prompt, convert files between formats, organize everything into collections with tags and favorites, share documents with other users, and manage the whole system from a built-in admin panel.

The project is a monorepo with two independent applications that talk to each other over HTTP:

```
documind-ai/
├── frontend/   Next.js 16 app (UI, proxy to the API)
├── backend/    NestJS 12 API (auth, documents, AI, agents, admin)
├── docs/       Handover documentation (deployment, AI, admin, security...)
├── docker-compose.yml
└── README.md   ← this file
```

The frontend never calls the backend URL directly: Next.js rewrites every `/api/*` request to the backend, so cookies stay same-origin and the API can live on another host or port.

---

## Live Demo

> The deployment below is the original developer's reference instance. Nothing in the repository depends on it — see [docs/03-deployment.md](docs/03-deployment.md) to deploy on your own infrastructure.

| | Link |
| --- | --- |
| **Web app** | https://documind-ai-pi-nine.vercel.app/ |
| **Backend API** | https://documind-ai-backend-one.vercel.app/ |
| **Admin panel** | https://documind-ai-pi-nine.vercel.app/admin |

---

## Admin Access

The admin panel is available at **`/admin`** after signing in through the normal login page. An account only reaches it if its database role is `ADMIN`; the backend enforces this on every admin endpoint, not just in the UI.

| | |
| --- | --- |
| **Admin URL** | `/admin` |
| **Email** | `sifatikram@gmail.com` |
| **Password** | `sifat123` |

> This is the demo administrator account. Treat it as public and change or remove it before the site is used by real people: change the password in **Settings**, or run `npm run admin:create` with the real owner's email to create a different admin and then demote this one.

To create a fresh administrator on a new database:

```bash
cd backend
ADMIN_EMAIL=owner@example.com \
ADMIN_PASSWORD='a-long-random-password' \
ADMIN_NAME='Owner' \
npm run admin:create
```

Then sign in at `/login`; admin accounts are redirected to `/admin` automatically. The command is idempotent (it creates the account or resets an existing one and grants `ADMIN`). Full guide: [docs/04-admin-setup.md](docs/04-admin-setup.md).

---

## Tech Stack

### Frontend

| Area             | Technology                                                                     |
| ---------------- | ------------------------------------------------------------------------------ |
| Framework        | **Next.js 16.4.6** (App Router, Turbopack)                                     |
| UI library       | **React 19.3**                                                                 |
| Language         | **TypeScript 5**                                                               |
| Styling          | **Tailwind CSS v4** (`@tailwindcss/turbopack`), `tailwind-merge`, `clsx`       |
| Animation        | **Framer Motion**                                                              |
| Icons            | **react-icons** (Feather set)                                                  |
| Rich text editor | **Tiptap 3** (`starter-kit`, `extension-table`, `pm`)                          |
| PDF rendering    | **pdfjs-dist** (worker copied into `public/` by `scripts/copy-pdf-worker.mjs`) |
| DOCX preview     | **docx-preview**                                                               |
| Markdown         | **react-markdown**                                                             |
| Toasts           | **sonner**                                                                     |
| Validation       | **zod**                                                                        |
| Linting          | ESLint 9 + `eslint-config-next`                                                |

### Backend

| Area                | Technology                                                                                                                       |
| ------------------- | -------------------------------------------------------------------------------------------------------------------------------- |
| Framework           | **NestJS 12** (Express platform)                                                                                                 |
| Language            | **TypeScript 6**                                                                                                                 |
| Runtime             | **Node.js 24.x**                                                                                                                 |
| Database            | **PostgreSQL** via **Prisma 7** (`@prisma/adapter-pg`, `prisma-client` generator)                                                |
| Auth                | **@nestjs/jwt** access tokens + rotating refresh tokens, **bcryptjs** password hashing, **cookie-parser**                        |
| AI                  | **OpenAI SDK 7** against any OpenAI-compatible provider (**OpenRouter**, **OpenAI**, **Gemini** or a custom gateway), configurable primary + fallback model chain, streaming SSE |
| File storage        | **Cloudinary**                                                                                                                   |
| Document parsing    | **pdf-parse**, **mammoth** (DOCX), plain text                                                                                    |
| Document generation | **pdfkit**, **docx**                                                                                                             |
| Markdown/HTML       | **marked**, **node-html-parser**                                                                                                 |
| Diffing             | **diff** (document version comparison)                                                                                           |
| Security            | **helmet**, CORS locked to the frontend origin, **@nestjs/throttler** rate limiting, global exception filter, zod env validation |
| Scheduled cleanup   | Secret-protected `/api/cron/purge` endpoint, triggered by Vercel Cron (`backend/vercel.json`)                                    |
| Observability       | `@nestjs/observe`, custom API metrics interceptor                                                                                |
| Testing             | Jest 30 + Supertest                                                                                                              |
| Linting             | oxlint (type-aware) + Prettier                                                                                                   |

---

## Features

### Public site (no login required)

- **Landing page** with product overview and calls to action.
- **AI Document Generator** (`/generate`) — pick a document type, length and language, write a prompt and get a document. Guests get a small per-browser quota (`GENERATE_GUEST_PER_BROWSER`, plus a shared `GENERATE_GUEST_POOL`); logged-in users get `GENERATE_USER_LIMIT` per period. Generated text can be copied, downloaded, or saved as a real document once signed in.
- **Features, About, FAQ, Contact, Privacy Policy, Terms** pages. Contact submissions are stored and show up in the admin panel.

| ![Landing page](./frontend/public/public-home.png) | ![AI Writer](./frontend/public/public-generate.png) |
| --- | --- |
| Landing page — hero, features and AI generator sections | AI Writer (`/generate`) — no account needed |

### Authentication

- Email + password **register** and **login**.
- **Short-lived JWT access token** in an httpOnly cookie plus a **long-lived rotating refresh token** with family-based reuse detection (a stolen/replayed refresh token revokes the whole family).
- Silent refresh on expiry, logout, `/auth/me` profile endpoint.
- Route protection in the frontend via `src/proxy.ts` (cookie-presence redirect) — the real authorization always happens in the backend.
- Rate-limited auth endpoints, blocked-account support (`isBlocked`), last login / last active tracking.

### Document management

- **Upload** PDF, DOCX and TXT files (signature/size validation, readable-text extraction, page-accurate PDF text).
- Extraction pipeline stores chunks so long documents can still be processed within AI context limits.
- **Processing status** (`PROCESSING`, `COMPLETED`, `FAILED`) and a failed-processing log for uploads that never became documents.
- **Document viewer** with PDF/DOCX/TXT rendering, extracted text, word count and metadata.
- **Rename, edit content (rich text), delete**; delete moves to Trash.
- **Trash** with restore and automatic purge after the retention window (cron + lazy cleanup), `purgeAt` tracked per item.
- **Archive** and unarchive documents.
- **Favorites**, **tags** (per-user, unique names), **categories** with icons and ordering.
- **Collections** — group documents, add/remove members with `VIEWER`/`EDITOR` roles.
- **Bulk operations** on multiple documents (move, tag, archive, trash, delete).
- **Recently viewed** (`DocumentView`), **recent** and **dashboard** views with real statistics.
- **Per-document notes** with revision counter and version metadata.
- **Comments** on documents.

### AI features

- **Analysis tasks**: summarize, extract key points, document Q&A, extract structured data, simplify, translate (with target language), extract action items. One natural-language instruction can trigger several detected tasks; a safe fallback is used when task detection fails.
- **Chat with a document** — multi-turn conversations stored per document, streamed token-by-token over SSE.
- **Semantic-ish search** across documents (`/search`) with AI-assisted answers.
- **AI document generator** (templates, tone/length/language options, save to library).
- **AI usage tracking** — every call records model, prompt/completion/total tokens, latency, success and errors; surfaced in the admin panel.
- Model fallback chain (`OPENROUTER_FALLBACK_MODELS`) when the primary model is rate-limited or unavailable.
- **Agent system** — five specialized agents behind a central orchestrator: document analysis, research (sourced findings kept apart from conclusions), structured data extraction, multi-document comparison and report generation. The orchestrator classifies the request, can combine agents in one run, and returns partial results with per-agent errors. Runs are stored in `AgentRun`, tracked in AI usage analytics, and exposed at `/api/agents/*`.

### Collaboration & sharing

- **Share a document** with another user as `VIEWER` or `EDITOR`, list and revoke shares, "Shared with me" view.
- Access control layer (`access` module) resolves a user's effective permission for a document before every read/write.

### Versions

- Every content/file change creates a **DocumentVersion** (title, file, extracted text, note, author).
- **Version history**, restore an older version, and compare versions with a text **diff**.

### Utilities

- **Document Converter** (`/converter`) — convert between supported formats (e.g. PDF/DOCX/TXT/Markdown) using `pdfkit`, `docx`, `mammoth`, `pdf-parse`, `marked`. Conversion jobs are tracked per user and expire automatically.
- **Analysis history** (`/history`) — past analyses with their instructions, detected tasks and results.
- **Settings** — profile, password, preferences (theme, defaults, etc.) stored as a per-user JSON preference record; **data export / account data** endpoints.
- **Profile** page.
- File download and clipboard helpers, upload progress, drag & drop.

### Workspace (signed in)

| ![Dashboard](./frontend/public/user-dashboard.png) | ![My Documents](./frontend/public/user-documents.png) |
| --- | --- |
| Dashboard — stats, recent documents and activity | My Documents — upload, search, filter and list/grid views |
| ![Document detail](./frontend/public/user-document-detail.png) | ![Analysis history](./frontend/public/user-analysis-history.png) |
| Document detail — preview, analyze, chat, versions, comments, notes | Analysis history — every saved AI result with its detected tasks |

### Admin panel (`/admin`)

| ![Admin sign-in](./frontend/public/admin-entry.png) | ![Overview](./frontend/public/admin-overview.png) |
| --- | --- |
| Admin sign-in | Overview — totals, growth and recent activity |
| ![User management](./frontend/public/admin-users.png) | ![Document management](./frontend/public/admin-documents.png) |
| User management — search, inspect, block, change role | Document management — every document across all users |

Server-side guarded: `AdminGuard` + role check on every endpoint, with dedicated admin schemas and services.

| Section                  | What it does                                                                                                                                                        |
| ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Overview**             | Totals and growth for users, documents, storage, AI calls; recent activity.                                                                                         |
| **User Management**      | List/search users, inspect a user (documents, storage, AI usage), change role, block/unblock, delete a user. Admin accounts are protected from destructive actions. |
| **Document Management**  | Browse all documents across users, inspect details, filter by type/date/status, delete.                                                                             |
| **AI Usage & Analytics** | Token usage per feature/model, latency, success rate, error breakdown, time-series charts.                                                                          |
| **System Analytics**     | API request metrics (method, path, status, duration) and activity trends.                                                                                           |
| **System Monitoring**    | Health, database/storage figures, failed processing logs, purge status.                                                                                             |
| **Feedback & Support**   | User feedback and bug reports plus contact messages, with status workflow (`OPEN` → `IN_REVIEW` → `RESOLVED`).                                                      |
| **Admin Settings**       | Manage admin accounts (promote/demote, add/remove admins).                                                                                                          |

### Platform / infrastructure

- **Rate limiting** globally (100 req/min) with stricter limits on auth.
- **Zod validation** for environment variables — the backend refuses to boot with a bad config.
- **Cookie-based sessions** with `trust proxy` for reverse proxies, helmet headers, CORS bound to `FRONTEND_URL`.
- **Global exception filter** producing consistent error shapes.
- **API metrics interceptor** logging every request (path, status, duration, user) into `ApiRequestLog`.
- **Scheduled cleanup** (`/api/cron/purge`, bearer `CRON_SECRET`): expired trash items, expired conversion jobs, old generation logs and expired refresh tokens.
- **Health endpoint** at `GET /api/health`.
- **Prisma migrations** for the complete schema (users, documents, chunks, conversations, messages, analyses, refresh tokens, categories, trash, versions, tags, favorites, collections, shares, comments, notes, views, generated documents, conversion jobs, preferences, AI usage, API logs, failed processing, feedback, contact messages).

---

## Project Structure

```
backend/
├── prisma/
│   ├── schema.prisma          # full data model
│   └── migrations/            # SQL migrations (incl. admin_panel)
├── scripts/embed-fonts.mjs    # embeds fonts used by PDF generation
├── src/
│   ├── main.ts                # bootstrap: helmet, cookies, CORS, /api prefix
│   ├── app.module.ts          # all feature modules
│   ├── config/env.ts          # zod env schema
│   ├── auth/  sessions/  users/            # authentication & accounts
│   ├── documents/  versions/  trash/  bulk/  categories/  tags/
│   ├── collections/  sharing/  access/  preferences/   # sharing also holds comments & notes
│   ├── ai/  analyses/  chat/  generator/  search/  converter/
│   ├── dashboard/  user-data/  usage/  feedback/  contact/
│   ├── admin/                 # admin controllers, services, guards, schemas
│   ├── cloudinary/  prisma/  common/  cron/  health/  config/
│   └── generated/prisma/      # generated Prisma client (committed build output)
└── vercel.json                # cron schedule for /api/cron/purge

frontend/
├── next.config.ts             # /api/* rewrite to BACKEND_URL
├── scripts/copy-pdf-worker.mjs
└── src/
    ├── proxy.ts               # protected-route redirects
    ├── app/
    │   ├── (public)/          # landing, features, about, faq, contact, privacy, terms, generate
    │   ├── (auth)/            # login, register
    │   ├── (app)/             # dashboard, documents, collections, converter, archive,
    │   │                      # shared, recent, history, trash, settings, profile
    │   └── admin/             # overview, users, documents, ai, analytics,
    │                          # monitoring, feedback, settings
    ├── components/            # ui primitives, layout, feature views, admin views
    ├── context/  hooks/  lib/  types/
    └── app/globals.css        # Tailwind v4 theme tokens
```

---

## Getting Started

### Prerequisites

- **Node.js 24.x** (backend pins `engines.node = 24.x`; Node 20+ works for the frontend)
- **PostgreSQL** database (Neon/Supabase/local all work)
- **Cloudinary** account (cloud name, API key, secret)
- An AI provider account and key — OpenRouter, OpenAI, Gemini, or any OpenAI-compatible endpoint (see [docs/05-ai-configuration.md](docs/05-ai-configuration.md))

### 1. Backend

```bash
cd backend
npm install                 # runs `prisma generate` in postinstall
```

Create `backend/.env`:

```env
# Server
NODE_ENV=development
PORT=4000
FRONTEND_URL=http://localhost:3000
CRON_SECRET=at-least-16-characters-long

# Database
DATABASE_URL=postgresql://user:password@host:5432/documind?sslmode=require
DATABASE_URL_UNPOOLED=postgresql://user:password@host:5432/documind?sslmode=require

# Auth
JWT_SECRET=at-least-32-characters-long-random-string
JWT_ACCESS_EXPIRES_SECONDS=1800
JWT_REFRESH_EXPIRES_DAYS=30
REFRESH_GRACE_SECONDS=20

# Cloudinary
CLOUDINARY_CLOUD_NAME=...
CLOUDINARY_API_KEY=...
CLOUDINARY_API_SECRET=...

# AI provider: openrouter | openai | gemini | custom
AI_PROVIDER=openrouter
# Key and model come from these two names only
OPENROUTER_API_KEY=sk-or-...
OPENROUTER_MODEL=<model id>
OPENROUTER_FALLBACK_MODELS=<optional, comma separated>
# AI_BASE_URL=...           # only needed when AI_PROVIDER=custom
AI_MAX_DOCUMENT_CHARS=40000
CHAT_CONTEXT_CHARS=12000

# Generator quotas
GENERATE_GUEST_PER_BROWSER=3
GENERATE_GUEST_POOL=15
GENERATE_USER_LIMIT=10

# Optional: NestJS Observe (traces/errors/metrics). Leave both unset to disable.
# OBSERVE_APP_KEY=...
# OBSERVE_APP_SECRET=...
```

Apply the schema, then run:

```bash
npx prisma migrate deploy      # or: npm run migrate:deploy
npm run start:dev              # nest start --watch --env-file .env
```

The API is served under **`http://localhost:4000/api`**; check `GET /api/health`.

Other scripts: `npm run build` (nest build), `npm run start:prod` (runs `dist/main`), `npm run lint`, `npm run test`, `npm run test:e2e`.

### 2. Frontend

```bash
cd frontend
npm install                 # copies the pdf.js worker via postinstall
```

Create `frontend/.env.local`:

```env
BACKEND_URL=http://localhost:4000
```

Run:

```bash
npm run dev                 # http://localhost:3000
```

Other scripts: `npm run build`, `npm run start`, `npm run lint`. `predev`/`prebuild` re-copy the PDF worker automatically.

### 3. Sign in as admin

1. Create the account (from `backend/`):

```bash
ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='a-long-random-password' npm run admin:create
```

2. Open `http://localhost:3000/login` and sign in with that email and password.
3. You are redirected to `/admin` automatically for admin accounts. More admins can be promoted from `/admin/settings`.

---

## Configuration Notes

**Backend**

- Every variable in `backend/src/config/env.ts` is validated by zod at boot. Missing `DATABASE_URL`, `JWT_SECRET` (≥32 chars), Cloudinary keys, `OPENROUTER_API_KEY` or `OPENROUTER_MODEL` stops the process with a readable error.
- `FRONTEND_URL` is the only allowed CORS origin and the base for redirect links — set it to the real frontend origin in production.
- `CRON_SECRET` protects the purge endpoint that Vercel Cron calls.
- `OBSERVE_APP_KEY` / `OBSERVE_APP_SECRET` are optional. When both are set **and** `NODE_ENV=production`, the API sends traces, errors and metrics to [NestJS Observe](https://observe.nestjs.com); otherwise the module stays inert and nothing leaves the process. The pair is read at boot, so a changed value needs a restart (on Vercel: a redeploy). Without it the logs show `Observe is installed but sends nothing` at startup and the Observe dashboard stays empty.

**Frontend**

- `BACKEND_URL` is read at build/start time in `next.config.ts` and used for the `/api/:path*` rewrite. Trailing slashes are stripped. Defaults to `http://localhost:4000`.
- All API calls are relative (`/api/...`), so switching backends never requires touching component code.

---

## API Overview

All routes are prefixed with `/api`.

| Prefix                                                    | Purpose                                                                                     |
| --------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `/api/health`                                             | Liveness/readiness                                                                          |
| `/api/auth`                                               | register, login, refresh, logout, me                                                        |
| `/api/users`, `/api/users/preferences`, `/api/users/data` | profile, preferences, data export                                                           |
| `/api/documents`                                          | CRUD, upload, content, archive, bulk actions, categories, tags, notes, views, comments      |
| `/api/documents/:id/versions`                             | version history, restore, diff                                                              |
| `/api/analyses` | run an analysis, list history, fetch result |
| `/api/agents` | available agents, `POST /agents/run`, run history |
| `/api/chat`                                               | conversations and streamed messages                                                         |
| `/api/generate`                                           | AI document generation (guest + user quotas)                                                |
| `/api/search`                                             | search across documents                                                                     |
| `/api/converter`                                          | format conversion jobs and downloads                                                        |
| `/api/collections`                                        | collections and members                                                                     |
| `/api/documents/:id/shares`                               | sharing                                                                                     |
| `/api/tags`, `/api/categories`                            | taxonomy                                                                                    |
| `/api/trash`                                              | list, restore, purge                                                                        |
| `/api/dashboard`                                          | dashboard statistics                                                                        |
| `/api/feedback`, `/api/contact`                           | feedback and contact form                                                                   |
| `/api/cron/purge`                                         | scheduled cleanup (secret-protected)                                                        |
| `/api/admin/*`                                            | admin-only: overview, users, documents, AI usage, analytics, monitoring, feedback, settings |

---

## Data Model Highlights

- `User` — role (`USER`/`ADMIN`), blocked flag, activity timestamps.
- `Document` — current file + extracted text, type/size, word count, category, source (`UPLOAD`/`GENERATED`), current version, archived/trashed timestamps, processing status.
- `DocumentVersion` — all previous versions; `Document` always holds the current one.
- `DocumentChunk` — chunked text for long documents.
- `Conversation` / `Message` — chat with a document.
- `Analysis` — instruction, detected tasks, target language, result JSON.
- `RefreshToken` — hashed rotating tokens grouped into families for reuse detection.
- `Tag`, `DocumentTag`, `Favorite`, `Category`, `Collection`, `CollectionMember`, `CollectionDocument`.
- `DocumentShare`, `Comment`, `DocumentNote`, `DocumentView`.
- `GeneratedDocument`, `GenerationLog`, `ConversionJob`.
- `UserPreference`, `AgentRun`, `AiUsage`, `ApiRequestLog`, `FailedProcessingLog`, `Feedback`, `ContactMessage`, `TrashItem`.

---

## Deployment

The two apps deploy separately; the frontend only needs to know where the backend lives. Neither app depends on the original developer's Vercel project, database, Cloudinary account or AI key.

Full guides: [deployment](docs/03-deployment.md) · [environment variables](docs/01-environment.md) · [database](docs/02-database.md) · [AI providers](docs/05-ai-configuration.md) · [admin setup](docs/04-admin-setup.md) · [maintenance](docs/06-maintenance.md) · [security](docs/08-security.md) · [handover](docs/07-handover.md).

**Docker Compose (self-hosted)**

```bash
cp backend/.env.example backend/.env        # fill in AI and Cloudinary keys
cp frontend/.env.example frontend/.env.local
docker compose up -d --build
```

The compose file starts PostgreSQL, applies migrations, then runs the API on `:4000` and the frontend on `:3000`.

**Backend (e.g. Vercel / any Node 24 host)**

1. Set all backend environment variables in the host dashboard (never commit `.env`).
2. Build with `npm run build`, start with `npm run start:prod`.
3. Run `npx prisma migrate deploy` against the production database, then create the first admin with `ADMIN_EMAIL=... ADMIN_PASSWORD=... npm run admin:create`.
4. `backend/vercel.json` registers a daily cron (`0 3 * * *`) hitting `/api/cron/purge`; make sure `CRON_SECRET` is set.
5. Optional monitoring: add `OBSERVE_APP_KEY` and `OBSERVE_APP_SECRET` to the host's environment variables and redeploy. They live only in the host (and in the git-ignored `backend/.env` locally) — never commit them.

**Frontend (e.g. Vercel)**

1. Set `BACKEND_URL` to the deployed backend origin (no trailing slash).
2. Build with `npm run build`.
3. Point the backend's `FRONTEND_URL` at this deployment's origin so CORS and redirects match.

**Checklist before going public**

- Set `NODE_ENV=production` and serve both apps over HTTPS.
- Generate your own `JWT_SECRET` (≥ 32 chars) and a strong `CRON_SECRET` (≥ 16 chars).
- Create the admin with your own email and a long password (`npm run admin:create`).
- Use your own database, Cloudinary account and AI provider key — the demo values are not shipped.
- Confirm Cloudinary upload restrictions and the AI quota values.
- Keep `DATABASE_URL` pooled for the app (`DATABASE_URL_UNPOOLED` is used for migrations).

---

## Scripts Reference

| Location    | Command                                | Description                |
| ----------- | -------------------------------------- | -------------------------- |
| `backend/`  | `npm run start:dev`                    | Watch-mode API with `.env` |
| `backend/`  | `npm run build` / `npm run start:prod` | Production build / run     |
| `backend/`  | `npm run migrate:deploy`               | Apply Prisma migrations    |
| `backend/`  | `npm run test` / `npm run test:e2e`    | Jest unit / HTTP e2e suites (`test:e2e` needs `E2E_DATABASE_URL`; without it the suite exits 0 with tests skipped) |
| `backend/`  | `npm run backup:db`                    | Gzipped JSON backup with retention (pure Node) |
| `backend/`  | `npm run restore:db -- <snapshot> --yes` | Restore a backup |
| `backend/`  | `npm run admin:create`                 | Create/reset an admin account |
| `backend/`  | `npm run lint` / `npm run format`      | oxlint / Prettier          |
| `backend/`  | `npm run embed-fonts`                  | Embed PDF fonts            |
| `frontend/` | `npm run dev`                          | Dev server on :3000        |
| `frontend/` | `npm run test`                         | Jest + React Testing Library |
| `frontend/` | `npm run lint` / `npm run build`       | ESLint / production build  |
| `frontend/` | `npm run build` / `npm run start`      | Production build / run     |
| `frontend/` | `npm run lint`                         | ESLint                     |

---

## License

No license file is included. Treat the code as proprietary unless the owner adds one.
