# Deploying TECLER on your own server (VPS)

One script turns a fresh **Ubuntu 24.04** server into a running TECLER: PostgreSQL, the app, HTTPS, a firewall, nightly backups and the nightly forecast job. Use at least 2 GB of memory; 4 GB is comfortable.

## 1. Point the domain at the server

At your domain registrar, add **A records** with the server's IP address:

| Name | Type | Value |
| --- | --- | --- |
| `app` | A | the server's IP |
| `@` | A | the server's IP |
| `www` | A | the server's IP |

Tills keep their offline data per web address, so choose the app's address once and keep it. The website is part of the app: visitors see it at the same address, and signed-in shops go straight to TECLER. `tecler.co.ke` forwards there.

## 2. Run the script

Sign in to the server as root (SSH, or the provider's web console) and run:

```bash
curl -fsSLo setup.sh https://raw.githubusercontent.com/kanji8210/tecler/main/deploy/setup.sh
sudo bash setup.sh --domain app.tecler.co.ke --redirect tecler.co.ke --redirect www.tecler.co.ke --email you@example.com
```

The email gets Let's Encrypt's expiry notices and becomes the platform admin (`SUPER_ADMIN_EMAILS`). By running the script you accept the [Let's Encrypt subscriber agreement](https://letsencrypt.org/repository/).

If the domain doesn't point at the server yet, the script finishes everything except HTTPS and says so. Run the same command again once it does. Running it again is always safe: it keeps the secrets and the data.

## 3. Account emails

Sign-up confirmation and password reset emails need a mail account. Edit `/etc/tecler/tecler.env`, fill in `SMTP_USER` and `SMTP_PASS` (a Google app password, see [deploy-vercel.md](deploy-vercel.md)), then:

```bash
sudo systemctl restart tecler
```

Until then the emails only appear in the log. The platform admin has to confirm their email before `/admin` opens.

## 4. Keep a copy of the secrets

Copy `/etc/tecler/tecler.env` somewhere safe that isn't the server. Without its `TECLER_SECRETS_KEY`, a restored database can't read the shops' saved M-Pesa, Pesapal and eTIMS keys.

## Day to day

| Task | Command |
| --- | --- |
| Update to the latest `main` | `sudo tecler-update` |
| Go back to an earlier commit | `sudo tecler-update <full commit id>` |
| See the app's log | `sudo journalctl -u tecler -f` |
| Back up now | `sudo tecler-backup` |

An update builds beside the running app, backs up the database, runs migrations, then switches. If the new version doesn't answer, the previous one goes back automatically. Migrations are not undone; the backup from just before is in `/var/backups/tecler`.

Backups run nightly at 02:30 Nairobi time and are kept for 14 days, **on the same server**. Turn on the provider's own server backups too, or copy the files elsewhere, so losing the server doesn't lose the data.

### Copies for shops on the plan with backup

To offer the KSh 12,000 plan on your own server, set `BACKUP_DIR` in `/etc/tecler/tecler.env` to a folder the `tecler` user can write to, on another disk or mounted storage, and call `/api/cron/backups` every night the way `tecler-forecasts` calls the forecast job. The setup script doesn't do this yet.

### Restoring a backup

This replaces the current data with the backup's.

```bash
sudo tecler-backup before-restore
sudo systemctl stop tecler
sudo -u postgres dropdb tecler
sudo -u postgres createdb -O tecler_owner tecler
sudo cat /var/backups/tecler/<file>.dump | sudo -u postgres pg_restore -d tecler
sudo systemctl start tecler
```

## How shops stay separate

The app connects as `tecler_app`, which isn't a superuser and can't bypass row-level security. Migrations run as a different role, `tecler_owner`, whose password only root can read. See [database.md](database.md).
