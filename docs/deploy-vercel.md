# Deploying TECLER on Vercel

TECLER runs on Vercel with the Postgres database Vercel provides through its Neon integration. One connection string is enough: you don't create database roles or run migrations by hand.

## 1. Create the project

1. In Vercel, **Add New → Project** and import `kanji8210/tecler`.
2. Set **Root Directory** to `apps/web`. Vercel detects Next.js and the pnpm workspace; leave the build and install commands on their defaults.

## 2. Add the database

1. Open the project, then **Storage → Create Database → Neon (Postgres)**.
2. Pick a region close to your shops. For Kenya, Europe (Frankfurt) is usually the nearest.
3. Connect it to **Production** and **Preview** (and **Development** if you want `vercel env pull` locally). Leave **Custom Prefix** empty, so the variables are named `DATABASE_URL` and `DATABASE_URL_UNPOOLED`.
4. Optional: tick **Create database branch for deployment → Preview**, so every preview deployment gets its own copy of the database instead of sharing production's.

## 3. Add the other environment variables

In **Settings → Environment Variables**:

| Name | Value | Environments |
| --- | --- | --- |
| `BETTER_AUTH_SECRET` | output of `openssl rand -base64 32` | All |
| `BETTER_AUTH_URL` | your production address, e.g. `https://tecler.vercel.app` | Production |
| `TECLER_SECRETS_KEY` | output of `openssl rand -base64 32`. Never change it once shops have saved keys | All |
| `CRON_SECRET` | output of `openssl rand -hex 32` | Production |
| `ETIMS_BASE_URL` | `https://etims-api-sbx.kra.go.ke/etims-api` until KRA certifies | All |
| `MPESA_ENV` | `sandbox` | All |
| `PUBLIC_APP_URL` | only if M-Pesa and Pesapal should call back to a different address than `BETTER_AUTH_URL` | Production |
| `SMTP_USER` | the Gmail address that sends "confirm your email" and "reset your password" | Production (and Preview if you want real emails there) |
| `SMTP_PASS` | a Google app password for that account (see below), not its normal password | Production (and Preview) |
| `EMAIL_FROM` | optional sender name and address, e.g. `TECLER <you@gmail.com>`. Defaults to `TECLER <SMTP_USER>` | Production |
| `SUPER_ADMIN_EMAILS` | your own email(s), comma separated. They get the platform admin dashboard at `/admin` once they've signed up and confirmed the email | Production (and Preview) |

Without `SMTP_USER` and `SMTP_PASS` (or a `RESEND_API_KEY`, the other option), account emails only appear in the function logs.

### Sending account emails from Gmail

1. On the Google account, turn on 2-Step Verification (myaccount.google.com, Security).
2. Open myaccount.google.com/apppasswords, create an app password named "TECLER" and copy the 16 letters.
3. In Vercel, set `SMTP_USER` to the Gmail address and `SMTP_PASS` to the app password, then redeploy.

Gmail sends up to about 500 emails a day from a normal account and the sender shows as your Gmail address. That's fine for pilots; move to a sending service on a TECLER domain (Resend: set `RESEND_API_KEY` and remove the SMTP settings) before many shops sign up.

Leave `TECLER_PLAN_OVERRIDE` unset in production.

## 4. Deploy

Deploy (or push to `main`). The web app's build runs `pnpm --filter @tecler/db migrate:auto` before `next build`, which applies every migration with `DATABASE_URL_UNPOOLED`. The first deploy creates all tables, the security policies and the `tecler_app` role. Later deploys apply only new migrations.

The nightly forecast job in `apps/web/vercel.json` is picked up automatically as a Vercel Cron Job.

## 5. Turn on shop backups (the KSh 12,000 plan)

1. Open the project, then **Storage → Create Storage → Blob**, and set the access to **Private**. These files hold shops' records, and a public store won't work.
2. Connect it to **Production**. Vercel adds `BLOB_STORE_ID` by itself, so there is no key to copy.
3. Check that `CRON_SECRET` is set for Production, then redeploy.

The Pricing page and **Settings → Plan and payment** offer the plan as soon as the store is connected. `/api/cron/backups` runs every night after 01:00 Nairobi time, saves a zip of spreadsheets for each shop on the plan and deletes copies older than 30 days. A shop's page in `/admin` shows its last copy and warns when there is none from the last two days; the function log says why.

These copies are for shop owners to download. They can't be loaded back into TECLER yet, and they don't replace Neon's own point-in-time restore for the whole database.

## How shop isolation works on Vercel

Neon's owner role (`neondb_owner`) can bypass row-level security. So the app never reads shop data as that role:

- Migration `0023_app_role` creates a restricted `tecler_app` role (no login, no `BYPASSRLS`), grants it the app's tables, and lets the owner role switch to it.
- `withTenant()` switches each shop transaction to `tecler_app` before running any query, so row-level security always applies, even though the connection string is the owner's.

You can check it from the Neon SQL editor after the first deploy:

```sql
select rolname, rolcanlogin, rolbypassrls from pg_roles where rolname = 'tecler_app';
-- tecler_app | f | f
select pg_has_role('neondb_owner', 'tecler_app', 'SET');
-- t
```

## Troubleshooting

- **The build log says `No DATABASE_URL, skipping migrations`.** The database isn't connected to that environment, or it was connected with a prefix. Reconnect it without a prefix.
- **Sign-in fails on a preview URL.** `BETTER_AUTH_URL` points at production. Leave it unset for Preview so Better Auth uses the request's own address, or test sign-in on production.
- **Running migrations from your computer.** `vercel env pull apps/web/.env.local`, then `DATABASE_URL_UNPOOLED=... pnpm db:migrate`. Use the owner connection string Vercel gave you, not a `tecler_app` one.
