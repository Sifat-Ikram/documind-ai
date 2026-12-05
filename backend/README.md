# DocuMind AI — backend

NestJS 12 API for the DocuMind AI document platform: authentication, documents,
AI analysis/chat/generation, the five AI agents, sharing, versions, admin and
analytics. PostgreSQL via Prisma 7, files in Cloudinary, AI through any
OpenAI-compatible provider.

## Quick start

```bash
npm install                     # postinstall runs `prisma generate`
cp .env.example .env            # fill in database, Cloudinary and AI values
npx prisma migrate deploy
ADMIN_EMAIL=owner@example.com ADMIN_PASSWORD='long-random-password' npm run admin:create
npm run start:dev               # http://localhost:4000/api
```

`GET /api/health` should return `{"status":"ok","database":"up"}`.

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run start:dev` | Watch mode with `.env` |
| `npm run build` / `npm run start:prod` | Production build / run `dist/main` |
| `npm run migrate:deploy` | Apply Prisma migrations |
| `npm run admin:create` | Create/promote the first admin from `ADMIN_EMAIL`/`ADMIN_PASSWORD` |
| `npm test` | Unit tests (env validation, AI provider config, orchestrator) |
| `npm run lint` / `npm run format` | oxlint (type-aware) / Prettier |
| `npm run embed-fonts` | Re-embed the PDF fonts from `assets/fonts` |

## Layout

```
src/
  auth/ sessions/ users/          authentication, cookies, accounts
  documents/ versions/ trash/     uploads, parsing, chunks, versions
  ai/                             provider-agnostic client + analysis workflows
  agents/                         five specialized agents + orchestrator
  analyses/ chat/ generator/ search/ converter/
  sharing/ collections/ access/   permissions, sharing, comments, notes
  admin/ usage/ dashboard/        admin panel APIs and analytics
  config/env.ts                   zod validation of the whole environment
  common/                         exception filter, zod pipe, origin guard
prisma/                           schema + SQL migrations
scripts/create-admin.mjs          environment-driven admin bootstrap
```

## Documentation

Environment variables: [`../docs/01-environment.md`](../docs/01-environment.md) ·
Deployment: [`../docs/03-deployment.md`](../docs/03-deployment.md) ·
AI providers: [`../docs/05-ai-configuration.md`](../docs/05-ai-configuration.md) ·
Admin: [`../docs/04-admin-setup.md`](../docs/04-admin-setup.md) ·
Security: [`../docs/08-security.md`](../docs/08-security.md)
