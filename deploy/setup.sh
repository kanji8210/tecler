#!/usr/bin/env bash
# Sets up TECLER on a fresh Ubuntu 24.04 server. Safe to run again: secrets and data are kept.
#
#   sudo bash setup.sh --domain app.example.co.ke --email you@example.com
#
# Add --redirect example.co.ke (repeatable) for other names that should open the app.
# See docs/deploy-vps.md.
set -euo pipefail
umask 022

DOMAIN="" EMAIL="" BRANCH="main" REPO="https://github.com/kanji8210/tecler.git"
REDIRECTS=()
usage() { echo "Usage: sudo bash setup.sh --domain app.example.co.ke --email you@example.com [--redirect example.co.ke] [--branch main]" >&2; exit 2; }
while [ $# -gt 0 ]; do
  [ $# -ge 2 ] || usage
  case "$1" in
    --domain) DOMAIN="$2" ;;
    --email) EMAIL="$2" ;;
    --redirect) REDIRECTS+=("$2") ;;
    --branch) BRANCH="$2" ;;
    --repo) REPO="$2" ;;
    *) usage ;;
  esac
  shift 2
done
for d in "$DOMAIN" ${REDIRECTS[@]+"${REDIRECTS[@]}"}; do
  [[ "$d" =~ ^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$ ]] || usage
done
[[ "$EMAIL" =~ ^[^@[:space:]]+@[^@[:space:]]+\.[^@[:space:]]+$ ]] || usage
[ "$(id -u)" = 0 ] || { echo "Run this with sudo." >&2; exit 1; }
. /etc/os-release
[ "$ID $VERSION_ID" = "ubuntu 24.04" ] || { echo "This script needs Ubuntu 24.04, found $PRETTY_NAME." >&2; exit 1; }

step() { printf '\n==> %s\n' "$*"; }

step "Installing packages"
export DEBIAN_FRONTEND=noninteractive
apt-get update -q
apt-get install -yq git curl ca-certificates xz-utils openssl postgresql nginx certbot ufw fail2ban unattended-upgrades

# next build needs about 2 GB. Without swap a small server kills it.
if [ "$(awk '/MemTotal/{print int($2/1024)}' /proc/meminfo)" -lt 6000 ] && [ -z "$(swapon --noheadings --show)" ]; then
  step "Adding 2 GB of swap"
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile
  grep -q '^/swapfile ' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

step "Firewall: only SSH and web"
# Read the real SSH port, so a provider that moved it doesn't get locked out.
for p in $(sshd -T 2>/dev/null | awk '$1=="port"{print $2}'); do ufw allow "$p/tcp" >/dev/null; done
ufw allow OpenSSH >/dev/null
ufw allow 80/tcp >/dev/null
ufw allow 443/tcp >/dev/null
ufw --force enable

step "Fetching TECLER ($BRANCH)"
id tecler >/dev/null 2>&1 || useradd --system --create-home --home-dir /opt/tecler --shell /usr/sbin/nologin tecler
chmod 755 /opt/tecler
[ -d /opt/tecler/repo/.git ] || runuser -u tecler -- git clone -q "$REPO" /opt/tecler/repo
runuser -u tecler -- git -C /opt/tecler/repo fetch -q origin "$BRANCH"
runuser -u tecler -- git -C /opt/tecler/repo checkout -q --detach FETCH_HEAD
SRC=/opt/tecler/repo/deploy

step "Settings and secrets in /etc/tecler"
install -d -m 750 -o root -g tecler /etc/tecler
if [ ! -f /etc/tecler/owner.env ]; then
  (umask 077; echo "DATABASE_URL_UNPOOLED=postgres://tecler_owner:$(openssl rand -hex 24)@127.0.0.1:5432/tecler" > /etc/tecler/owner.env)
