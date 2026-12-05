# DocuMind AI — Documentation

Handover documentation for the DocuMind AI platform: a Next.js frontend, a
NestJS API and a PostgreSQL database. Everything here describes the code as it
ships in this repository.

| Document | What it covers |
| --- | --- |
| [01-environment.md](./01-environment.md) | Every environment variable, what it does and where it is read |
| [02-database.md](./02-database.md) | PostgreSQL setup, Prisma migrations, backup and restore |
| [03-deployment.md](./03-deployment.md) | Deploying both apps (Docker, VPS, Vercel), domains, cron, verification |
| [04-admin-setup.md](./04-admin-setup.md) | Creating the first admin securely and managing admins |
| [05-ai-configuration.md](./05-ai-configuration.md) | Switching AI provider, keys, models and fallbacks |
| [06-maintenance.md](./06-maintenance.md) | Logs, monitoring, storage, backups, troubleshooting |
| [07-handover.md](./07-handover.md) | Ownership transfer checklist, third-party services, licenses and costs |
| [08-security.md](./08-security.md) | Security model, hardening checklist and known limitations |
| [09-testing.md](./09-testing.md) | What the test suite covers and how to run it |

The root [`README.md`](../README.md) holds the product overview, feature list,
architecture and quick start.
