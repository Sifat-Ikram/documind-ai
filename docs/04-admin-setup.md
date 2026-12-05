# Admin setup guide

Admin access is a database role (`User.role = ADMIN`), enforced by
`AdminGuard` on every `/api/admin/*` endpoint. The UI hides the panel from normal
users, but the server check is what actually protects it — the role is read from
the database on every request, so blocking or demoting an admin takes effect
immediately.

The repository ships one **demo administrator account**, documented in the root
README: `sifatikram@gmail.com` / `sifat123`. It exists so the delivered
installation can be inspected immediately. Treat that password as public and
replace it (Settings → change password) or replace the whole account (section 1)
before real users sign up.

## 1. Create the first admin

After the database is migrated:

```bash
cd backend
ADMIN_EMAIL=owner@example.com \
ADMIN_PASSWORD='a-long-random-password' \
ADMIN_NAME='Owner' \
npm run admin:create
```

- The password must be at least 8 characters; use a long random one.
- The command never prints the password.
- Running it again with the same email resets that account's password and
  re-grants `ADMIN` (it also clears a block).
- It writes directly with SQL, so it works before the API is started.

Then sign in at `/login`. Admin accounts are redirected to `/admin`.

## 2. Add or remove admins later

Sign in as an existing admin and open **Admin → Settings**:

- Promote an existing user to `ADMIN`.
- Demote an admin back to `USER`.
- Admin accounts are protected from destructive actions (you cannot delete or
  block the last administrator from the panel).

The same command is a safe recovery path if every admin is locked out.

## 3. What the admin panel can do

| Section | Capability |
| --- | --- |
| Overview | Users, documents, storage, AI calls, growth series, recent activity |
| Users | Search, inspect a user, change role, block/unblock, delete |
| Documents | Browse every document across users, filter, inspect, delete |
| AI usage & analytics | Tokens per feature/model, latency, success rate, errors |
| System analytics | API request metrics (method, path, status, duration) |
| Monitoring | Health, database/storage figures, failed uploads, purge status |
| Feedback & support | User feedback, bug reports and contact messages with status workflow |
| Settings | Admin account management |

Because the admin can read every user's documents, treat admin credentials as
production secrets.

## 4. Security rules for admins

- Use a unique password (ideally from a password manager).
- Never reuse the demo password from an old deployment.
- The panel has the same login rate limits as the rest of the app, but there is
  no separate 2FA — protect the account with a strong password and HTTPS.
- Removing an admin: demote them in Settings, or run `npm run admin:create` for
  the new owner and demote the old one.

## 5. Verify

1. Sign in as the admin → you land on `/admin`.
2. Open `/admin/users` → the list loads.
3. Sign in as a normal user → `/admin` returns 403 from the API and the UI
   redirects away.
4. `GET /api/admin/overview` with a normal user's cookie → 403.