fi
if [ ! -f /etc/tecler/tecler.env ]; then
  (umask 077; cat > /etc/tecler/tecler.env <<ENV
DATABASE_URL=postgres://tecler_app:$(openssl rand -hex 24)@127.0.0.1:5432/tecler
BETTER_AUTH_SECRET=$(openssl rand -base64 32)
BETTER_AUTH_URL=https://$DOMAIN
PUBLIC_APP_URL=https://$DOMAIN
# Encrypts shops' M-Pesa, Pesapal and eTIMS keys. Never change it, and keep a copy somewhere safe.
TECLER_SECRETS_KEY=$(openssl rand -base64 32)
CRON_SECRET=$(openssl rand -hex 32)
ETIMS_BASE_URL=https://etims-api-sbx.kra.go.ke/etims-api
MPESA_ENV=sandbox
# Platform admins, comma separated. They sign up and confirm their email first.
SUPER_ADMIN_EMAILS=$EMAIL
# Account emails. Gmail address and a Google app password (docs/deploy-vercel.md).
SMTP_USER=
SMTP_PASS=
ENV
  )
fi
# A changed domain on a later run.
sed -i -E "s#^(BETTER_AUTH_URL|PUBLIC_APP_URL)=.*#\1=https://$DOMAIN#" /etc/tecler/tecler.env
chown root:tecler /etc/tecler/tecler.env && chmod 640 /etc/tecler/tecler.env
echo "$BRANCH" > /etc/tecler/branch

step "Database"
systemctl enable --now postgresql
password_in() { sed -nE 's#^DATABASE_URL[A-Z_]*=postgres://[^:]+:([^@]+)@.*#\1#p' "$1"; }
# Two roles: the owner runs migrations, the app role is held to row-level security.
runuser -u postgres -- psql -qv ON_ERROR_STOP=1 <<SQL
select 'create role tecler_owner' where not exists (select from pg_roles where rolname = 'tecler_owner') \gexec
select 'create role tecler_app' where not exists (select from pg_roles where rolname = 'tecler_app') \gexec
alter role tecler_owner login nosuperuser nobypassrls password '$(password_in /etc/tecler/owner.env)';
alter role tecler_app login nosuperuser nobypassrls password '$(password_in /etc/tecler/tecler.env)';
select 'create database tecler owner tecler_owner' where not exists (select from pg_database where datname = 'tecler') \gexec
SQL

step "Services"
install -m 755 "$SRC/tecler-update" "$SRC/tecler-backup" "$SRC/tecler-forecasts" /usr/local/sbin/
install -m 644 "$SRC"/systemd/* /etc/systemd/system/
systemctl daemon-reload
systemctl enable tecler.service
systemctl enable --now tecler-backup.timer tecler-forecasts.timer

step "Building and starting the app (several minutes on a small server)"
/usr/local/sbin/tecler-update

step "Web server and HTTPS"
install -d -m 755 /var/www/tecler-acme
site() {
  sed "s/__DOMAIN__/$DOMAIN/g; s/__NAMES__/$DOMAIN ${REDIRECTS[*]-}/g" "$SRC/nginx/$1" > /etc/nginx/sites-available/tecler
  [ -e /proc/net/if_inet6 ] || sed -i '/listen \[::\]/d' /etc/nginx/sites-available/tecler
  ln -sfn /etc/nginx/sites-available/tecler /etc/nginx/sites-enabled/tecler
  rm -f /etc/nginx/sites-enabled/default
  nginx -t -q && systemctl reload-or-restart nginx
}
# Every name on the certificate, so the redirects work over HTTPS too.
names=(-d "$DOMAIN")
for d in ${REDIRECTS[@]+"${REDIRECTS[@]}"}; do names+=(-d "$d"); done
CERT="/etc/letsencrypt/live/$DOMAIN/fullchain.pem"
has_names() {
  [ -f "$CERT" ] || return 1
  local d
  for d in "$DOMAIN" ${REDIRECTS[@]+"${REDIRECTS[@]}"}; do
    openssl x509 -in "$CERT" -noout -checkhost "$d" | grep -q 'does match' || return 1
  done
}
[ -f "$CERT" ] || site http.conf
if has_names || certbot certonly --webroot -w /var/www/tecler-acme "${names[@]}" --cert-name "$DOMAIN" --expand \
     -m "$EMAIL" --agree-tos --no-eff-email --non-interactive --deploy-hook "systemctl reload nginx"; then
  site https.conf
  printf '\nTECLER is live at https://%s\n' "$DOMAIN"
else
  printf '\nThe app is running, but there is no HTTPS certificate yet.\n'
  printf 'Point an A record at this server for: %s. Once they resolve, run this command again.\n' "$DOMAIN ${REDIRECTS[*]-}"
  exit 1
fi
