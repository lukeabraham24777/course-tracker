#!/usr/bin/env bash
# One-command install on a fresh Ubuntu server (e.g. Oracle Cloud Always Free).
#
#   curl -fsSL https://raw.githubusercontent.com/lukeabraham24777/course-tracker/claude/beautiful-hawking-8na4vw/scripts/setup-server.sh | bash
#
# Installs Docker, opens ports 80/443, clones the app, writes .env (asks for
# your Gmail app password), checks that Howdy is reachable from this server,
# and starts website + seat monitor + Postgres + HTTPS. Safe to re-run: it
# updates the code and keeps your .env and data.
set -euo pipefail

REPO="https://github.com/lukeabraham24777/course-tracker.git"
BRANCH="claude/beautiful-hawking-8na4vw"
DIR="$HOME/course-tracker"

say() { printf '\n\033[1;31m==>\033[0m \033[1m%s\033[0m\n' "$*"; }
ask() { local p="$1" d="${2:-}" v; read -r -p "$p${d:+ [$d]}: " v </dev/tty; echo "${v:-$d}"; }
asks() { local p="$1" v; read -r -s -p "$p: " v </dev/tty; echo >&2; echo "$v"; }

# ---------------------------------------------------------------- docker
if ! command -v docker >/dev/null; then
  say "Installing Docker"
  curl -fsSL https://get.docker.com | sudo sh
  sudo usermod -aG docker "$USER" || true
fi
DOCKER="docker"; docker info >/dev/null 2>&1 || DOCKER="sudo docker"

# ---------------------------------------------------------------- firewall
# Oracle's Ubuntu images block everything except SSH with iptables.
if sudo iptables -L INPUT -n 2>/dev/null | grep -q "REJECT"; then
  say "Opening ports 80 and 443 in the server firewall"
  for p in 80 443; do
    sudo iptables -C INPUT -p tcp --dport $p -j ACCEPT 2>/dev/null || sudo iptables -I INPUT 1 -p tcp --dport $p -j ACCEPT
  done
  if command -v netfilter-persistent >/dev/null; then sudo netfilter-persistent save; else
    sudo DEBIAN_FRONTEND=noninteractive apt-get install -y iptables-persistent >/dev/null && sudo netfilter-persistent save; fi
fi
command -v ufw >/dev/null && sudo ufw status | grep -q active && { sudo ufw allow 80/tcp; sudo ufw allow 443/tcp; } || true

# ---------------------------------------------------------------- code
say "Fetching the app"
if [ -d "$DIR/.git" ]; then git -C "$DIR" fetch -q origin "$BRANCH" && git -C "$DIR" checkout -q "$BRANCH" && git -C "$DIR" reset -q --hard "origin/$BRANCH"
else sudo apt-get install -y git >/dev/null 2>&1 || true; git clone -q -b "$BRANCH" "$REPO" "$DIR"; fi
cd "$DIR"

# ---------------------------------------------------------------- .env
if [ ! -f .env ]; then
  say "Configuring"
  IP=$(curl -fsS https://api.ipify.org || echo "")
  echo "Your server's public IP: ${IP:-unknown}"
  echo "Pick a hostname. Free options:"
  echo "  - ${IP//./-}.sslip.io   (works immediately, no signup)"
  echo "  - yourname.duckdns.org  (free at duckdns.org, point it at $IP)"
  DOMAIN=$(ask "Hostname" "${IP//./-}.sslip.io")
  echo
  echo "Alert emails are sent from a Gmail account using an App Password"
  echo "(create one at https://myaccount.google.com/apppasswords; needs 2-Step Verification)."
  SMTP_USER=$(ask "Gmail address to send from")
  SMTP_PASS=$(asks "Gmail App Password (input hidden)")
  cat > .env <<EOF
DOMAIN="$DOMAIN"
POSTGRES_PASSWORD="$(openssl rand -hex 24)"
NEXTAUTH_SECRET="$(openssl rand -base64 32)"
SMTP_HOST="smtp.gmail.com"
SMTP_PORT="465"
SMTP_USER="$SMTP_USER"
SMTP_PASS="$SMTP_PASS"
EMAIL_FROM="Course Tracker <$SMTP_USER>"
POLL_INTERVAL_SECONDS="30"
SCAN_TERMS=""
HOWDY_BROWSER_FALLBACK="0"
GOOGLE_CLIENT_ID=""
GOOGLE_CLIENT_SECRET=""
EOF
  chmod 600 .env
fi

# ---------------------------------------------------------------- howdy check
say "Checking that Howdy (TAMU) answers this server"
CODE=$(curl -s -o /tmp/howdy.json -w '%{http_code}' -A "Mozilla/5.0" https://howdy.tamu.edu/api/all-terms || echo 000)
if [ "$CODE" = "200" ] && head -c 1 /tmp/howdy.json | grep -q '\['; then
  echo "OK: Howdy is reachable. Seat monitoring will work from here."
else
  echo "WARNING: Howdy answered HTTP $CODE (probably a Cloudflare block on this server's IP)."
  echo "The website will still run, but the sidebar will show 'Monitor offline'."
  echo "See README > 'If Howdy blocks your server' for the fix."
fi

# ---------------------------------------------------------------- start
say "Building and starting (first build takes a few minutes)"
$DOCKER compose up -d --build
DOMAIN=$(grep '^DOMAIN=' .env | cut -d'"' -f2)
say "Done! Open https://$DOMAIN"
echo "Logs:    cd $DIR && $DOCKER compose logs -f app"
echo "Update:  re-run this script"
