# Single-Host Rollout (Docker Compose + systemd)

Deploy a self-hosted **GitHub Actions Runner**, **GitLab Runner**, or **Azure DevOps Agent** on any single Linux VM, bare-metal server, or local Docker host.

## Quick Start

```bash
cd single-host
cp .env.example .env
# Edit .env with your URL and token (never commit .env!)

# Start the runner you need via Compose profiles:
docker compose --profile github-runner up -d
# or
docker compose --profile gitlab-runner up -d
# or
docker compose --profile azure-devops-agent up -d
```

## Optional Isolated DinD Sidecar

To avoid mounting the host `/var/run/docker.sock`, enable the `dind` profile and set `DOCKER_HOST=tcp://dind:2375` in `.env`:

```bash
docker compose --profile github-runner --profile dind up -d
```

## Production Single-Host Service (`systemd`)

```bash
sudo mkdir -p /opt/selfhosted-runner
sudo cp docker-compose.yml .env /opt/selfhosted-runner/
sudo chmod 600 /opt/selfhosted-runner/.env
echo "RUNNER_PROFILE=github-runner" | sudo tee -a /opt/selfhosted-runner/.env
sudo cp systemd/selfhosted-runner.service /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemctl enable --now selfhosted-runner.service
```

## Notes on Compatibility

- **Ephemeral mode on a single host**: When using `--ephemeral` / `--once`, the container exits after one job; `restart: unless-stopped` automatically relaunches a clean container (ensure your token is a long-lived runner auth token or PAT with appropriate scope, not a 1-hour single-use registration token).
- **Multi-architecture**: All `ghcr.io/fok666/*` images support both `linux/amd64` and `linux/arm64` automatically.
