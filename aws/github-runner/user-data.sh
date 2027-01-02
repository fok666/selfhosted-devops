#!/bin/bash
set -e

# User data script for GitHub Runner on AWS EC2

# Update and install packages
apt-get update
apt-get install -y docker.io curl jq unzip

# Install AWS CLI v2 if boot-time Secrets Manager fetch is configured
# shellcheck disable=SC2154  # runner_token_secret_arn is injected by Terraform templatefile()
if [ -n "${runner_token_secret_arn}" ] && ! command -v aws >/dev/null 2>&1; then
  curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-$(uname -m).zip" -o /tmp/awscliv2.zip
  unzip -q /tmp/awscliv2.zip -d /tmp
  /tmp/aws/install
  rm -rf /tmp/awscliv2.zip /tmp/aws
fi

# Configure Docker daemon log rotation to prevent disk exhaustion
mkdir -p /etc/docker
cat > /etc/docker/daemon.json << 'DOCKEREOF'
{
  "log-driver": "json-file",
  "log-opts": {
    "max-size": "50m",
    "max-file": "3"
  }
}
DOCKEREOF

# Start and enable Docker
systemctl start docker
systemctl enable docker

# Add ubuntu user to docker group
usermod -aG docker ubuntu

# Create stop script
cat > /opt/stop.sh << 'STOPEOF'
#!/bin/bash
set -e
echo "Stopping GitHub runners..."
RUNNER_CONTAINERS=$(docker ps --filter "name=github-runner-" --format "{{.Names}}" | sort)
if [ -z "$RUNNER_CONTAINERS" ]; then
  echo "No running GitHub runner containers found."
  exit 0
fi
for CONTAINER_NAME in $RUNNER_CONTAINERS; do
  echo "Stopping $CONTAINER_NAME..."
  docker stop -t 90 "$CONTAINER_NAME" > /dev/null 2>&1 || true
  docker rm "$CONTAINER_NAME" > /dev/null 2>&1 || true
  echo "  $CONTAINER_NAME stopped and removed"
done
echo "All GitHub runners stopped successfully!"
STOPEOF
chmod +x /opt/stop.sh

# Create EC2 spot termination monitor script (IMDSv2-compatible)
cat > /opt/ec2_monitor.sh << 'MONEOF'
#!/bin/bash
set -e
TOKEN_ENDPOINT='http://169.254.169.254/latest/api/token'
METADATA_ENDPOINT='http://169.254.169.254/latest/meta-data/spot/instance-action'
STOP_SCRIPT='/opt/stop.sh'

while true; do
  TOKEN=$(curl -s -f -X PUT "$TOKEN_ENDPOINT" -H "X-aws-ec2-metadata-token-ttl-seconds: 21600" 2>/dev/null || echo "")
  if [ -n "$TOKEN" ]; then
    RESPONSE=$(curl -s -f -H "X-aws-ec2-metadata-token: $TOKEN" "$METADATA_ENDPOINT" 2>/dev/null || echo "")
  else
    RESPONSE=$(curl -s -f "$METADATA_ENDPOINT" 2>/dev/null || echo "")
  fi

  if [ -n "$RESPONSE" ]; then
    echo "[$(date)] Spot instance termination notice detected!"
    echo "Termination details: $RESPONSE"
    TERMINATION_TIME=$(echo "$RESPONSE" | jq -r '.time' 2>/dev/null || echo "Unknown")
    ACTION=$(echo "$RESPONSE" | jq -r '.action' 2>/dev/null || echo "terminate")
    echo "Action: $ACTION"
    echo "Termination time: $TERMINATION_TIME"
    echo "Initiating graceful shutdown..."
    if [ -x "$STOP_SCRIPT" ]; then
      echo "Executing stop script: $STOP_SCRIPT"
      "$STOP_SCRIPT"
    else
      echo "Warning: Stop script not found or not executable: $STOP_SCRIPT"
    fi
    echo "Runners shutdown complete. Instance will terminate at: $TERMINATION_TIME"
    break
  fi
  sleep 5
done
MONEOF
chmod +x /opt/ec2_monitor.sh

# Set up systemd service for EC2 spot termination monitoring
cat > /etc/systemd/system/ec2-monitor.service << 'SVCEOF'
[Unit]
Description=EC2 Spot Termination Monitor
After=network.target

[Service]
Type=simple
ExecStart=/opt/ec2_monitor.sh
Restart=always
RestartSec=10
StandardOutput=append:/var/log/ec2_monitor.log
StandardError=append:/var/log/ec2_monitor.log

[Install]
WantedBy=multi-user.target
SVCEOF
systemctl daemon-reload
systemctl enable --now ec2-monitor.service

# Create GitHub runner startup script
cat > /opt/run-github-runners.sh << 'RUNEOF'
#!/bin/bash
set -e

GITHUB_URL="${github_url}"
GITHUB_TOKEN="${github_token}"
RUNNER_TOKEN_SECRET_ARN="${runner_token_secret_arn}"
if [ -n "$RUNNER_TOKEN_SECRET_ARN" ]; then
  GITHUB_TOKEN=$(aws secretsmanager get-secret-value --secret-id "$RUNNER_TOKEN_SECRET_ARN" --query SecretString --output text)
fi
RUNNER_LABELS="${runner_labels}"
RUNNER_COUNT="${runner_count}"
DOCKER_IMAGE="${runner_docker_image}"

# Production Features Configuration
ENABLE_CACHE="${enable_distributed_cache}"
CACHE_S3_BUCKET="${cache_s3_bucket_name}"
CACHE_S3_REGION="${cache_s3_bucket_region}"
CACHE_SHARED="${cache_shared}"
ENABLE_MONITORING="${enable_runner_monitoring}"
METRICS_PORT="${metrics_port}"

