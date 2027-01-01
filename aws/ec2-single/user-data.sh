#!/usr/bin/env bash
# shellcheck disable=SC2154 # Variables below are interpolated by Terraform templatefile()
set -euo pipefail

apt-get update
apt-get install -y --no-install-recommends docker.io curl jq
mkdir -p /etc/docker
cat > /etc/docker/daemon.json <<'EOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "50m",
    "max-file": "3"
  }
}
EOF
systemctl enable --now docker

RUNNER_PLATFORM="${runner_platform}"
DOCKER_IMAGE="${docker_image}"
RUNNER_URL="${runner_url}"
RUNNER_TOKEN="${runner_token}"
RUNNER_NAME="${runner_name}"
RUNNER_LABELS="${runner_labels}"
AZP_POOL="${azp_pool}"
RUNNER_COUNT="${runner_count}"
EPHEMERAL="${ephemeral}"

if [ "$RUNNER_COUNT" -eq 0 ]; then
  RUNNER_COUNT=$(nproc)
fi

docker pull "$DOCKER_IMAGE"

for i in $(seq 1 "$RUNNER_COUNT"); do
  NAME="$RUNNER_NAME-$i"
  case "$RUNNER_PLATFORM" in
    github-runner)
      docker run -d --restart unless-stopped --name "$NAME" \
        -e GITHUB_URL="$RUNNER_URL" \
        -e GITHUB_TOKEN="$RUNNER_TOKEN" \
        -e RUNNER_NAME="$NAME" \
        -e RUNNER_LABELS="$RUNNER_LABELS" \
        -v /var/run/docker.sock:/var/run/docker.sock \
        "$DOCKER_IMAGE"
      ;;
    gitlab-runner)
      docker run -d --restart unless-stopped --name "$NAME" \
        -e GITLAB_URL="$RUNNER_URL" \
        -e GITLAB_TOKEN="$RUNNER_TOKEN" \
        -e RUNNER_NAME="$NAME" \
        -e RUNNER_TAGS="$RUNNER_LABELS" \
        -v /var/run/docker.sock:/var/run/docker.sock \
        "$DOCKER_IMAGE"
      ;;
    azure-devops-agent)
      EXTRA_ARGS=()
      if [ "$EPHEMERAL" = "true" ]; then
        EXTRA_ARGS+=(--once)
      fi
      docker run -d --restart unless-stopped --name "$NAME" \
        -e AZP_URL="$RUNNER_URL" \
        -e AZP_TOKEN="$RUNNER_TOKEN" \
        -e AZP_POOL="$AZP_POOL" \
        -e AZP_AGENT_NAME="$NAME" \
        -v /var/run/docker.sock:/var/run/docker.sock \
        "$DOCKER_IMAGE" "$${EXTRA_ARGS[@]}"
      ;;
  esac
done
