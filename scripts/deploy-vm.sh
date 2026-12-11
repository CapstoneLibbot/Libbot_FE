#!/usr/bin/env bash
set -Eeuo pipefail

IMAGE="${IMAGE:?IMAGE must be set to the published commit image}"
GHCR_USERNAME="${GHCR_USERNAME:-capstonelibbot}"
CONTAINER="libot-fe"
HOST_PORT="8080"
CONTAINER_PORT="8080"
DEPLOY_DIR="/var/www/libot-fe"
NGINX_SOURCE="$DEPLOY_DIR/nginx-libbot.conf"
NGINX_SITE="/etc/nginx/sites-available/libbot"
LEGACY_NGINX_SHA256="2666d0eea5ad6cbade162851b821241393803c55f268d822b45310de2f9d82ca"
BACKUP_CONTAINER=""
NEW_CONTAINER_CREATED=0
PREVIOUS_CONTAINER_STOPPED=0
DEPLOY_SUCCEEDED=0
NGINX_BACKUP=""
NGINX_CONFIG_CHANGED=0
GHCR_TOKEN="${GHCR_TOKEN:-}"
DOCKER_CONFIG="$(mktemp -d)"
export DOCKER_CONFIG
trap 'status=$?; rm -rf "$DOCKER_CONFIG"; exit "$status"' EXIT

if [[ -z "$GHCR_TOKEN" && ! -t 0 ]]; then
    IFS= read -r GHCR_TOKEN || true
fi
if [[ -z "$GHCR_TOKEN" ]]; then
    echo "GHCR token is required." >&2
    exit 1
fi
if [[ ! -r "$NGINX_SOURCE" ]]; then
    echo "Nginx deployment configuration is missing: $NGINX_SOURCE" >&2
    exit 1
fi
if [[ ! -f "$NGINX_SITE" ]]; then
    echo "Expected Nginx site is missing: $NGINX_SITE" >&2
    exit 1
fi

desired_nginx_sha="$(sha256sum "$NGINX_SOURCE" | awk '{print $1}')"
current_nginx_sha="$(sha256sum "$NGINX_SITE" | awk '{print $1}')"
if [[ "$current_nginx_sha" != "$LEGACY_NGINX_SHA256" && "$current_nginx_sha" != "$desired_nginx_sha" ]]; then
    echo "The active Nginx site changed unexpectedly; refusing to overwrite it." >&2
    exit 1
fi

if docker container inspect "$CONTAINER" >/dev/null 2>&1; then
    current_binding="$(docker inspect --format '{{with (index .HostConfig.PortBindings "8080/tcp")}}{{range .}}{{println .HostIp .HostPort}}{{end}}{{end}}' "$CONTAINER")"
    if [[ "$current_binding" != "127.0.0.1 8080" ]]; then
        echo "$CONTAINER has an unexpected port binding: $current_binding" >&2
        exit 1
    fi
elif ss -H -ltn 'sport = :8080' | grep -q .; then
    echo "127.0.0.1:8080 is already occupied by another service." >&2
    exit 1
fi

printf '%s' "$GHCR_TOKEN" | docker login ghcr.io --username "$GHCR_USERNAME" --password-stdin >/dev/null
unset GHCR_TOKEN
docker pull "$IMAGE"

