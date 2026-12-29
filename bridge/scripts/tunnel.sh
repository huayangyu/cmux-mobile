#!/usr/bin/env bash
set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
BRIDGE_DIR="$(cd "${SCRIPT_DIR}/.." && pwd)"

if [[ -f "${BRIDGE_DIR}/.env.local" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${BRIDGE_DIR}/.env.local"
  set +a
elif [[ -f "${BRIDGE_DIR}/.env" ]]; then
  set -a
  # shellcheck disable=SC1091
  source "${BRIDGE_DIR}/.env"
  set +a
fi

SSH_HOST="${CMUX_TUNNEL_HOST:-}"
REMOTE_PORT="${CMUX_TUNNEL_REMOTE_PORT:-18787}"
LOCAL_PORT="${CMUX_BRIDGE_PORT:-8787}"
PUBLIC_URL="${CMUX_PUBLIC_WSS_URL:-wss://your-domain.com/cmux/ws}"

if [[ -z "${SSH_HOST}" ]]; then
  echo "❌ CMUX_TUNNEL_HOST is not set."
  echo "   Copy bridge/.env.example to bridge/.env.local and set CMUX_TUNNEL_HOST=<your-ssh-host>."
  exit 1
fi

echo "🔁 Starting auto-reconnecting SSH reverse tunnel:"
echo "   ${SSH_HOST}:127.0.0.1:${REMOTE_PORT} -> local 127.0.0.1:${LOCAL_PORT}"
echo "   Public WSS endpoint: ${PUBLIC_URL}"

while true; do
  ssh -N \
    -o BatchMode=yes \
    -o ExitOnForwardFailure=yes \
    -o ServerAliveInterval=30 \
    -o ServerAliveCountMax=3 \
    -o ConnectTimeout=10 \
    -R "127.0.0.1:${REMOTE_PORT}:127.0.0.1:${LOCAL_PORT}" \
    "${SSH_HOST}" || true

  echo "⚠️  Tunnel disconnected at $(date '+%H:%M:%S'), reconnecting in 3s..."
  sleep 3
done
