#!/bin/bash
# Ship the game to the NAS and (re)start it.
#
#   ./deploy.sh         check the theme, copy the app + theme + .env, recreate the container
#   ./deploy.sh --logs  ...then follow the server log
#
# Where it goes comes from DEPLOY_HOST and DEPLOY_DIR in .env (see .env.example).
set -euo pipefail

FOLLOW_LOGS=0
for arg in "$@"; do
  case "$arg" in
    --logs) FOLLOW_LOGS=1 ;;
    *) echo "unknown option: $arg" >&2; exit 2 ;;
  esac
done

cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "✗ .env is missing. Copy the example and fill it in:  cp .env.example .env" >&2
  exit 1
fi
# read one setting from .env (the environment wins), without running the file as shell code
env_value() { local v; v="$(sed -n "s/^$1=//p" .env | tail -n 1)"; v="${v%\"}"; v="${v#\"}"; v="${v%\'}"; v="${v#\'}"; printf '%s' "$v"; }
NAS="${DEPLOY_HOST:-$(env_value DEPLOY_HOST)}"
NAS_DIR="${DEPLOY_DIR:-$(env_value DEPLOY_DIR)}"
[ -n "$NAS" ] || { echo "✗ DEPLOY_HOST is not set in .env (for example DEPLOY_HOST=admin@my-nas.local)" >&2; exit 1; }
[ -n "$NAS_DIR" ] || { echo "✗ DEPLOY_DIR is not set in .env (for example DEPLOY_DIR=/share/CACHEDEV1_DATA/KingdomClash)" >&2; exit 1; }
DOCKER_ENV='export PATH=/share/CACHEDEV1_DATA/.qpkg/container-station/bin:$PATH; export DOCKER_HOST=unix:///var/run/system-docker.sock'

# never ship a theme the server would refuse: this prints exactly what is missing
if command -v node >/dev/null 2>&1; then
  echo "→ Checking the theme"
  if ! out="$(node server.js --check 2>&1)"; then echo "$out" >&2; exit 1; fi
else
  echo "! node is not installed here, so the theme was not checked before copying"
fi

# state.json (scores, used questions) and spotify.json (the Spotify sign-in) live only on the NAS and are left alone.
echo "→ Copying to $NAS:$NAS_DIR/"
ssh "$NAS" "mkdir -p '$NAS_DIR' && rm -rf '$NAS_DIR/public' '$NAS_DIR/data' '$NAS_DIR/theme'"
COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata --exclude 'theme/unused' --exclude '.DS_Store' \
  -cf - docker-compose.yml server.js theme-loader.js public theme .env \
  | ssh "$NAS" "tar -xf - -C '$NAS_DIR'"

echo "→ Restarting container"
ssh "$NAS" "$DOCKER_ENV; cd '$NAS_DIR' && docker compose up -d --quiet-pull --force-recreate --remove-orphans" >/dev/null

# if the server stopped right away, show why
sleep 3
if ! ssh "$NAS" "$DOCKER_ENV; docker inspect -f '{{.State.Running}} {{.RestartCount}}' kingdom-clash" | grep -q '^true 0$'; then
  echo "✗ The game did not start. Its log:" >&2
  ssh "$NAS" "$DOCKER_ENV; docker logs --tail 40 kingdom-clash" >&2 || true
  exit 1
fi

echo "✓ Live at http://${NAS#*@}:8420/  (TV: /tv.html, host: /host.html, clue-giver: /card.html)"

if [ "$FOLLOW_LOGS" = 1 ]; then
  ssh -t "$NAS" "$DOCKER_ENV; docker logs -f --tail 50 kingdom-clash"
fi
