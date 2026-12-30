import {
  BASE_IMAGES,
  CLOUD_PROVIDERS,
  COMPONENTS,
  PLATFORMS,
  REPO_NAME,
  REPO_OWNER,
  RUNNERS,
  SIZING_TIERS
} from './catalog.js';

const APT_PKG_RE = /^[a-z0-9][a-z0-9+.-]{0,63}$/;
const TAG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;

/**
 * Resolve dependencies (e.g. az-pwsh -> powershell) and preserve catalog order.
 */
export function resolveComponents(selectedIds = []) {
  const validSet = new Set();
  for (const id of selectedIds) {
    if (COMPONENTS[id]) {
      validSet.add(id);
      const deps = COMPONENTS[id].requires || [];
      for (const dep of deps) {
        if (COMPONENTS[dep]) validSet.add(dep);
      }
    }
  }
  return Object.keys(COMPONENTS).filter((id) => validSet.has(id));
}

/**
 * Parse and strictly sanitize space/comma-separated apt package names.
 */
export function sanitizeAptPackages(raw = '') {
  if (!raw || typeof raw !== 'string') return { valid: [], rejected: [] };
  const tokens = raw
    .split(/[\s,]+/)
    .map((t) => t.trim())
    .filter(Boolean);
  const valid = [];
  const rejected = [];
  for (const token of tokens) {
    if (APT_PKG_RE.test(token)) {
      if (!valid.includes(token)) valid.push(token);
    } else {
      rejected.push(token);
    }
  }
  return { valid, rejected };
}

/**
 * Sanitize Docker tag for CLI & workflow inputs.
 */
export function sanitizeTag(tag = 'custom') {
  const cleaned = String(tag || 'custom').trim();
  if (TAG_RE.test(cleaned)) return cleaned;
  const fallback = cleaned.replace(/[^a-zA-Z0-9._-]/g, '-').replace(/^[^a-zA-Z0-9]+/, '');
  return fallback.slice(0, 64) || 'custom';
}

/**
 * Normalize configuration object with safe defaults.
 */
