#!/usr/bin/env bash
set -Eeuo pipefail

IMAGE="${1:?usage: deploy-azure.sh <image:tag> [host-port]}"
HOST_PORT="${2:-80}"
CONTAINER="libot-fe"
DEPLOY_DIR="/var/www/libot-fe"
BACKUP_CONTAINER="libot-fe-rollback"
HEALTH_URL="http://127.0.0.1:${HOST_PORT}/health"

if [[ ! "$HOST_PORT" =~ ^[0-9]+$ ]] || (( HOST_PORT < 1 || HOST_PORT > 65535 )); then
  echo "Invalid host port: $HOST_PORT" >&2
  exit 2
fi

mkdir -p "$DEPLOY_DIR"

if docker ps --format '{{.Names}}' | grep -Fxq "$BACKUP_CONTAINER"; then
  echo "Rollback container name is already in use; refusing to modify containers." >&2
  exit 1
fi

if docker ps --format '{{.Names}}' | grep -Fxq "$CONTAINER"; then
  CURRENT_PORTS="$(docker port "$CONTAINER" 80/tcp 2>/dev/null || true)"
  if ! grep -Fq ":${HOST_PORT}" <<< "$CURRENT_PORTS"; then
    echo "$CONTAINER is using a different port mapping: $CURRENT_PORTS" >&2
    exit 1
  fi
elif command -v ss >/dev/null 2>&1 && ss -H -ltn "sport = :${HOST_PORT}" | grep -q .; then
  echo "Host port ${HOST_PORT} is already occupied. No service or container was stopped." >&2
  exit 1
fi

docker pull "$IMAGE"

HAD_PREVIOUS=0
if docker inspect "$CONTAINER" >/dev/null 2>&1; then
  HAD_PREVIOUS=1
  docker stop "$CONTAINER"
  if ! docker rename "$CONTAINER" "$BACKUP_CONTAINER"; then
    docker start "$CONTAINER" >/dev/null 2>&1 || true
    echo "Could not preserve the existing frontend container; it has been restarted." >&2
    exit 1
  fi
fi

rollback() {
  status=$?
  if (( status != 0 )); then
    echo "Frontend deployment failed; rolling back frontend container." >&2
    docker rm -f "$CONTAINER" >/dev/null 2>&1 || true
    if (( HAD_PREVIOUS == 1 )); then
      docker rename "$BACKUP_CONTAINER" "$CONTAINER" >/dev/null 2>&1 || true
      docker start "$CONTAINER" >/dev/null 2>&1 || true
    fi
  fi
  exit "$status"
}
trap rollback EXIT

docker run -d \
  --name "$CONTAINER" \
  --publish "${HOST_PORT}:80" \
  --restart unless-stopped \
  --health-cmd='wget -q -O /dev/null http://127.0.0.1/health || exit 1' \
  --health-interval=10s \
  --health-timeout=3s \
  --health-retries=6 \
  --health-start-period=5s \
  "$IMAGE" >/dev/null

healthy=0
for _ in $(seq 1 18); do
  state="$(docker inspect --format '{{.State.Health.Status}}' "$CONTAINER" 2>/dev/null || true)"
  if [[ "$state" == "healthy" ]] && curl --fail --silent "$HEALTH_URL" >/dev/null; then
    healthy=1
    break
  fi
  sleep 5
done

if (( healthy == 0 )); then
  echo "Frontend container did not become healthy at $HEALTH_URL" >&2
  exit 1
fi

printf '%s\n' "$IMAGE" > "$DEPLOY_DIR/current-image.tmp"
mv "$DEPLOY_DIR/current-image.tmp" "$DEPLOY_DIR/current-image"

if (( HAD_PREVIOUS == 1 )); then
  docker rm "$BACKUP_CONTAINER" >/dev/null
fi

trap - EXIT
echo "Deployed $IMAGE as $CONTAINER on host port $HOST_PORT"
