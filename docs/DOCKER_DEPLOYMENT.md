# LiBot Frontend Docker Deployment

The frontend has an independent image and container. It does not use or control the backend Compose project.

## Image and ports

- Image: `ghcr.io/capstonelibbot/libbot-fe:<git-sha>`
- Container: `libot-fe`
- VM mapping: host port `80` to container port `80`
- Backend remains at `ghcr.io/capstonelibbot/libbot-api`, container `libot-api`, host port `5205`.

The frontend image is a multi-stage build: Node 24 Alpine runs `npm ci` and `npm run build`; Nginx Alpine serves `dist`. Nginx handles SPA routes, gives hashed assets long immutable caching, and keeps `index.html` uncached.

## API configuration

Vite environment variables are embedded in JavaScript at image build time; they are not runtime container settings and must not contain secrets. The deployment workflow builds with:

```text
VITE_API_BASE_URL=http://20.239.60.50:5205/api
VITE_SIGNALR_URL=http://20.239.60.50:5205/robotHub
```

`jobApi.ts` uses the same configurable API origin and retains the existing `/api/...` request paths. Local Vite proxy target can be overridden with `VITE_DEV_API_PROXY_TARGET`; its default remains `http://127.0.0.1:5205` for local development.

## GitHub Actions

`.github/workflows/deploy.yml` runs CI and publishes images on pushes to `main` and manual dispatch. It runs `npm ci`, `npm run build` (including TypeScript validation), and `npm test`. Only after all checks pass does it publish a SHA-tagged image and `latest` to GHCR.

Deployment is a separate job and is disabled for normal pushes. Start the workflow manually from the `main` branch and set the `deploy` input to `true` to deploy the exact SHA image produced by that run.

Configure these repository Actions secrets:

- `AZURE_HOST`: VM hostname or IP.
- `AZURE_USER`: SSH user, currently `azureadmin`.
- `AZURE_SSH_KEY`: private key authorized for that user.
- `AZURE_KNOWN_HOSTS`: verified SSH host-key line(s) for the VM. Verify the fingerprint through a trusted channel before saving it.
- `GHCR_READ_TOKEN`: only needed if the GHCR package is private; use a read-only package token. The workflow uses `GITHUB_TOKEN` to publish.

The SSH user must be able to run Docker commands and create/manage `/var/www/libbot-fe`. No backend files or containers are referenced by the deploy script. Do not run the script with a different container name or change its scope.

## Azure network and CORS

The VM must accept inbound TCP port `80` for public frontend access. Add this rule manually in the Azure NSG/firewall after confirming that port 80 is available. CI checks the VM port before replacement and fails without stopping another process/container if the port is occupied. The deploy script retains the prior `libot-fe` container and restarts it if the new container fails its health check.

To manually roll back after a successful deployment, use the previous published SHA tag:

```bash
sudo /var/www/libot-fe/deploy-azure.sh ghcr.io/capstonelibbot/libot-fe:<previous-git-sha> 80
docker inspect --format '{{.State.Health.Status}}' libot-fe
curl --fail http://127.0.0.1/health
```

The script pulls the requested image before replacing `libot-fe`; it never stops any other container. Keep the previous GHCR SHA image available for this operation.

The backend currently binds CORS origins from `CorsAllowedOrigins`; `Libbot_BE/src/LiBot.Api/appsettings.json` includes the deployed frontend origin `http://20.239.60.50`. If the Azure backend environment overrides this setting, preserve the origin in its `CorsAllowedOrigins` configuration:

```text
CorsAllowedOrigins__0=http://20.239.60.50
```

Preserve any other required origins in the backend configuration. This frontend deployment does not modify the backend deployment, `.env`, container, SQL Server, database, port `5205`, or Azure firewall.

## Local Docker test

From the `Libbot_FE` directory:

```bash
docker build \
  --build-arg VITE_API_BASE_URL=http://20.239.60.50:5205/api \
  --build-arg VITE_SIGNALR_URL=http://20.239.60.50:5205/robotHub \
  -t libot-fe:local .
docker run --rm -p 8080:80 --name libot-fe-local libot-fe:local
```

Open `http://localhost:8080`. Test an SPA route by loading or refreshing a route such as `/maps` directly. Check `http://localhost:8080/health` for the container health endpoint.

Before allowing the GitHub workflow to deploy, add the secrets, verify SSH access and the host key, manually configure the Azure NSG port rule if needed, and ensure port 80 is available. A push to `main` only validates and publishes. To deploy, open GitHub Actions, select `LiBot Frontend CI/CD`, choose `Run workflow`, select `main`, set `deploy` to `true`, and start the run.