export function normalizeConfig(input = {}) {
  const runner = RUNNERS[input.runner] ? input.runner : 'github-runner';
  const baseImage = BASE_IMAGES[input.baseImage] ? input.baseImage : 'ubuntu:24.04';
  const validPlatformIds = PLATFORMS.map((p) => p.id);
  const rawPlatforms = Array.isArray(input.platforms) ? input.platforms : ['linux/amd64'];
  const platforms = validPlatformIds.filter((p) => rawPlatforms.includes(p));
  if (platforms.length === 0) platforms.push('linux/amd64');

  const components = resolveComponents(input.components || []);
  const { valid: extraAptPackages, rejected: rejectedAptPackages } = sanitizeAptPackages(
    Array.isArray(input.extraAptPackages)
      ? input.extraAptPackages.join(' ')
      : input.extraAptPackages || ''
  );

  const rawInfra = input.infra && typeof input.infra === 'object' ? input.infra : {};
  const cloud = CLOUD_PROVIDERS[rawInfra.cloud] ? rawInfra.cloud : 'aws';
  const cloudMeta = CLOUD_PROVIDERS[cloud];
  const validRegions = cloudMeta.regions.map((r) => r.id);
  const region = validRegions.includes(rawInfra.region) ? rawInfra.region : cloudMeta.defaultRegion;
  const tier = SIZING_TIERS[rawInfra.tier] ? rawInfra.tier : 'production';
  const rawProj = String(rawInfra.projectName || '').trim().replace(/[^a-zA-Z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  const projectName = rawProj || `${tier}-${runner}`;

  return {
    runner,
    baseImage,
    platforms,
    components,
    imageTag: sanitizeTag(input.imageTag || 'custom'),
    ephemeral: Boolean(input.ephemeral),
    nonRoot: input.nonRoot !== undefined ? Boolean(input.nonRoot) : true,
    pinVersions: Boolean(input.pinVersions),
    extraAptPackages,
    rejectedAptPackages,
    infra: {
      cloud,
      region,
      tier,
      projectName,
      useSpot: rawInfra.useSpot !== undefined ? Boolean(rawInfra.useSpot) : true,
      privateNetwork: rawInfra.privateNetwork !== undefined ? Boolean(rawInfra.privateNetwork) : true,
      distributedCache: Boolean(rawInfra.distributedCache),
      centralizedLogging: rawInfra.centralizedLogging !== undefined ? Boolean(rawInfra.centralizedLogging) : true,
      runnerMonitoring: Boolean(rawInfra.runnerMonitoring)
    }
  };
}

/**
 * Estimate image size in MB for display in the UI.
 */
export function estimateSizeMb(config) {
  const cfg = normalizeConfig(config);
  let total = BASE_IMAGES[cfg.baseImage].sizeMb + RUNNERS[cfg.runner].sizeMb;
  for (const id of cfg.components) {
    total += COMPONENTS[id].sizeMb;
  }
  total += cfg.extraAptPackages.length * 15;
  return total;
}

function renderRunnerInstallBlock(cfg) {
  const ephemeralFlag = cfg.ephemeral ? ' --ephemeral' : '';
  const onceFlag = cfg.ephemeral ? ' --once' : '';

  if (cfg.runner === 'github-runner') {
    return `# Install GitHub Actions Runner (multi-arch: x64 / arm64)
WORKDIR /home/runner/actions-runner
RUN RUNNER_ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "arm64" || echo "x64") \\
    && RUNNER_VERSION="\${GITHUB_RUNNER_VERSION:-\$(curl -fsSL https://api.github.com/repos/actions/runner/releases/latest | jq -r '.tag_name | ltrimstr(\"v\")')}" \\
    && curl -fsSL "https://github.com/actions/runner/releases/download/v\${RUNNER_VERSION}/actions-runner-linux-\${RUNNER_ARCH}-\${RUNNER_VERSION}.tar.gz" -o /tmp/runner.tar.gz \\
    && tar -xzf /tmp/runner.tar.gz -C /home/runner/actions-runner \\
    && rm -f /tmp/runner.tar.gz \\
    && /home/runner/actions-runner/bin/installdependencies.sh \\
    && rm -rf /var/lib/apt/lists/*

# Self-contained GitHub Actions Runner entrypoint
COPY --chmod=755 <<'EOF' /usr/local/bin/entrypoint.sh
#!/usr/bin/env bash
set -euo pipefail

: "\${GITHUB_URL:?GITHUB_URL is required (e.g. https://github.com/owner/repo)}"
: "\${GITHUB_TOKEN:?GITHUB_TOKEN is required (registration token)}"

RUNNER_NAME="\${RUNNER_NAME:-runner-\$(hostname)}"
RUNNER_LABELS="\${RUNNER_LABELS:-self-hosted,linux}"
RUNNER_WORK_DIRECTORY="\${RUNNER_WORK_DIRECTORY:-/_work}"

cd /home/runner/actions-runner

RUNNER_PID=""
CLEANED_UP=0
cleanup() {
  if [ "\${CLEANED_UP}" -eq 1 ]; then return; fi
  CLEANED_UP=1
  if [ -n "\${RUNNER_PID}" ] && kill -0 "\${RUNNER_PID}" 2>/dev/null; then
    kill -TERM "\${RUNNER_PID}" 2>/dev/null || true
    wait "\${RUNNER_PID}" 2>/dev/null || true
  fi
  echo "Deregistering GitHub Actions runner..."
  ./config.sh remove --token "\${GITHUB_TOKEN}" || true
}
trap cleanup INT TERM EXIT

./config.sh \\
  --unattended \\
  --replace \\
  --url "\${GITHUB_URL}" \\
  --token "\${GITHUB_TOKEN}" \\
  --name "\${RUNNER_NAME}" \\
  --labels "\${RUNNER_LABELS}" \\
  --work "\${RUNNER_WORK_DIRECTORY}"${ephemeralFlag}

./run.sh &
RUNNER_PID=\$!
wait "\${RUNNER_PID}"
EOF`;
  }

  if (cfg.runner === 'gitlab-runner') {
    return `# Install GitLab Runner binary (multi-arch: amd64 / arm64)
RUN curl -fsSL "https://s3.dualstack.us-east-1.amazonaws.com/gitlab-runner-downloads/latest/binaries/gitlab-runner-linux-\${TARGETARCH}" -o /usr/local/bin/gitlab-runner \\
    && chmod +x /usr/local/bin/gitlab-runner

# Self-contained GitLab Runner entrypoint
COPY --chmod=755 <<'EOF' /usr/local/bin/entrypoint.sh
#!/usr/bin/env bash
set -euo pipefail

: "\${GITLAB_URL:?GITLAB_URL is required (e.g. https://gitlab.com)}"
: "\${GITLAB_TOKEN:?GITLAB_TOKEN is required}"

RUNNER_NAME="\${RUNNER_NAME:-gitlab-runner-\$(hostname)}"
RUNNER_TAGS="\${RUNNER_TAGS:-self-hosted,linux}"
RUNNER_EXECUTOR="\${RUNNER_EXECUTOR:-shell}"
CONFIG_FILE="\${CONFIG_FILE:-/etc/gitlab-runner/config.toml}"

mkdir -p "\$(dirname "\${CONFIG_FILE}")"

RUNNER_PID=""
CLEANED_UP=0
cleanup() {
  if [ "\${CLEANED_UP}" -eq 1 ]; then return; fi
  CLEANED_UP=1
  if [ -n "\${RUNNER_PID}" ] && kill -0 "\${RUNNER_PID}" 2>/dev/null; then
    kill -TERM "\${RUNNER_PID}" 2>/dev/null || true
    wait "\${RUNNER_PID}" 2>/dev/null || true
  fi
  echo "Unregistering GitLab runner..."
  gitlab-runner unregister --all-runners --config "\${CONFIG_FILE}" || true
}
trap cleanup INT TERM EXIT

if [ ! -f "\${CONFIG_FILE}" ]; then
  REGISTER_ARGS=(
    --non-interactive
    --config "\${CONFIG_FILE}"
    --url "\${GITLAB_URL}"
    --token "\${GITLAB_TOKEN}"
    --executor "\${RUNNER_EXECUTOR}"
    --name "\${RUNNER_NAME}"
  )
  # Legacy registration tokens accept --tag-list; GitLab 17+ auth tokens (glrt-*) manage tags server-side
  if [[ "\${GITLAB_TOKEN}" != glrt-* ]]; then
    REGISTER_ARGS+=(--tag-list "\${RUNNER_TAGS}")
  fi
  gitlab-runner register "\${REGISTER_ARGS[@]}"
fi

gitlab-runner ${cfg.ephemeral ? 'run-single --max-builds 1' : 'run'} --config "\${CONFIG_FILE}" --working-directory /builds &
RUNNER_PID=\$!
wait "\${RUNNER_PID}"
EOF`;
  }

  // azure-devops-agent
  return `# Install Azure DevOps Pipelines Agent (multi-arch: x64 / arm64)
WORKDIR /azp
RUN AGENT_ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "arm64" || echo "x64") \\
    && AGENT_VERSION="\${AZP_AGENT_VERSION:-\$(curl -fsSL https://api.github.com/repos/microsoft/azure-pipelines-agent/releases/latest | jq -r '.tag_name | ltrimstr(\"v\")')}" \\
    && curl -fsSL "https://vstsagentpackage.azureedge.net/agent/\${AGENT_VERSION}/vsts-agent-linux-\${AGENT_ARCH}-\${AGENT_VERSION}.tar.gz" -o /tmp/agent.tar.gz \\
    && tar -xzf /tmp/agent.tar.gz -C /azp \\
    && rm -f /tmp/agent.tar.gz \\
    && /azp/bin/installdependencies.sh \\
    && rm -rf /var/lib/apt/lists/*

# Self-contained Azure DevOps Agent entrypoint
COPY --chmod=755 <<'EOF' /usr/local/bin/entrypoint.sh
#!/usr/bin/env bash
set -euo pipefail

: "\${AZP_URL:?AZP_URL is required (e.g. https://dev.azure.com/your-org)}"
: "\${AZP_TOKEN:?AZP_TOKEN is required (PAT with Agent Pools manage scope)}"

AZP_POOL="\${AZP_POOL:-Default}"
AZP_AGENT_NAME="\${AZP_AGENT_NAME:-azp-agent-\$(hostname)}"
AZP_WORK="\${AZP_WORK:-/_work}"

cd /azp

AGENT_PID=""
CLEANED_UP=0
cleanup() {
  if [ "\${CLEANED_UP}" -eq 1 ]; then return; fi
  CLEANED_UP=1
  if [ -n "\${AGENT_PID}" ] && kill -0 "\${AGENT_PID}" 2>/dev/null; then
    kill -TERM "\${AGENT_PID}" 2>/dev/null || true
    wait "\${AGENT_PID}" 2>/dev/null || true
  fi
  echo "Removing Azure DevOps agent..."
  ./config.sh remove --unattended --auth pat --token "\${AZP_TOKEN}" || true
}
trap cleanup INT TERM EXIT

./config.sh \\
  --unattended \\
  --replace \\
  --acceptTeeEula \\
  --url "\${AZP_URL}" \\
  --auth pat \\
  --token "\${AZP_TOKEN}" \\
  --pool "\${AZP_POOL}" \\
  --agent "\${AZP_AGENT_NAME}" \\
  --work "\${AZP_WORK}"

./run.sh${onceFlag} &
AGENT_PID=\$!
wait "\${AGENT_PID}"
EOF`;
}

/**
 * Generate a complete, self-contained, BuildKit-ready Dockerfile.
 */
export function generateDockerfile(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const componentNames = cfg.components.length
    ? cfg.components.join(', ')
    : 'minimal (none)';

  const pinArgLines = [];
  if (cfg.pinVersions) {
    if (cfg.runner === 'github-runner') {
      pinArgLines.push('ARG GITHUB_RUNNER_VERSION=2.323.0');
    } else if (cfg.runner === 'azure-devops-agent') {
      pinArgLines.push('ARG AZP_AGENT_VERSION=4.253.0');
    }
    for (const id of cfg.components) {
      const pin = COMPONENTS[id].versionPin;
      if (pin) {
        pinArgLines.push(`ARG ${pin.arg}=${pin.default}`);
      }
    }
  }

  const lines = [
    '# syntax=docker/dockerfile:1',
    '# =============================================================================',
    `# Self-Hosted DevOps Custom Runner Image`,
    `# Runner:      ${runnerMeta.name} (${cfg.runner})`,
    `# Base OS:     ${cfg.baseImage}`,
    `# Platforms:   ${cfg.platforms.join(', ')}`,
    `# Components:  ${componentNames}`,
    `# Hardening:   non-root=${cfg.nonRoot}, ephemeral=${cfg.ephemeral}, pinned=${cfg.pinVersions}`,
    `# Generated:   https://${REPO_OWNER}.github.io/${REPO_NAME}/`,
    '# =============================================================================',
    '',
    `FROM ${cfg.baseImage}`,
    '',
    'ARG TARGETARCH=amd64',
    ...pinArgLines,
    'ENV DEBIAN_FRONTEND=noninteractive',
    '',
    `LABEL org.opencontainers.image.source="https://github.com/${REPO_OWNER}/${REPO_NAME}" \\`,
    `      org.opencontainers.image.title="${runnerMeta.name} (Custom)" \\`,
    `      org.opencontainers.image.description="Custom self-hosted ${runnerMeta.shortName} image (${componentNames})"`,
    '',
    '# Base system packages',
    'RUN apt-get update \\',
    '    && apt-get install -y --no-install-recommends \\',
    '        bash \\',
    '        ca-certificates \\',
    '        curl \\',
    '        git \\',
    '        gnupg \\',
    '        jq \\',
    '        lsb-release \\',
    '        openssh-client \\',
    '        tar \\',
    '        unzip \\',
    '        wget \\',
    '    && rm -rf /var/lib/apt/lists/*'
  ];

  for (const id of cfg.components) {
    lines.push('', COMPONENTS[id].dockerfile);
  }

  if (cfg.extraAptPackages.length > 0) {
    lines.push(
      '',
      '# Additional custom apt packages',
      'RUN apt-get update \\',
      `    && apt-get install -y --no-install-recommends ${cfg.extraAptPackages.join(' ')} \\`,
      '    && rm -rf /var/lib/apt/lists/*'
    );
  }

  if (cfg.nonRoot) {
    lines.push(
      '',
      '# Create dedicated least-privilege non-root runner user',
      'RUN useradd -m -s /bin/bash runner'
    );
  }

  lines.push('', renderRunnerInstallBlock(cfg));

  if (cfg.nonRoot) {
    const ownedDirs = cfg.runner === 'azure-devops-agent'
      ? '/azp /_work'
      : cfg.runner === 'gitlab-runner'
        ? '/builds /etc/gitlab-runner /home/runner'
        : '/home/runner /_work';

    lines.push(
      '',
      '# Ensure runner user owns working directories',
      `RUN mkdir -p ${ownedDirs} \\`,
      `    && chown -R runner:runner ${ownedDirs}`,
      '',
      'USER runner'
    );
  } else {
    lines.push(
      '',
      `RUN mkdir -p ${runnerMeta.workDir}`
    );
    if (cfg.runner === 'github-runner') {
      lines.push('ENV RUNNER_ALLOW_RUNASROOT=1');
    } else if (cfg.runner === 'azure-devops-agent') {
      lines.push('ENV AGENT_ALLOW_RUNASROOT=1');
    }
  }

  lines.push('', 'ENTRYPOINT ["/usr/local/bin/entrypoint.sh"]', '');
  return lines.join('\n');
}

/**
 * Generate local Docker build / buildx and docker run commands + Terraform snippet.
 */
export function generateCommands(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const localRef = `${runnerMeta.defaultImageName}:${cfg.imageTag}`;
  const registryRef = `ghcr.io/<your-org>/${runnerMeta.defaultImageName}:${cfg.imageTag}`;
  const multiArch = cfg.platforms.length > 1;

  const buildCmd = multiArch
    ? `docker buildx build \\\n  --platform ${cfg.platforms.join(',')} \\\n  -t ${registryRef} \\\n  --push .`
    : `docker build \\\n  --platform ${cfg.platforms[0]} \\\n  -t ${localRef} .`;

  const envLines = runnerMeta.envVars
    .map((e) => `  -e ${e.key}="${e.example}" \\`)
    .join('\n');

  const dockerSock = cfg.components.includes('docker-cli')
    ? '  -v /var/run/docker.sock:/var/run/docker.sock \\\n'
    : '';

  const runCmd = [
    'docker run -d --restart unless-stopped \\',
    `  --name ${cfg.runner}-1 \\`,
    envLines,
    `${dockerSock}  ${multiArch ? registryRef : localRef}`
  ].join('\n');

  const tfSnippet = `# Drop into ${runnerMeta.terraformModule}/terraform.tfvars\n${runnerMeta.terraformVar} = "${multiArch ? registryRef : localRef}"`;

  return {
    localRef,
    registryRef,
    buildCmd,
    runCmd,
    tfSnippet
  };
}

/**
 * Estimate monthly infrastructure cost based on cloud, tier, Spot, ARM64, and add-ons.
 */
export function estimateMonthlyCost(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const { cloud, tier, useSpot, distributedCache, centralizedLogging, runnerMonitoring } = cfg.infra;
  const tierMeta = SIZING_TIERS[tier];
  const cloudMeta = CLOUD_PROVIDERS[cloud];
  const armOnly = cfg.platforms.length === 1 && cfg.platforms[0] === 'linux/arm64';
  const arch = armOnly ? 'arm64' : 'amd64';
  const instanceType = cloudMeta.instanceMap[tier][arch];

  let [low, high] = tierMeta.baseMonthlyUsd[cloud];
  if (useSpot) {
    low = Math.round(low * 0.4);
    high = Math.round(high * 0.45);
  }
  if (armOnly) {
    low = Math.round(low * 0.78);
    high = Math.round(high * 0.8);
  }

  // Add-on estimates
  if (distributedCache) {
    low += 3;
    high += 10;
  }
  if (centralizedLogging) {
    low += cloud === 'azure' ? 10 : 5;
    high += cloud === 'azure' ? 35 : 20;
  }
  if (runnerMonitoring) {
    low += 3;
    high += 10;
  }

  return {
    low: Math.max(3, low),
    high: Math.max(10, high),
    instanceType,
    archLabel: armOnly ? 'ARM64 (Graviton/Ampere)' : 'AMD64 (x86-64)',
    spotLabel: useSpot ? 'Spot (~60% savings)' : 'On-Demand'
  };
}

/**
 * Generate ready-to-use terraform.tfvars and deployment commands matching
 * the exact variable names in aws/* and azure/* roots of this repository.
 */
export function generateTerraformStack(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const {
    cloud,
    region,
    tier,
    projectName,
    useSpot,
    privateNetwork,
    distributedCache,
    centralizedLogging,
    runnerMonitoring
  } = cfg.infra;
  const tierMeta = SIZING_TIERS[tier];
  const cost = estimateMonthlyCost(cfg);
  const commands = generateCommands(cfg);
  const imageRef = cfg.platforms.length > 1 ? commands.registryRef : commands.localRef;
  const directory = `${cloud}/${cfg.runner}`;

  const lines = [
    '# =============================================================================',
    `# Self-Hosted DevOps Terraform Variables (${cloud.toUpperCase()} — ${RUNNERS[cfg.runner].name})`,
    `# Sizing Tier: ${tierMeta.name} | Est. Cost: ~$${cost.low}-${cost.high}/mo (${cost.spotLabel})`,
    `# Target Dir:  ${directory}/terraform.tfvars`,
    '# =============================================================================',
    '',
    `project_name = "${projectName}"`
  ];

  // Runner-specific required credentials (placeholders — never commit real tokens!)
  if (cfg.runner === 'github-runner') {
    lines.push(
      'github_url    = "https://github.com/<your-org-or-repo>"',
      'github_token  = "<REPLACE_WITH_GITHUB_TOKEN>" # Prefer TF_VAR_github_token or Secrets Manager',
      `runner_labels = "self-hosted,linux,${cloud},${tier}"`
    );
  } else if (cfg.runner === 'gitlab-runner') {
    lines.push(
      'gitlab_url   = "https://gitlab.com"',
      'gitlab_token = "<REPLACE_WITH_GLRT_TOKEN>" # Prefer TF_VAR_gitlab_token or Secrets Manager',
      `runner_tags  = "self-hosted,linux,${cloud},${tier}"`
    );
  } else {
    lines.push(
      'azp_url   = "https://dev.azure.com/<your-org>"',
      'azp_token = "<REPLACE_WITH_AZDO_PAT>" # Prefer TF_VAR_azp_token or Key Vault',
      'azp_pool  = "Default"'
    );
  }

  lines.push('');

  if (cloud === 'aws') {
    lines.push(
      '# AWS Compute & Autoscaling',
      `aws_region         = "${region}"`
    );
    if (cfg.runner === 'azure-devops-agent') {
      lines.push(
        `instance_types     = ["${cost.instanceType}"]`,
        `use_spot_instances = ${useSpot}`,
        'spot_max_price     = ""',
        `min_instances      = ${tierMeta.min}`,
        `max_instances      = ${tierMeta.max}`,
        `default_instances  = ${tierMeta.desired}`,
        'agent_count_per_instance = 0'
      );
    } else {
      lines.push(
        `instance_type      = "${cost.instanceType}"`,
        `use_spot_instances = ${useSpot}`,
        'spot_max_price     = ""',
        `min_size           = ${tierMeta.min}`,
        `max_size           = ${tierMeta.max}`,
        `desired_capacity   = ${tierMeta.desired}`,
        'runner_count_per_instance = 0',
        `root_volume_size   = ${tierMeta.diskGb}`,
        'root_volume_type   = "gp3"'
      );
    }
  } else {
    lines.push(
      '# Azure VMSS Compute & Autoscaling',
      `location           = "${region}"`,
      `vm_sku             = "${cost.instanceType}"`,
      `use_spot_instances = ${useSpot}`,
      'spot_max_price     = -1',
      `min_instances      = ${tierMeta.min}`,
      `max_instances      = ${tierMeta.max}`,
      `default_instances  = ${tierMeta.desired}`,
      `${cfg.runner === 'azure-devops-agent' ? 'agent_count_per_instance' : 'runner_count_per_instance'} = 0`,
      `os_disk_size_gb    = ${tierMeta.diskGb}`,
      'os_disk_type       = "StandardSSD_LRS"'
    );
  }

  lines.push(
    '',
    '# Custom Runner Image',
    `docker_image = "${imageRef}"`,
    '',
    '# Security Hardening'
  );

  if (cloud === 'aws') {
    lines.push(
      'enable_ssh_access           = false',
      `enable_imdsv2               = ${privateNetwork}`,
      `associate_public_ip_address = ${!privateNetwork}`,
      `enable_vpc_flow_logs        = ${privateNetwork}`
    );
  } else {
    lines.push(
      'enable_ssh_access                   = false',
      'nsg_outbound_protocol               = "Tcp"',
      'nsg_outbound_destination_port_range = "443"'
    );
  }

  lines.push(
    '',
    '# Production Add-ons',
    `enable_distributed_cache   = ${distributedCache}`,
    `enable_centralized_logging = ${centralizedLogging}`,
    `enable_runner_monitoring   = ${runnerMonitoring}`
  );

  if (distributedCache) {
    if (cloud === 'aws') {
      lines.push(`cache_s3_bucket_name       = "${projectName}-cache"`);
    } else {
      lines.push(
        `cache_storage_account_name   = "${projectName.replace(/[^a-z0-9]/g, '').slice(0, 18) || 'runner'}cache"`,
        'cache_storage_account_key    = "<REPLACE_OR_USE_KEY_VAULT>"'
      );
    }
  }

  if (centralizedLogging) {
    lines.push('log_retention_days         = 30');
    if (cloud === 'azure') {
      lines.push(
        'log_analytics_workspace_id  = "<REPLACE_WITH_WORKSPACE_RESOURCE_ID>"',
        'log_analytics_workspace_key = "<REPLACE_WITH_WORKSPACE_KEY>"'
      );
    }
  }

  if (runnerMonitoring && cloud === 'aws') {
    lines.push('metrics_allowed_cidr_blocks = ["10.0.0.0/16"]');
  }

  lines.push('');

  const deployCmd = [
    `# 1. Save terraform.tfvars into ${directory}/`,
    `cd ${directory}`,
    '',
    '# 2. Validate & preview infrastructure plan',
    'terraform init',
    'terraform plan -out=tfplan',
    '',
    '# 3. Apply when ready',
    'terraform apply tfplan'
  ].join('\n');

  return {
    directory,
    tfvars: lines.join('\n'),
    deployCmd,
    cost
  };
}

/**
 * Generate a ready-to-commit CI/CD supply-chain pipeline (Buildx multi-arch,
 * Trivy CVE scan, Syft SPDX SBOM, Cosign keyless signing, weekly patch rebuilds)
 * tailored to the selected runner platform.
 */
export function generateCiPipeline(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const platformsCsv = cfg.platforms.join(',');
  const imageName = runnerMeta.defaultImageName;
  const tag = cfg.imageTag;

  if (cfg.runner === 'github-runner') {
    const filename = '.github/workflows/build-runner-image.yml';
    const content = `name: Build, Scan & Sign Custom Runner Image

on:
  push:
    branches: [main]
    paths: ['Dockerfile', '.github/workflows/build-runner-image.yml']
  schedule:
    # Weekly rebuild to pick up upstream OS & CVE patches
    - cron: '0 4 * * 1'
  workflow_dispatch:

permissions:
  contents: read
  packages: write
  id-token: write
  security-events: write

env:
  REGISTRY: ghcr.io
  IMAGE_NAME: \${{ github.repository_owner }}/${imageName}

jobs:
  build-scan-sign:
    runs-on: ubuntu-latest
    steps:
      - name: Checkout repository
        uses: actions/checkout@v4

      - name: Set up QEMU
        uses: docker/setup-qemu-action@v3

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v3

      - name: Log in to GHCR
        uses: docker/login-action@v3
        with:
          registry: \${{ env.REGISTRY }}
          username: \${{ github.actor }}
          password: \${{ secrets.GITHUB_TOKEN }}

      - name: Build and push multi-arch runner image
        id: build
        uses: docker/build-push-action@v6
        with:
          context: .
          platforms: ${platformsCsv}
          push: true
          tags: |
            \${{ env.REGISTRY }}/\${{ env.IMAGE_NAME }}:${tag}
            \${{ env.REGISTRY }}/\${{ env.IMAGE_NAME }}:\${{ github.sha }}
          cache-from: type=gha
          cache-to: type=gha,mode=max

      - name: Scan image for HIGH/CRITICAL CVEs (Trivy)
        uses: aquasecurity/trivy-action@master
        with:
          image-ref: \${{ env.REGISTRY }}/\${{ env.IMAGE_NAME }}@\${{ steps.build.outputs.digest }}
          format: sarif
          output: trivy-results.sarif
          severity: CRITICAL,HIGH
          exit-code: '1'

      - name: Upload Trivy SARIF report
        if: always()
        uses: github/codeql-action/upload-sarif@v3
        with:
          sarif_file: trivy-results.sarif

      - name: Generate SPDX SBOM (Syft)
        uses: anchore/sbom-action@v0
        with:
          image: \${{ env.REGISTRY }}/\${{ env.IMAGE_NAME }}@\${{ steps.build.outputs.digest }}
          format: spdx-json
          output-file: runner-sbom.spdx.json

      - name: Install Cosign
        uses: sigstore/cosign-installer@v3

      - name: Sign image digest with keyless OIDC (Cosign)
        run: |
          cosign sign --yes "\${REGISTRY}/\${IMAGE_NAME}@\${{ steps.build.outputs.digest }}"
`;
    return { filename, platformLabel: 'GitHub Actions', content };
  }

  if (cfg.runner === 'gitlab-runner') {
    const filename = '.gitlab-ci.yml';
    const content = `# Build, Scan & Sign Custom Runner Image (GitLab CI)
# Configure a weekly Pipeline Schedule (e.g. Mondays 04:00 UTC) for automated OS/CVE patching.

stages:
  - build
  - security
  - sign

variables:
  IMAGE_REF: "$CI_REGISTRY_IMAGE/${imageName}:${tag}"
  PLATFORMS: "${platformsCsv}"

build-runner-image:
  stage: build
  image: docker:27-cli
  services:
    - docker:27-dind
  before_script:
    - docker login -u "$CI_REGISTRY_USER" -p "$CI_REGISTRY_PASSWORD" "$CI_REGISTRY"
    - docker buildx create --use --name runner-builder || docker buildx use runner-builder
  script:
    - |
      docker buildx build \\
        --platform "$PLATFORMS" \\
        --tag "$IMAGE_REF" \\
        --tag "$CI_REGISTRY_IMAGE/${imageName}:$CI_COMMIT_SHORT_SHA" \\
        --metadata-file metadata.json \\
        --push .
  artifacts:
    paths:
      - metadata.json

trivy-cve-scan:
  stage: security
  image:
    name: aquasec/trivy:latest
    entrypoint: [""]
  needs: ["build-runner-image"]
  script:
    - trivy image --exit-code 1 --severity CRITICAL,HIGH "$IMAGE_REF"

syft-sbom:
  stage: security
  image:
    name: anchore/syft:latest
    entrypoint: [""]
  needs: ["build-runner-image"]
  script:
    - syft "$IMAGE_REF" -o spdx-json=runner-sbom.spdx.json
  artifacts:
    paths:
      - runner-sbom.spdx.json

cosign-sign:
  stage: sign
  image: gcr.io/projectsigstore/cosign:v2.4.3
  needs: ["build-runner-image", "trivy-cve-scan"]
  id_tokens:
    SIGSTORE_ID_TOKEN:
      aud: sigstore
  script:
    - cosign sign --yes "$IMAGE_REF"
`;
    return { filename, platformLabel: 'GitLab CI', content };
  }

  // azure-devops-agent
  const filename = 'azure-pipelines.yml';
  const content = `# Build, Scan & Sign Custom Runner Image (Azure Pipelines)
trigger:
  branches:
    include: [main]
  paths:
    include: [Dockerfile, azure-pipelines.yml]

schedules:
  - cron: '0 4 * * 1'
    displayName: Weekly OS & CVE patch rebuild
    branches:
      include: [main]
    always: true

pool:
  vmImage: ubuntu-latest

variables:
  ACR_SERVICE_CONNECTION: '<YOUR_ACR_SERVICE_CONNECTION>'
  IMAGE_REPO: '<your-acr>.azurecr.io/${imageName}'
  IMAGE_TAG: '${tag}'
  PLATFORMS: '${platformsCsv}'

stages:
  - stage: BuildScanSign
    displayName: Build, Scan & Sign Runner Image
    jobs:
      - job: BuildAndVerify
        steps:
          - task: Docker@2
            displayName: Login to Container Registry
            inputs:
              command: login
              containerRegistry: $(ACR_SERVICE_CONNECTION)

          - script: |
              docker run --privileged --rm tonistiigi/binfmt --install all
              docker buildx create --use --name runner-builder || docker buildx use runner-builder
              docker buildx build \\
                --platform "$(PLATFORMS)" \\
                -t "$(IMAGE_REPO):$(IMAGE_TAG)" \\
                -t "$(IMAGE_REPO):$(Build.SourceVersion)" \\
                --push .
            displayName: Build & push multi-arch image

          - script: |
              curl -sfL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh | sh -s -- -b /usr/local/bin
              trivy image --exit-code 1 --severity CRITICAL,HIGH "$(IMAGE_REPO):$(IMAGE_TAG)"
            displayName: Scan image with Trivy

          - script: |
              curl -sSfL https://raw.githubusercontent.com/anchore/syft/main/install.sh | sh -s -- -b /usr/local/bin
              syft "$(IMAGE_REPO):$(IMAGE_TAG)" -o spdx-json=$(Build.ArtifactStagingDirectory)/runner-sbom.spdx.json
            displayName: Generate SPDX SBOM (Syft)

          - task: PublishBuildArtifacts@1
            inputs:
              PathtoPublish: $(Build.ArtifactStagingDirectory)/runner-sbom.spdx.json
              ArtifactName: sbom

          - script: |
              curl -fsSL https://github.com/sigstore/cosign/releases/latest/download/cosign-linux-amd64 -o /usr/local/bin/cosign
              chmod +x /usr/local/bin/cosign
              cosign sign --yes "$(IMAGE_REPO):$(IMAGE_TAG)"
            displayName: Sign image with Cosign
`;
  return { filename, platformLabel: 'Azure Pipelines', content };
}

/**
 * Generate all files for a complete downloadable DevSecOps stack bundle (.zip).
 */
export function generateStackBundleFiles(inputConfig, verificationReport = null) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const dockerfile = generateDockerfile(cfg);
  const commands = generateCommands(cfg);
  const tfStack = generateTerraformStack(cfg);
  const ci = generateCiPipeline(cfg);

  let verifySection = '';
  if (verificationReport && Array.isArray(verificationReport.findings)) {
    const rows = verificationReport.findings.length
      ? verificationReport.findings
          .map((f) => `- **[${f.severity.toUpperCase()} / ${f.id}] ${f.title}** — *Error mode:* ${f.errorMode} *Fix:* ${f.remediation}`)
          .join('\n')
      : '- All security, network, and operational checks passed with no error modes detected.';
    verifySection = `\n## Verification & Error-Mode Audit\n\n${rows}\n`;
  }

  const readme = `# Self-Hosted DevSecOps Runner Stack

Generated by the [Self-Hosted DevOps Stack Builder](https://${REPO_OWNER}.github.io/${REPO_NAME}/).

## Stack Summary

- **Runner Platform:** ${runnerMeta.name} (\`${cfg.runner}\`)
- **Base OS:** \`${cfg.baseImage}\`
- **Target Platforms:** \`${cfg.platforms.join(', ')}\`
- **Components (${cfg.components.length}):** ${cfg.components.length ? cfg.components.join(', ') : 'minimal'}
- **Hardening:** non-root=\`${cfg.nonRoot}\`, ephemeral=\`${cfg.ephemeral}\`, pinned-versions=\`${cfg.pinVersions}\`
- **Cloud Target:** \`${tfStack.directory}\` (\`${tfStack.cost.instanceType}\`, ${tfStack.cost.spotLabel}, est. ~$${tfStack.cost.low}-$${tfStack.cost.high}/mo)
${verifySection}
## Included Files

1. \`Dockerfile\` — Self-contained BuildKit runner image
2. \`${tfStack.directory}/terraform.tfvars\` — Ready-to-use Terraform variables
3. \`${ci.filename}\` — Automated ${ci.platformLabel} build, Trivy CVE scan, Syft SBOM & Cosign signing pipeline

## Quick Start

### 1. Build the runner image locally (or commit \`${ci.filename}\`)

\`\`\`bash
${commands.buildCmd}
\`\`\`

### 2. Deploy infrastructure with Terraform

Clone [\`${REPO_OWNER}/${REPO_NAME}\`](https://github.com/${REPO_OWNER}/${REPO_NAME}), copy \`${tfStack.directory}/terraform.tfvars\` into the matching directory, replace placeholder tokens (or pass them via \`TF_VAR_*\`), and run:

\`\`\`bash
${tfStack.deployCmd}
\`\`\`
`;

  return [
    { name: 'Dockerfile', content: dockerfile },
    { name: `${tfStack.directory}/terraform.tfvars`, content: tfStack.tfvars },
    { name: ci.filename, content: ci.content },
    { name: 'README.md', content: readme }
  ];
}
