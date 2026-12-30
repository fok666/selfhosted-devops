import {
  BASE_IMAGES,
  COMPONENTS,
  PLATFORMS,
  REPO_NAME,
  REPO_OWNER,
  RUNNERS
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
    rejectedAptPackages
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