rollback() {
    local exit_code=$?
    if [[ "$DEPLOY_SUCCEEDED" -eq 1 ]]; then
        return
    fi
    if [[ "$NEW_CONTAINER_CREATED" -eq 1 ]] && docker container inspect "$CONTAINER" >/dev/null 2>&1; then
        local failed_name="${CONTAINER}-failed-$(date +%s)-$$"
        docker stop "$CONTAINER" >/dev/null 2>&1 || true
        docker rename "$CONTAINER" "$failed_name" >/dev/null 2>&1 || true
    fi
    if [[ -n "$BACKUP_CONTAINER" ]] && docker container inspect "$BACKUP_CONTAINER" >/dev/null 2>&1; then
        docker rename "$BACKUP_CONTAINER" "$CONTAINER" >/dev/null 2>&1 || true
        docker start "$CONTAINER" >/dev/null 2>&1 || true
    elif [[ "$PREVIOUS_CONTAINER_STOPPED" -eq 1 ]] && docker container inspect "$CONTAINER" >/dev/null 2>&1; then
        docker start "$CONTAINER" >/dev/null 2>&1 || true
    fi
    if [[ "$NGINX_CONFIG_CHANGED" -eq 1 && -n "$NGINX_BACKUP" ]]; then
        cp -a "$NGINX_BACKUP" "$NGINX_SITE"
        if nginx -t; then
            systemctl reload nginx || true
        fi
    fi
    exit "$exit_code"
}
trap rollback ERR

if docker container inspect "$CONTAINER" >/dev/null 2>&1; then
    BACKUP_CONTAINER="${CONTAINER}-previous-$(date +%s)-$$"
    docker stop "$CONTAINER"
    PREVIOUS_CONTAINER_STOPPED=1
    if ! docker rename "$CONTAINER" "$BACKUP_CONTAINER"; then
        docker start "$CONTAINER" >/dev/null 2>&1 || true
        PREVIOUS_CONTAINER_STOPPED=0
        BACKUP_CONTAINER=""
        echo 'Could not preserve the existing frontend container; it was restarted.' >&2
        false
    fi
fi

docker run -d \
    --name "$CONTAINER" \
    --restart unless-stopped \
    --publish "127.0.0.1:${HOST_PORT}:${CONTAINER_PORT}" \
    "$IMAGE" >/dev/null
NEW_CONTAINER_CREATED=1

for attempt in $(seq 1 18); do
    if [[ "$(docker inspect --format '{{.State.Health.Status}}' "$CONTAINER" 2>/dev/null || true)" == "healthy" ]] \
        && curl --fail --silent --show-error "http://127.0.0.1:${HOST_PORT}/health" >/dev/null; then
        break
    fi
    if [[ "$attempt" -eq 18 ]]; then
        echo "Frontend container did not become healthy." >&2
        false
    fi
    sleep 5
done

if [[ "$(docker inspect --format '{{.Config.Image}}' "$CONTAINER")" != "$IMAGE" ]]; then
    echo "Frontend image verification failed." >&2
    false
fi

if [[ "$current_nginx_sha" != "$desired_nginx_sha" ]]; then
    install -d -m 750 "$DEPLOY_DIR/nginx-backups"
    NGINX_BACKUP="$DEPLOY_DIR/nginx-backups/libbot.$(date +%s)-$$.conf"
    cp -a "$NGINX_SITE" "$NGINX_BACKUP"
    install -m 644 "$NGINX_SOURCE" "$NGINX_SITE"
    NGINX_CONFIG_CHANGED=1
    if ! nginx -t; then
        cp -a "$NGINX_BACKUP" "$NGINX_SITE"
        NGINX_CONFIG_CHANGED=0
        nginx -t
        echo "Nginx validation failed; the previous configuration was restored and not reloaded." >&2
        false
    fi
    systemctl reload nginx
fi

for attempt in $(seq 1 15); do
    if curl --fail --silent --show-error -H 'Host: 103.72.96.219' http://127.0.0.1/health >/dev/null 2>&1; then
        break
    fi
    if [[ "$attempt" -eq 15 ]]; then
        echo "Frontend health route did not become available through Nginx." >&2
        false
    fi
    sleep 1
done
curl --fail --silent --show-error --retry 5 --retry-delay 1 -H 'Host: 103.72.96.219' http://127.0.0.1/api/health >/dev/null

DEPLOY_SUCCEEDED=1
trap - ERR
printf '%s\n' "$IMAGE" > "$DEPLOY_DIR/current-image"
echo "Frontend deployment succeeded with $IMAGE; previous frontend container kept as ${BACKUP_CONTAINER:-none}."
