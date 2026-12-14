#!/usr/bin/env bash
# Start backend + Expo inside a GitHub Codespace:  bash scripts/cloud-start.sh
set -e
cd "$(dirname "$0")/.."
ROOT="$PWD"

if [ -z "$CODESPACE_NAME" ]; then
  echo "This script only runs inside a GitHub Codespace."; exit 1
fi
if [ ! -f backend/.env ] && { [ -z "$MONGO_URL" ] || [ -z "$DB_NAME" ]; }; then
  echo "Missing MONGO_URL / DB_NAME. Add them as Codespaces secrets, then restart the codespace."; exit 1
fi

echo "==> Add this IP in MongoDB Atlas > Network Access:  $(curl -s https://api.ipify.org)"
read -r -p "Press Enter once it shows Active... "

cd "$ROOT/backend"
[ -d venv ] || python3 -m venv venv
. venv/bin/activate
# These two packages come from a private source and the backend does not import them.
grep -vE '^(emergentintegrations|litellm)' requirements.txt > /tmp/requirements-cloud.txt
pip install -q -r /tmp/requirements-cloud.txt
uvicorn server:app --port 8001 > /tmp/backend.log 2>&1 &
BACKEND_PID=$!
trap 'kill $BACKEND_PID 2>/dev/null' EXIT

echo "==> Starting backend (log: /tmp/backend.log)"
until curl -s -o /dev/null http://127.0.0.1:8001/docs; do
  kill -0 $BACKEND_PID 2>/dev/null || { tail -n 15 /tmp/backend.log; exit 1; }
  sleep 2
done

if ! gh codespace ports visibility 8001:public -c "$CODESPACE_NAME"; then
  echo "!! Open the PORTS tab and set port 8001 visibility to Public."
  read -r -p "Press Enter when done... "
fi

URL="https://${CODESPACE_NAME}-8001.${GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN:-app.github.dev}"
cd "$ROOT/frontend"
touch .env
sed -i '/^EXPO_PUBLIC_BACKEND_URL=/d' .env
printf '\nEXPO_PUBLIC_BACKEND_URL=%s\n' "$URL" >> .env
echo "==> Backend address: $URL"

npx --yes yarn@1.22.22 install --ignore-engines
npx expo start --tunnel -c
