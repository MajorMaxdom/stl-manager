#!/usr/bin/env bash
# Usage:
#   ./deploy.sh user@host [remote_dir] [ssh_port]
#
# Examples:
#   ./deploy.sh root@192.168.1.100
#   ./deploy.sh deploy@myserver.com /opt/stl-manager 2222
#
# Options (set as env vars before running):
#   MIGRATE_DATA=1   – also rsync ./data/ to the remote (STLs, thumbnails, DB)
#
# Requirements on local machine : rsync, ssh, scp
# Requirements on remote host   : docker, docker compose v2

set -euo pipefail

# ── Arguments ─────────────────────────────────────────────────────────────────
TARGET="${1:?  Usage: ./deploy.sh user@host [remote_dir] [ssh_port]}"
REMOTE_DIR="${2:-/opt/stl-manager}"
SSH_PORT="${3:-22}"
MIGRATE_DATA="${MIGRATE_DATA:-0}"

SSH="ssh -p $SSH_PORT -o StrictHostKeyChecking=accept-new -o ConnectTimeout=10"
SCP="scp -P $SSH_PORT -o StrictHostKeyChecking=accept-new"

BOLD="\033[1m"; GREEN="\033[32m"; YELLOW="\033[33m"; RED="\033[31m"; RESET="\033[0m"

step() { echo -e "\n${BOLD}→ $*${RESET}"; }
ok()   { echo -e "${GREEN}✓ $*${RESET}"; }
warn() { echo -e "${YELLOW}⚠ $*${RESET}"; }
die()  { echo -e "${RED}✗ $*${RESET}"; exit 1; }

# ── Pre-flight ─────────────────────────────────────────────────────────────────
step "Checking SSH access to $TARGET…"
$SSH "$TARGET" "echo ok" > /dev/null 2>&1 || die "Cannot reach $TARGET on port $SSH_PORT. Check SSH keys / host."
ok "SSH reachable"

step "Checking Docker on remote…"
$SSH "$TARGET" "docker compose version" > /dev/null 2>&1 \
  || $SSH "$TARGET" "docker-compose version" > /dev/null 2>&1 \
  || die "docker compose not found on remote. Install Docker + Compose plugin first."
ok "Docker compose available"

# ── Create remote directory ────────────────────────────────────────────────────
step "Creating $REMOTE_DIR on remote…"
$SSH "$TARGET" "mkdir -p '$REMOTE_DIR/data/stl' '$REMOTE_DIR/data/thumbnails'"

# ── Sync source ────────────────────────────────────────────────────────────────
step "Syncing source files…"
rsync -az --progress \
  -e "ssh -p $SSH_PORT -o StrictHostKeyChecking=accept-new" \
  --exclude='data/' \
  --exclude='__pycache__/' \
  --exclude='*.pyc' \
  --exclude='.git/' \
  --exclude='.gitignore' \
  --exclude='.env' \
  --exclude='deploy.sh' \
  --exclude='CLAUDE.md' \
  "$(dirname "$0")/" "$TARGET:$REMOTE_DIR/"
ok "Source synced"

# ── .env ──────────────────────────────────────────────────────────────────────
step "Checking .env on remote…"
if $SSH "$TARGET" "[ -f '$REMOTE_DIR/.env' ]"; then
  ok ".env already exists on remote — keeping it"
else
  LOCAL_ENV="$(dirname "$0")/.env"
  LOCAL_EXAMPLE="$(dirname "$0")/.env.example"
  if [ -f "$LOCAL_ENV" ]; then
    $SCP "$LOCAL_ENV" "$TARGET:$REMOTE_DIR/.env"
    ok ".env copied from local"
  elif [ -f "$LOCAL_EXAMPLE" ]; then
    $SCP "$LOCAL_EXAMPLE" "$TARGET:$REMOTE_DIR/.env"
    warn ".env.example copied as .env — edit $REMOTE_DIR/.env before use (SHARE_PATHS etc.)"
  else
    warn "No .env found — creating minimal default on remote"
    $SSH "$TARGET" "cat > '$REMOTE_DIR/.env'" <<'ENVEOF'
STL_DATA_DIR=/data/stl
THUMBNAIL_DIR=/data/thumbnails
DB_PATH=/data/stl_manager.db
SHARE_PATHS=
MAX_UPLOAD_SIZE_MB=500
LOG_LEVEL=info
ENVEOF
  fi
fi

# ── Optionally migrate data ────────────────────────────────────────────────────
if [ "$MIGRATE_DATA" = "1" ]; then
  step "Migrating data/ (STLs, thumbnails, DB)…"
  rsync -az --progress \
    -e "ssh -p $SSH_PORT -o StrictHostKeyChecking=accept-new" \
    "$(dirname "$0")/data/" "$TARGET:$REMOTE_DIR/data/"
  ok "Data migrated"
else
  echo "  (Skip data migration — set MIGRATE_DATA=1 to include STLs/DB)"
fi

# ── Build & start ──────────────────────────────────────────────────────────────
step "Building image and starting container on remote…"
$SSH "$TARGET" "cd '$REMOTE_DIR' && docker compose up --build -d"
ok "Container started"

# ── Health check ──────────────────────────────────────────────────────────────
step "Waiting for app to respond…"
for i in $(seq 1 15); do
  STATUS=$($SSH "$TARGET" "curl -sf -o /dev/null -w '%{http_code}' http://localhost:8000/ 2>/dev/null || echo 000")
  if [ "$STATUS" = "200" ]; then
    ok "App is up (HTTP 200)"
    break
  fi
  if [ "$i" = "15" ]; then
    warn "No HTTP 200 after 15s — check logs: ssh $TARGET 'cd $REMOTE_DIR && docker compose logs --tail=30'"
  fi
  sleep 1
done

# ── Done ──────────────────────────────────────────────────────────────────────
HOST_PART="${TARGET#*@}"
echo ""
echo -e "${BOLD}${GREEN}Deployment complete.${RESET}"
echo ""
echo "  App:   http://${HOST_PART}:8000"
echo "  Logs:  ssh $TARGET 'cd $REMOTE_DIR && docker compose logs -f'"
echo "  Stop:  ssh $TARGET 'cd $REMOTE_DIR && docker compose down'"
echo ""
echo "  To include your local STLs/DB on the next run:"
echo "  MIGRATE_DATA=1 ./deploy.sh $TARGET $REMOTE_DIR $SSH_PORT"