# Auto-detect runner count based on CPU count if runner_count is 0
if [ "$RUNNER_COUNT" = "0" ]; then
  CPU_COUNT=$(nproc)
  # Scale runner count based on available CPUs:
  # 1-2 CPUs: 1 runner
  # 3-4 CPUs: 2 runners
  # 5-8 CPUs: 3 runners
  # 9-16 CPUs: 4 runners
  # 17+ CPUs: CPU_COUNT / 4 (rounded up)
  if [ $CPU_COUNT -le 2 ]; then
    RUNNER_COUNT=1
  elif [ $CPU_COUNT -le 4 ]; then
    RUNNER_COUNT=2
  elif [ $CPU_COUNT -le 8 ]; then
    RUNNER_COUNT=3
  elif [ $CPU_COUNT -le 16 ]; then
    RUNNER_COUNT=4
  else
    RUNNER_COUNT=$(( (CPU_COUNT + 3) / 4 ))
  fi
  echo "Auto-detected $CPU_COUNT CPUs, will run $RUNNER_COUNT runners"
fi

# Calculate CPU limit per runner
CPU_COUNT=$(nproc)
MAX_CPU=$((CPU_COUNT / RUNNER_COUNT))
[ $MAX_CPU -lt 1 ] && MAX_CPU=1

echo "Starting $RUNNER_COUNT GitHub runner(s)..."

for R in $(seq 1 $RUNNER_COUNT); do
  RUNNER_NAME="runner-$(hostname)-$R"
  WORK_DIR="/mnt/runner$R/_work"
  CONTAINER_NAME="github-runner-$R"

  mkdir -p "$WORK_DIR"

  echo "Starting runner $R/$RUNNER_COUNT: $RUNNER_NAME"

  if docker ps -a --format '{{.Names}}' | grep -q "^$${CONTAINER_NAME}$"; then
    echo "  Removing existing container: $CONTAINER_NAME"
    docker rm -f "$CONTAINER_NAME" > /dev/null 2>&1 || true
  fi

  # Build docker run command safely using an array
  DOCKER_ARGS=(
    --privileged --tty --detach --cpus="$${MAX_CPU}"
    -e GITHUB_URL="$GITHUB_URL"
    -e GITHUB_TOKEN="$GITHUB_TOKEN"
    -e RUNNER_NAME="$RUNNER_NAME"
    -e RUNNER_LABELS="$RUNNER_LABELS"
    -e RUNNER_WORK_DIRECTORY="/_work"
  )

  # Add cache configuration if enabled
  if [ "$ENABLE_CACHE" = "true" ]; then
    echo "  Enabling S3 cache"
    DOCKER_ARGS+=(-e "ACTIONS_CACHE_URL=https://s3.$${CACHE_S3_REGION}.amazonaws.com/$${CACHE_S3_BUCKET}")
  fi

  # Add monitoring configuration if enabled
  if [ "$ENABLE_MONITORING" = "true" ]; then
    RUNNER_METRICS_PORT=$((METRICS_PORT + R - 1))
    echo "  Enabling metrics on port $RUNNER_METRICS_PORT"
    DOCKER_ARGS+=(-p "0.0.0.0:$RUNNER_METRICS_PORT:$METRICS_PORT")
  fi

  DOCKER_ARGS+=(
    -v /var/run/docker.sock:/var/run/docker.sock
    -v "$WORK_DIR":/_work
    --restart unless-stopped
    --name "$CONTAINER_NAME"
    "$DOCKER_IMAGE"
  )

  # Execute docker run
  docker run "$${DOCKER_ARGS[@]}"

  echo "  Container $CONTAINER_NAME started successfully"
done

echo "All runners started successfully!"
RUNEOF
chmod 700 /opt/run-github-runners.sh

# Configure CloudWatch Logs if enabled
# shellcheck disable=SC2154  # enable_centralized_logging is injected by Terraform templatefile()
ENABLE_LOGGING="${enable_centralized_logging}"
if [ "$ENABLE_LOGGING" = "true" ]; then
  echo "Configuring CloudWatch Logs..."

  # Install CloudWatch agent (architecture-aware for amd64/arm64)
  DEB_ARCH=$(dpkg --print-architecture)
  wget -q "https://s3.amazonaws.com/amazoncloudwatch-agent/ubuntu/$DEB_ARCH/latest/amazon-cloudwatch-agent.deb"
  dpkg -i -E ./amazon-cloudwatch-agent.deb
  rm amazon-cloudwatch-agent.deb

  # Create CloudWatch agent configuration
  cat > /opt/aws/amazon-cloudwatch-agent/etc/config.json << 'CWEOF'
{
  "logs": {
    "logs_collected": {
      "files": {
        "collect_list": [
          {
            "file_path": "/var/log/github-runner-init.log",
            "log_group_name": "${log_group_name}",
            "log_stream_name": "{instance_id}/init",
            "retention_in_days": ${log_retention_days}
          },
          {
            "file_path": "/var/log/ec2_monitor.log",
            "log_group_name": "${log_group_name}",
            "log_stream_name": "{instance_id}/monitor",
            "retention_in_days": ${log_retention_days}
          }
        ]
      }
    }
  }
}
CWEOF

  # Start CloudWatch agent
  /opt/aws/amazon-cloudwatch-agent/bin/amazon-cloudwatch-agent-ctl \
    -a fetch-config \
    -m ec2 \
    -s \
    -c file:/opt/aws/amazon-cloudwatch-agent/etc/config.json

  echo "CloudWatch Logs configured successfully"
fi

# Wait for Docker to be fully ready
sleep 10

# Start GitHub runners
/opt/run-github-runners.sh >> /var/log/github-runner-init.log 2>&1

echo "GitHub Runner instance initialization complete!"
