import {
  BASE_IMAGES,
  CLOUD_PROVIDERS,
  COMPONENTS,
  DEPLOYMENT_TARGETS,
  IMAGE_SOURCES,
  K8S_CONTAINER_MODES,
  PLATFORMS,
  PRESETS,
  REPO_NAME,
  REPO_OWNER,
  RUNNERS,
  SIZING_TIERS
} from './catalog.js';

import { generateArchitectureSvg } from './diagram.js';

const APT_PKG_RE = /^[a-z0-9][a-z0-9+.-]{0,63}$/;
const TAG_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/;
const K8S_NS_RE = /^[a-z0-9]([-a-z0-9]{0,61}[a-z0-9])?$/;
const VERSION_PIN_RE = /^[A-Za-z0-9][A-Za-z0-9._+-]{0,63}$/;

export const RUNNER_VERSION_PINS = {
  'github-runner': { arg: 'GITHUB_RUNNER_VERSION', default: '2.339.1', label: 'GitHub Actions Runner' },
  'azure-devops-agent': { arg: 'AZP_AGENT_VERSION', default: '5.282.0', label: 'Azure Pipelines Agent' }
};

/**
 * Sanitize a single user-supplied version pin override (prevents shell/Dockerfile injection).
 */
export function sanitizeVersionPin(raw) {
  const trimmed = String(raw ?? '').trim();
  if (!trimmed) return { valid: true, value: '' };
  if (VERSION_PIN_RE.test(trimmed)) {
    return { valid: true, value: trimmed };
  }
  return { valid: false, value: '' };
}

/**
 * Sanitize a map of ARG_NAME -> version overrides.
 */
export function sanitizeVersionOverrides(rawOverrides) {
  const valid = {};
  const rejected = [];
  if (!rawOverrides || typeof rawOverrides !== 'object' || Array.isArray(rawOverrides)) {
    return { valid, rejected };
  }
  for (const [arg, rawVal] of Object.entries(rawOverrides)) {
    if (!/^[A-Z][A-Z0-9_]{1,63}$/.test(arg)) continue;
    const trimmed = String(rawVal ?? '').trim();
    if (!trimmed) continue;
    if (VERSION_PIN_RE.test(trimmed)) {
      valid[arg] = trimmed;
    } else {
      rejected.push({ arg, value: trimmed });
    }
  }
  return { valid, rejected };
}

/**
 * Resolve the list of pinnable tools and non-pinnable (APT/package-manager) tools
 * that apply to the generated Dockerfile for the given configuration.
 */
export function getActiveVersionPins(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const imgInfo = resolveImageReference(cfg);

  if (!imgInfo.needsBuild) {
    return {
      applicable: false,
      reason: cfg.imageSource === 'fok666'
        ? `Prebuilt ${imgInfo.baseRef} is used directly (no Dockerfile layers built). Select extra components in Step 4 or switch to Custom Build to pin versions.`
        : `Official prebuilt ${imgInfo.baseRef} is used directly (no Dockerfile layers built). Select components in Step 4 to layer pinned tools.`,
      pins: [],
      unpinnedComponents: []
    };
  }

  const pins = [];
  const unpinnedComponents = [];
  const isCustomRunnerInstall =
    cfg.imageSource === 'custom' ||
    (cfg.imageSource === 'vendor' && !RUNNERS[cfg.runner].vendorImage.isPrebuilt);

  if (isCustomRunnerInstall && RUNNER_VERSION_PINS[cfg.runner]) {
    const rPin = RUNNER_VERSION_PINS[cfg.runner];
    const override = cfg.versionOverrides[rPin.arg];
    const value = override || rPin.default;
    pins.push({
      id: cfg.runner,
      label: rPin.label,
      arg: rPin.arg,
      defaultVersion: rPin.default,
      value,
      isCustom: Boolean(override && override !== rPin.default),
      source: 'runner'
    });
  }

  const installedComponentIds = cfg.imageSource === 'fok666'
    ? getExtraComponentsForProfile(cfg.components, cfg.fok666Profile)
    : cfg.components;

  for (const id of installedComponentIds) {
    const comp = COMPONENTS[id];
    if (!comp) continue;
    if (comp.versionPin) {
      const override = cfg.versionOverrides[comp.versionPin.arg];
      const value = override || comp.versionPin.default;
      pins.push({
        id: comp.id,
        label: comp.name,
        arg: comp.versionPin.arg,
        defaultVersion: comp.versionPin.default,
        value,
        isCustom: Boolean(override && override !== comp.versionPin.default),
        source: 'component'
      });
    } else {
      unpinnedComponents.push({ id: comp.id, name: comp.name });
    }
  }

  return {
    applicable: true,
    reason: '',
    pins,
    unpinnedComponents
  };
}

/**
 * Resolve the effective container image reference based on imageSource.
 */
export function resolveImageReference(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const sibling = runnerMeta.siblingRepo;

  if (cfg.imageSource === 'fok666') {
    const profile = sibling.profiles.includes(cfg.fok666Profile) ? cfg.fok666Profile : 'iac';
    const baseRef = cfg.fok666Registry === 'dockerhub'
      ? `${sibling.dockerHubImage}:${profile}`
      : `${sibling.ghcrImage}:${sibling.tagPrefix}${profile}`;
    const needsCustomLayer = hasExtraToolsBeyondProfile(cfg, profile);
    return {
      ref: needsCustomLayer
        ? (cfg.platforms.length > 1
          ? `ghcr.io/<your-org>/${runnerMeta.defaultImageName}:${cfg.imageTag}`
          : `${runnerMeta.defaultImageName}:${cfg.imageTag}`)
        : baseRef,
      baseRef,
      needsBuild: needsCustomLayer,
      sourceLabel: `fok666/${sibling.name} (${profile})`
    };
  }

  if (cfg.imageSource === 'vendor') {
    const vendor = runnerMeta.vendorImage;
    const needsCustomLayer = !vendor.isPrebuilt || cfg.components.length > 0 || cfg.extraAptPackages.length > 0;
    return {
      ref: needsCustomLayer
        ? (cfg.platforms.length > 1
          ? `ghcr.io/<your-org>/${runnerMeta.defaultImageName}:${cfg.imageTag}`
          : `${runnerMeta.defaultImageName}:${cfg.imageTag}`)
        : vendor.ref,
      baseRef: vendor.ref,
      needsBuild: needsCustomLayer,
      sourceLabel: vendor.label
    };
  }

  const localRef = `${runnerMeta.defaultImageName}:${cfg.imageTag}`;
  const registryRef = `ghcr.io/<your-org>/${runnerMeta.defaultImageName}:${cfg.imageTag}`;
  return {
    ref: cfg.platforms.length > 1 ? registryRef : localRef,
    baseRef: cfg.baseImage,
    needsBuild: true,
    sourceLabel: `Custom (${cfg.baseImage})`
  };
}

/**
 * Determine which selected components are NOT already bundled in a fok666/* profile.
 */
export function getExtraComponentsForProfile(components, profileId) {
  const preset = PRESETS[profileId];
  const included = new Set(preset ? resolveComponents(preset.components) : []);
  return components.filter((id) => !included.has(id));
}

function hasExtraToolsBeyondProfile(cfg, profileId) {
  return (
    getExtraComponentsForProfile(cfg.components, profileId).length > 0 ||
    cfg.extraAptPackages.length > 0
  );
}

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
  const deploymentTarget = DEPLOYMENT_TARGETS[rawInfra.deploymentTarget]
    ? rawInfra.deploymentTarget
    : (CLOUD_PROVIDERS[rawInfra.cloud] ? rawInfra.cloud : 'aws');
  const inferredCloud = deploymentTarget === 'azure' || deploymentTarget === 'azure-aks'
    ? 'azure'
    : (deploymentTarget === 'aws' || deploymentTarget === 'aws-ec2' || deploymentTarget === 'aws-eks'
      ? 'aws'
      : (CLOUD_PROVIDERS[rawInfra.cloud] ? rawInfra.cloud : 'aws'));
  const cloud = inferredCloud;
  const cloudMeta = CLOUD_PROVIDERS[cloud];
  const validRegions = cloudMeta.regions.map((r) => r.id);
  const region = validRegions.includes(rawInfra.region) ? rawInfra.region : cloudMeta.defaultRegion;
  const tier = SIZING_TIERS[rawInfra.tier] ? rawInfra.tier : 'production';
  const rawProj = String(rawInfra.projectName || '').trim().replace(/[^a-zA-Z0-9-]/g, '-').replace(/^-+|-+$/g, '').slice(0, 48);
  const projectName = rawProj || `${tier}-${runner}`;
  const isK8sLike = deploymentTarget === 'kubernetes' || deploymentTarget === 'aws-eks' || deploymentTarget === 'azure-aks';
  const scaleToZero = rawInfra.scaleToZero !== undefined
    ? Boolean(rawInfra.scaleToZero)
    : (isK8sLike || tier === 'minimal');

  const rawK8s = rawInfra.k8s && typeof rawInfra.k8s === 'object' ? rawInfra.k8s : {};
  const rawNs = String(rawK8s.namespace || 'ci-runners').trim().toLowerCase();
  const k8sNamespace = K8S_NS_RE.test(rawNs) ? rawNs : 'ci-runners';
  const k8sContainerMode = K8S_CONTAINER_MODES[rawK8s.containerMode]
    ? rawK8s.containerMode
    : 'kubernetes';
  const k8sMaxReplicas = Math.max(1, Math.min(200, Number(rawK8s.maxReplicas) || SIZING_TIERS[tier].max));
  const k8sMinReplicas = scaleToZero
    ? 0
    : Math.max(0, Math.min(k8sMaxReplicas, Number(rawK8s.minReplicas) || Math.max(1, SIZING_TIERS[tier].min)));

  const imageSource = IMAGE_SOURCES[input.imageSource] ? input.imageSource : 'custom';
  const siblingProfiles = RUNNERS[runner].siblingRepo.profiles;
  const fok666Profile = siblingProfiles.includes(input.fok666Profile) ? input.fok666Profile : 'iac';
  const fok666Registry = input.fok666Registry === 'dockerhub' ? 'dockerhub' : 'ghcr';
  const { valid: versionOverrides, rejected: rejectedVersionOverrides } = sanitizeVersionOverrides(input.versionOverrides);

  return {
    runner,
    imageSource,
    fok666Profile,
    fok666Registry,
    baseImage,
    platforms,
    components,
    imageTag: sanitizeTag(input.imageTag || 'custom'),
    ephemeral: Boolean(input.ephemeral),
    nonRoot: input.nonRoot !== undefined ? Boolean(input.nonRoot) : true,
    pinVersions: Boolean(input.pinVersions),
    versionOverrides,
    rejectedVersionOverrides,
    extraAptPackages,
    rejectedAptPackages,
    infra: {
      deploymentTarget,
      cloud,
      region,
      tier,
      projectName,
      scaleToZero,
      useSpot: rawInfra.useSpot !== undefined ? Boolean(rawInfra.useSpot) : true,
      privateNetwork: rawInfra.privateNetwork !== undefined ? Boolean(rawInfra.privateNetwork) : true,
      distributedCache: Boolean(rawInfra.distributedCache),
      centralizedLogging: rawInfra.centralizedLogging !== undefined ? Boolean(rawInfra.centralizedLogging) : true,
      runnerMonitoring: Boolean(rawInfra.runnerMonitoring),
      k8s: {
        namespace: k8sNamespace,
        containerMode: k8sContainerMode,
        minReplicas: k8sMinReplicas,
        maxReplicas: k8sMaxReplicas
      }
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
    && curl -fsSL "https://download.agent.dev.azure.com/agent/\${AGENT_VERSION}/vsts-agent-linux-\${AGENT_ARCH}-\${AGENT_VERSION}.tar.gz" -o /tmp/agent.tar.gz \\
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
 * Supports:
 * - imageSource='custom': full from-scratch Dockerfile from Base OS
 * - imageSource='fok666': thin extension FROM ghcr.io/fok666/<repo>:latest-<profile>
 *   (or zero-build reference when no extra tools are added)
 * - imageSource='vendor': thin extension FROM official vendor image (or official MS pattern for AzDO)
 */
export function generateDockerfile(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const imgInfo = resolveImageReference(cfg);

  // Prebuilt ecosystem (fok666/*) or prebuilt official vendor image
  if (cfg.imageSource === 'fok666') {
    const extraComponents = getExtraComponentsForProfile(cfg.components, cfg.fok666Profile);
    if (extraComponents.length === 0 && cfg.extraAptPackages.length === 0) {
      return [
        '# syntax=docker/dockerfile:1',
        '# =============================================================================',
        `# Prebuilt Ecosystem Image - No Custom Build Required!`,
        `# Source Repo: ${runnerMeta.siblingRepo.url}`,
        `# Image Ref:   ${imgInfo.baseRef}`,
        `# Profile:     ${cfg.fok666Profile} (multi-arch: linux/amd64, linux/arm64)`,
        `# Generated:   https://${REPO_OWNER}.github.io/${REPO_NAME}/`,
        '# =============================================================================',
        '#',
        '# Pull and deploy this pre-scanned, multi-arch image directly, OR uncomment',
        '# extra layers below (or select additional components in Step 4) to extend it.',
        '',
        `FROM ${imgInfo.baseRef}`,
        ''
      ].join('\n');
    }

    const pinArgLines = cfg.pinVersions
      ? getActiveVersionPins(cfg).pins.map((p) => `ARG ${p.arg}=${p.value}`)
      : [];

    const extLines = [
      '# syntax=docker/dockerfile:1',
      '# =============================================================================',
      `# Thin Extension of Prebuilt Ecosystem Image (${runnerMeta.siblingRepo.name})`,
      `# Base Image:  ${imgInfo.baseRef}`,
      `# Extra Tools: ${extraComponents.length ? extraComponents.join(', ') : 'extra APT packages'}`,
      `# Source Repo: ${runnerMeta.siblingRepo.url}`,
      `# Generated:   https://${REPO_OWNER}.github.io/${REPO_NAME}/`,
      '# =============================================================================',
      '',
      `FROM ${imgInfo.baseRef}`,
      '',
      'ARG TARGETARCH=amd64',
      ...pinArgLines,
      'USER root',
      'ENV DEBIAN_FRONTEND=noninteractive'
    ];

    for (const id of extraComponents) {
      extLines.push('', COMPONENTS[id].dockerfile);
    }

    if (cfg.extraAptPackages.length > 0) {
      extLines.push(
        '',
        '# Additional custom apt packages',
        'RUN apt-get update \\',
        `    && apt-get install -y --no-install-recommends ${cfg.extraAptPackages.join(' ')} \\`,
        '    && rm -rf /var/lib/apt/lists/*'
      );
    }

    if (cfg.nonRoot) {
      extLines.push('', 'USER runner');
    }
    extLines.push('');
    return extLines.join('\n');
  }

  if (cfg.imageSource === 'vendor' && runnerMeta.vendorImage.isPrebuilt) {
    if (cfg.components.length === 0 && cfg.extraAptPackages.length === 0) {
      return [
        '# syntax=docker/dockerfile:1',
        '# =============================================================================',
        `# Official Vendor Image - No Custom Build Required!`,
        `# Vendor:      ${runnerMeta.vendorImage.label}`,
        `# Image Ref:   ${runnerMeta.vendorImage.ref}`,
        `# Docs:        ${runnerMeta.vendorImage.docsUrl}`,
        `# Generated:   https://${REPO_OWNER}.github.io/${REPO_NAME}/`,
        '# =============================================================================',
        '#',
        '# Use this official upstream image directly in Kubernetes (ARC/Helm) or Docker.',
        '# Select components in Step 4 if you want to layer extra CLI tools on top.',
        '',
        `FROM ${runnerMeta.vendorImage.ref}`,
        ''
      ].join('\n');
    }

    const pinArgLines = cfg.pinVersions
      ? getActiveVersionPins(cfg).pins.map((p) => `ARG ${p.arg}=${p.value}`)
      : [];

    const vendorBase = cfg.runner === 'gitlab-runner' ? 'gitlab/gitlab-runner:ubuntu' : runnerMeta.vendorImage.ref;
    const extLines = [
      '# syntax=docker/dockerfile:1',
      '# =============================================================================',
      `# Official Vendor Image + Custom DevOps Toolchain`,
      `# Base Image:  ${vendorBase}`,
      `# Components:  ${cfg.components.join(', ') || 'extra APT packages'}`,
      `# Generated:   https://${REPO_OWNER}.github.io/${REPO_NAME}/`,
      '# =============================================================================',
      '',
      `FROM ${vendorBase}`,
      '',
      'ARG TARGETARCH=amd64',
      ...pinArgLines,
      'USER root',
      'ENV DEBIAN_FRONTEND=noninteractive',
      '',
      'RUN apt-get update \\',
      '    && apt-get install -y --no-install-recommends ca-certificates curl gnupg jq unzip \\',
      '    && rm -rf /var/lib/apt/lists/*'
    ];

    for (const id of cfg.components) {
      extLines.push('', COMPONENTS[id].dockerfile);
    }

    if (cfg.extraAptPackages.length > 0) {
      extLines.push(
        '',
        '# Additional custom apt packages',
        'RUN apt-get update \\',
        `    && apt-get install -y --no-install-recommends ${cfg.extraAptPackages.join(' ')} \\`,
        '    && rm -rf /var/lib/apt/lists/*'
      );
    }

    if (cfg.nonRoot && cfg.runner === 'github-runner') {
      extLines.push('', 'USER runner');
    }
    extLines.push('');
    return extLines.join('\n');
  }

  const componentNames = cfg.components.length
    ? cfg.components.join(', ')
    : 'minimal (none)';

  const pinArgLines = cfg.pinVersions
    ? getActiveVersionPins(cfg).pins.map((p) => `ARG ${p.arg}=${p.value}`)
    : [];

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
  const imgInfo = resolveImageReference(cfg);
  const localRef = `${runnerMeta.defaultImageName}:${cfg.imageTag}`;
  const registryRef = `ghcr.io/<your-org>/${runnerMeta.defaultImageName}:${cfg.imageTag}`;
  const effectiveRef = imgInfo.ref;
  const multiArch = cfg.platforms.length > 1;

  const buildCmd = !imgInfo.needsBuild
    ? `# Prebuilt multi-arch image - no local build required!\ndocker pull ${effectiveRef}`
    : multiArch
      ? `docker buildx build \\\n  --platform ${cfg.platforms.join(',')} \\\n  -t ${registryRef} \\\n  --push .`
      : `docker build \\\n  --platform ${cfg.platforms[0]} \\\n  -t ${localRef} .`;

  const envLines = runnerMeta.envVars
    .map((e) => `  -e ${e.key}="${e.example}" \\`)
    .join('\n');

  const dockerSock = (cfg.components.includes('docker-cli') || (cfg.imageSource === 'fok666' && cfg.fok666Profile !== 'minimal'))
    ? (cfg.nonRoot
      ? '  -v /var/run/docker.sock:/var/run/docker.sock \\\n  --group-add "$(stat -c \'%g\' /var/run/docker.sock)" \\\n'
      : '  -v /var/run/docker.sock:/var/run/docker.sock \\\n')
    : '';

  const runCmd = [
    'docker run -d --restart unless-stopped \\',
    `  --name ${cfg.runner}-1 \\`,
    envLines,
    `${dockerSock}  ${effectiveRef}`
  ].join('\n');

  const tfSnippet = `# Drop into ${runnerMeta.terraformModule}/terraform.tfvars\n${runnerMeta.terraformVar} = "${effectiveRef}"`;

  return {
    localRef,
    registryRef,
    effectiveRef,
    needsBuild: imgInfo.needsBuild,
    buildCmd,
    runCmd,
    tfSnippet
  };
}

/**
 * Estimate monthly infrastructure cost based on deployment target, cloud, tier,
 * Spot, ARM64, private networking, scale-to-zero, and add-ons.
 */
export function estimateMonthlyCost(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const {
    deploymentTarget,
    cloud,
    tier,
    useSpot,
    privateNetwork,
    scaleToZero,
    distributedCache,
    centralizedLogging,
    runnerMonitoring
  } = cfg.infra;
  const tierMeta = SIZING_TIERS[tier];
  const cloudMeta = CLOUD_PROVIDERS[cloud];
  const armOnly = cfg.platforms.length === 1 && cfg.platforms[0] === 'linux/arm64';
  const arch = armOnly ? 'arm64' : 'amd64';
  const instanceType = cloudMeta.instanceMap[tier][arch];

  if (deploymentTarget === 'docker') {
    return {
      low: 0,
      high: 0,
      instanceType: 'Existing host',
      archLabel: armOnly ? 'ARM64 (Graviton/Ampere)' : 'AMD64 (x86-64)',
      spotLabel: 'Self-managed host ($0 cloud infra)'
    };
  }

  let [low, high] = tierMeta.baseMonthlyUsd[cloud];

  // Single EC2 host runs 1 instance instead of an autoscaling multi-node pool
  if (deploymentTarget === 'aws-ec2') {
    const scaleFactor = Math.max(1, tierMeta.desired || 1);
    low = Math.round(low / scaleFactor);
    high = Math.round(high / Math.max(1, Math.min(scaleFactor + 1, tierMeta.max || 1)));
  }

  if (useSpot) {
    low = Math.round(low * 0.4);
    high = Math.round(high * 0.45);
  }
  if (armOnly) {
    low = Math.round(low * 0.78);
    high = Math.round(high * 0.8);
  }

  // Scale-to-zero reduces idle compute spend on Kubernetes / minimal pools
  if (scaleToZero && (deploymentTarget === 'kubernetes' || deploymentTarget === 'aws-eks' || deploymentTarget === 'azure-aks')) {
    low = Math.round(low * 0.25);
    high = Math.round(high * 0.65);
  }

  // Managed Kubernetes control plane
  if (deploymentTarget === 'aws-eks') {
    low += 73;
    high += 73;
  }

  // AWS NAT Gateway for private subnets (~$32/mo baseline)
  if (privateNetwork && (deploymentTarget === 'aws' || deploymentTarget === 'aws-eks')) {
    low += 32;
    high += 45;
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
    deploymentTarget,
    cloud,
    region,
    tier,
    projectName,
    scaleToZero,
    useSpot,
    privateNetwork,
    distributedCache,
    centralizedLogging,
    runnerMonitoring,
    k8s
  } = cfg.infra;
  const tierMeta = SIZING_TIERS[tier];
  const minCount = scaleToZero ? 0 : tierMeta.min;
  const cost = estimateMonthlyCost(cfg);
  const imgInfo = resolveImageReference(cfg);
  const imageRef = imgInfo.ref;
  const armOnly = cfg.platforms.length === 1 && cfg.platforms[0] === 'linux/arm64';
  const arch = armOnly ? 'arm64' : 'amd64';

  // Single EC2 Host target (aws/ec2-single)
  if (deploymentTarget === 'aws-ec2') {
    const directory = 'aws/ec2-single';
    const urlExample = cfg.runner === 'github-runner'
      ? 'https://github.com/<your-org-or-repo>'
      : cfg.runner === 'gitlab-runner'
        ? 'https://gitlab.com'
        : 'https://dev.azure.com/<your-org>';
    const singleLines = [
      '# =============================================================================',
      `# Self-Hosted DevOps Terraform Variables (AWS Single EC2 - ${RUNNERS[cfg.runner].name})`,
      `# Target Dir: ${directory}/terraform.tfvars`,
      '# =============================================================================',
      '',
      `project_name    = "${projectName}"`,
      `aws_region      = "${region}"`,
      `runner_platform = "${cfg.runner}"`,
      `runner_url      = "${urlExample}"`,
      'runner_token    = "<REPLACE_WITH_TOKEN>" # Prefer TF_VAR_runner_token or Secrets Manager',
      `runner_labels   = "self-hosted,linux,aws,ec2-single,${tier}"`,
      ...(cfg.runner === 'azure-devops-agent' ? ['azp_pool        = "Default"'] : []),
      'runner_count    = 1',
      `ephemeral       = ${cfg.ephemeral}`,
      `docker_image    = "${imageRef}"`,
      '',
      '# Compute & Hardening',
      `architecture                = "${arch}"`,
      `instance_type               = "${cost.instanceType}"`,
      `use_spot_instances          = ${useSpot}`,
      `root_volume_size            = ${tierMeta.diskGb}`,
      'root_volume_type            = "gp3"',
      'enable_ssh_access           = false',
      `enable_imdsv2               = ${privateNetwork}`,
      `associate_public_ip_address = ${!privateNetwork}`,
      `enable_centralized_logging  = ${centralizedLogging}`,
      ...(distributedCache ? [`cache_s3_bucket_name        = "${projectName}-cache"`] : []),
      ''
    ];
    return {
      directory,
      tfvars: singleLines.join('\n'),
      deployCmd: `# 1. Save terraform.tfvars into ${directory}/\ncd ${directory}\n\n# 2. Validate & preview plan\nterraform init\nterraform plan -out=tfplan\n\n# 3. Apply when ready\nterraform apply tfplan`,
      cost
    };
  }

  // AWS EKS or Azure AKS target (aws/eks or azure/aks)
  if (deploymentTarget === 'aws-eks' || deploymentTarget === 'azure-aks') {
    const isEks = deploymentTarget === 'aws-eks';
    const directory = isEks ? 'aws/eks' : 'azure/aks';
    const urlExample = cfg.runner === 'github-runner'
      ? 'https://github.com/<your-org-or-repo>'
      : cfg.runner === 'gitlab-runner'
        ? 'https://gitlab.com'
        : 'https://dev.azure.com/<your-org>';
    const secretName = cfg.runner === 'github-runner'
      ? 'arc-github-secret'
      : cfg.runner === 'gitlab-runner'
        ? 'gitlab-runner-secret'
        : 'azdo-agent-secret';
    const minReplicas = scaleToZero ? 0 : k8s.minReplicas;
    const clusterLines = [
      '# =============================================================================',
      `# Self-Hosted DevOps Terraform Variables (${isEks ? 'AWS EKS' : 'Azure AKS'} - ${RUNNERS[cfg.runner].name})`,
      `# Target Dir: ${directory}/terraform.tfvars`,
      '# =============================================================================',
      '',
      `project_name           = "${projectName}"`,
      ...(isEks
        ? [
            `aws_region             = "${region}"`,
            `eks_cluster_name       = "<YOUR_EKS_CLUSTER_NAME>"`,
            'create_irsa_role       = true',
            `eks_oidc_provider_arn  = "arn:aws:iam::<ACCOUNT_ID>:oidc-provider/oidc.eks.${region}.amazonaws.com/id/<OIDC_ID>"`,
            `eks_oidc_provider_url  = "https://oidc.eks.${region}.amazonaws.com/id/<OIDC_ID>"`
          ]
        : [
            `location                 = "${region}"`,
            'aks_cluster_name         = "<YOUR_AKS_CLUSTER_NAME>"',
            'aks_resource_group_name  = "<YOUR_AKS_RESOURCE_GROUP>"',
            'create_workload_identity = true',
            'aks_oidc_issuer_url      = "<YOUR_AKS_OIDC_ISSUER_URL>"'
          ]),
      '',
      '# Runner & Kubernetes Configuration',
      `runner_platform        = "${cfg.runner}"`,
      `runner_url             = "${urlExample}"`,
      `kubernetes_namespace   = "${k8s.namespace}"`,
      `kubernetes_secret_name = "${secretName}"`,
      ...(cfg.runner === 'azure-devops-agent' ? ['azp_pool               = "Default"'] : []),
      `docker_image           = "${imageRef}"`,
      `architecture           = "${arch}"`,
      `container_mode         = "${k8s.containerMode}"`,
      `allow_privileged_dind  = ${k8s.containerMode === 'dind'}`,
      `min_runners            = ${minReplicas}`,
      `max_runners            = ${k8s.maxReplicas}`,
      `enable_runner_monitoring = ${runnerMonitoring}`,
      ...(distributedCache
        ? [isEks
            ? `cache_s3_bucket_name   = "${projectName}-cache"`
            : 'cache_storage_account_id = "<YOUR_STORAGE_ACCOUNT_RESOURCE_ID>"']
        : []),
      ''
    ];
    return {
      directory,
      tfvars: clusterLines.join('\n'),
      deployCmd: `# 1. Pre-create Kubernetes Secret '${secretName}' in namespace '${k8s.namespace}'\n# 2. Save terraform.tfvars into ${directory}/\ncd ${directory}\n\n# 3. Validate & preview plan\nterraform init\nterraform plan -out=tfplan\n\n# 4. Apply when ready\nterraform apply tfplan`,
      cost
    };
  }

  const directory = `${cloud}/${cfg.runner}`;

  const lines = [
    '# =============================================================================',
    `# Self-Hosted DevOps Terraform Variables (${cloud.toUpperCase()} - ${RUNNERS[cfg.runner].name})`,
    `# Sizing Tier: ${tierMeta.name} | Scale-to-Zero: ${scaleToZero} | Est. Cost: ~$${cost.low}-${cost.high}/mo (${cost.spotLabel})`,
    `# Target Dir:  ${directory}/terraform.tfvars`,
    '# =============================================================================',
    '',
    `project_name = "${projectName}"`
  ];

  // Runner-specific required credentials (placeholders - never commit real tokens!)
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

  const awsSpotPool = arch === 'arm64'
    ? [cost.instanceType, 't4g.medium', 'm6g.large'].filter((v, i, a) => a.indexOf(v) === i)
    : [cost.instanceType, 't3a.medium', 't3.medium'].filter((v, i, a) => a.indexOf(v) === i);

  if (cloud === 'aws') {
    lines.push(
      '# AWS Compute & Autoscaling',
      `aws_region         = "${region}"`,
      `architecture       = "${arch}"`
    );
    if (cfg.runner === 'azure-devops-agent') {
      lines.push(
        `instance_types     = ${JSON.stringify(useSpot ? awsSpotPool : [cost.instanceType])}`,
        `use_spot_instances = ${useSpot}`,
        'spot_max_price     = ""',
        `min_instances      = ${minCount}`,
        `max_instances      = ${tierMeta.max}`,
        `default_instances  = ${tierMeta.desired}`,
        'agent_count_per_instance = 0'
      );
    } else {
      lines.push(
        `instance_type      = "${cost.instanceType}"`,
        `use_spot_instances = ${useSpot}`,
        'spot_max_price     = ""',
        `spot_instance_types = ${JSON.stringify(awsSpotPool)}`,
        `min_size           = ${minCount}`,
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
      `architecture       = "${arch}"`,
      `vm_sku             = "${cost.instanceType}"`,
      `use_spot_instances = ${useSpot}`,
      'spot_max_price     = -1',
      `min_instances      = ${minCount}`,
      `max_instances      = ${tierMeta.max}`,
      `default_instances  = ${tierMeta.desired}`,
      'runner_count_per_instance = 0',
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
      `create_nat_gateway          = ${privateNetwork}`,
      `enable_vpc_flow_logs        = ${privateNetwork}`
    );
  } else {
    lines.push(
      'enable_ssh_access                   = false',
      'nsg_outbound_protocol               = "Tcp"',
      'nsg_outbound_destination_port_range = "80,443"'
    );
  }

  const monitoringVar = cfg.runner === 'azure-devops-agent'
    ? 'enable_agent_monitoring'
    : 'enable_runner_monitoring';

  lines.push(
    '',
    '# Production Add-ons',
    `enable_distributed_cache   = ${distributedCache}`,
    `enable_centralized_logging = ${centralizedLogging}`,
    `${monitoringVar}   = ${runnerMonitoring}`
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
    const retentionVar = cloud === 'aws' && cfg.runner === 'azure-devops-agent'
      ? 'cloudwatch_log_retention_days'
      : 'log_retention_days';
    lines.push(`${retentionVar} = 30`);
    if (cloud === 'azure') {
      lines.push(
        'log_analytics_workspace_id  = "<REPLACE_WITH_WORKSPACE_RESOURCE_ID>"',
        'log_analytics_workspace_key = "<REPLACE_WITH_WORKSPACE_KEY>"'
      );
    }
  }

  if (runnerMonitoring && cloud === 'aws' && cfg.runner !== 'azure-devops-agent') {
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
        uses: actions/checkout@v7

      - name: Set up QEMU
        uses: docker/setup-qemu-action@v4

      - name: Set up Docker Buildx
        uses: docker/setup-buildx-action@v4

      - name: Log in to GHCR
        uses: docker/login-action@v4
        with:
          registry: \${{ env.REGISTRY }}
          username: \${{ github.actor }}
          password: \${{ secrets.GITHUB_TOKEN }}

      - name: Build and push multi-arch runner image
        id: build
        uses: docker/build-push-action@v7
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
        uses: aquasecurity/trivy-action@v0.36.0
        with:
          image-ref: \${{ env.REGISTRY }}/\${{ env.IMAGE_NAME }}@\${{ steps.build.outputs.digest }}
          format: sarif
          output: trivy-results.sarif
          severity: CRITICAL,HIGH
          exit-code: '1'

      - name: Upload Trivy SARIF report
        if: always()
        uses: github/codeql-action/upload-sarif@v4
        with:
          sarif_file: trivy-results.sarif

      - name: Generate SPDX SBOM (Syft)
        uses: anchore/sbom-action@v0
        with:
          image: \${{ env.REGISTRY }}/\${{ env.IMAGE_NAME }}@\${{ steps.build.outputs.digest }}
          format: spdx-json
          output-file: runner-sbom.spdx.json

      - name: Install Cosign
        uses: sigstore/cosign-installer@v4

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
  image: docker:29-cli
  services:
    - docker:29-dind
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
  image: gcr.io/projectsigstore/cosign:v3.1.7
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
 * Generate Kubernetes scale-to-zero deployment manifests and Helm commands:
 * - GitHub Actions: Official Actions Runner Controller (ARC) gha-runner-scale-set
 * - GitLab Runner: Official gitlab/gitlab-runner Helm chart (Kubernetes executor)
 * - Azure DevOps: KEDA ScaledJob with azure-pipelines scaler (ephemeral --once pods)
 */
export function generateKubernetesStack(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const imgInfo = resolveImageReference(cfg);
  const { projectName, scaleToZero, runnerMonitoring, distributedCache, k8s } = cfg.infra;
  const ns = k8s.namespace;
  const minRep = scaleToZero ? 0 : Math.max(1, k8s.minReplicas);
  const maxRep = k8s.maxReplicas;

  if (cfg.runner === 'github-runner') {
    const filename = `kubernetes/github-runner/values-arc.yaml`;
    const containerModeBlock = k8s.containerMode === 'dind'
      ? `containerMode:\n  type: "dind"`
      : k8s.containerMode === 'kubernetes'
        ? `containerMode:\n  type: "kubernetes"\n  kubernetesModeWorkVolumeClaim:\n    accessModes: ["ReadWriteOnce"]\n    resources:\n      requests:\n        storage: 10Gi`
        : `# Standard pod mode (no DinD sidecar - compatible with Restricted Pod Security Standards)`;

    const runnerImage = imgInfo.ref;
    const manifest = `# =============================================================================
# GitHub Actions Runner Controller (ARC) - Scale-to-Zero Helm Values
# Runner Image: ${runnerImage}
# Scaling:      ${minRep}..${maxRep} pods (scale-to-zero=${scaleToZero})
# Docs:         https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners-with-actions-runner-controller
# =============================================================================

githubConfigUrl: "https://github.com/<your-org-or-repo>"

# Reference a pre-created Kubernetes Secret (never commit tokens to Git!)
# Prefer a GitHub App (github_app_id, github_app_installation_id, github_app_private_key)
# or a fine-grained PAT (github_token).
githubConfigSecret: arc-github-secret

runnerScaleSetName: "${projectName}"
minRunners: ${minRep}
maxRunners: ${maxRep}

${containerModeBlock}

template:
  spec:
    automountServiceAccountToken: false
    terminationGracePeriodSeconds: 120
    securityContext:
      runAsNonRoot: ${cfg.nonRoot}
      fsGroup: 1000
      seccompProfile:
        type: RuntimeDefault
    containers:
      - name: runner
        image: "${runnerImage}"
        imagePullPolicy: IfNotPresent
        command: ["/home/runner/run.sh"]
        securityContext:
          allowPrivilegeEscalation: false
          capabilities:
            drop:
              - ALL
        resources:
          requests:
            cpu: "500m"
            memory: "1Gi"
            ephemeral-storage: "2Gi"
          limits:
            cpu: "2"
            memory: "4Gi"
            ephemeral-storage: "10Gi"
${runnerMonitoring ? `\n# Expose ARC controller/listener Prometheus metrics\nmetrics:\n  controllerManagerAddr: ":8080"\n  listenerAddr: ":8080"\n  listenerEndpoint: "/metrics"` : ''}
`;

    const deployCmd = `# 1. Install ARC Controller (once per cluster)
helm upgrade --install arc \\
  --namespace arc-systems --create-namespace \\
  oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set-controller

# 2. Create namespace & GitHub App/PAT secret (never commit secrets!)
kubectl create namespace ${ns} --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic arc-github-secret \\
  --namespace ${ns} \\
  --from-literal=github_token="<REPLACE_WITH_GITHUB_PAT>"

# 3. Deploy dynamic scale-to-zero Runner Scale Set
helm upgrade --install ${projectName} \\
  --namespace ${ns} \\
  -f ${filename} \\
  oci://ghcr.io/actions/actions-runner-controller-charts/gha-runner-scale-set`;

    return {
      methodLabel: 'GitHub Actions Runner Controller (ARC)',
      directory: 'kubernetes/github-runner',
      primaryFilename: filename,
      primaryManifest: manifest,
      deployCmd,
      scaleSummary: `${minRep} → ${maxRep} pods (ARC Scale Set)`
    };
  }

  if (cfg.runner === 'gitlab-runner') {
    const filename = `kubernetes/gitlab-runner/values-helm.yaml`;
    const jobImage = imgInfo.ref;
    const privileged = k8s.containerMode === 'dind';
    const manifest = `# =============================================================================
# GitLab Runner Official Helm Chart - Kubernetes Executor (Dynamic 0..N Pods)
# Job Image:    ${jobImage}
# Concurrency:  max ${maxRep} parallel job pods (inherently scales to 0 idle job pods)
# Docs:         https://docs.gitlab.com/runner/install/kubernetes.html
# =============================================================================

gitlabUrl: "https://gitlab.com/"

# Reference a pre-created Secret containing 'runner-token' (glrt-...)
secret: gitlab-runner-secret

concurrent: ${maxRep}
checkInterval: 10
terminationGracePeriodSeconds: 3600

rbac:
  create: true

metrics:
  enabled: ${runnerMonitoring}
  portName: metrics
  port: 9252

runners:
  config: |
    [[runners]]
      [runners.kubernetes]
        namespace = "${ns}"
        image = "${jobImage}"
        privileged = ${privileged}
        allow_privilege_escalation = ${privileged}
        cpu_request = "500m"
        memory_request = "1Gi"
        cpu_limit = "2"
        memory_limit = "4Gi"
        poll_timeout = 300
        cleanup_grace_period_seconds = 60
${distributedCache ? `      [runners.cache]\n        Type = "s3"\n        Shared = true\n        [runners.cache.s3]\n          ServerAddress = "s3.amazonaws.com"\n          BucketName = "${projectName}-cache"\n          BucketLocation = "${cfg.infra.region}"` : ''}

securityContext:
  runAsNonRoot: ${cfg.nonRoot}
  fsGroup: 65533
  runAsUser: 100
`;

    const deployCmd = `# 1. Add official GitLab Helm repo
helm repo add gitlab https://charts.gitlab.io
helm repo update

# 2. Create namespace & runner auth token secret (GitLab 17+ glrt-* token)
kubectl create namespace ${ns} --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic gitlab-runner-secret \\
  --namespace ${ns} \\
  --from-literal=runner-registration-token="" \\
  --from-literal=runner-token="<REPLACE_WITH_GLRT_TOKEN>"

# 3. Install / upgrade GitLab Runner (Kubernetes executor scales job pods 0..${maxRep})
helm upgrade --install ${projectName} gitlab/gitlab-runner \\
  --namespace ${ns} \\
  -f ${filename}`;

    return {
      methodLabel: 'GitLab Runner Helm Chart (Kubernetes Executor)',
      directory: 'kubernetes/gitlab-runner',
      primaryFilename: filename,
      primaryManifest: manifest,
      deployCmd,
      scaleSummary: `0 → ${maxRep} job pods (K8s Executor)`
    };
  }

  // azure-devops-agent (KEDA ScaledJob)
  const filename = `kubernetes/azure-devops-agent/keda-scaledjob.yaml`;
  const agentImage = imgInfo.ref;
  const privileged = k8s.containerMode === 'dind';
  const manifest = `# =============================================================================
# Azure DevOps Self-Hosted Agent - KEDA ScaledJob (Dynamic Scale-to-Zero)
# Agent Image:  ${agentImage}
# Scaling:      ${minRep}..${maxRep} ephemeral (--once) pods driven by pool queue depth
# Docs:         https://keda.sh/docs/latest/scalers/azure-pipelines/
# =============================================================================

apiVersion: keda.sh/v1alpha1
kind: TriggerAuthentication
metadata:
  name: ${projectName}-azdo-auth
  namespace: ${ns}
spec:
  secretTargetRef:
    - parameter: personalAccessToken
      name: azdo-agent-secret
      key: AZP_TOKEN
---
apiVersion: keda.sh/v1alpha1
kind: ScaledJob
metadata:
  name: ${projectName}
  namespace: ${ns}
spec:
  minReplicaCount: ${minRep}
  maxReplicaCount: ${maxRep}
  pollingInterval: 15
  successfulJobsHistoryLimit: 2
  failedJobsHistoryLimit: 5
  scalingStrategy:
    strategy: default
  triggers:
    - type: azure-pipelines
      metadata:
        poolName: "Default"
        organizationURLFromEnv: "AZP_URL"
      authenticationRef:
        name: ${projectName}-azdo-auth
  jobTargetRef:
    backoffLimit: 0
    activeDeadlineSeconds: 7200
    template:
      spec:
        restartPolicy: Never
        automountServiceAccountToken: false
        terminationGracePeriodSeconds: 120
        securityContext:
          runAsNonRoot: ${cfg.nonRoot}
          seccompProfile:
            type: RuntimeDefault
        containers:
          - name: azdo-agent
            image: "${agentImage}"
            imagePullPolicy: IfNotPresent
            env:
              - name: AZP_URL
                valueFrom:
                  secretKeyRef:
                    name: azdo-agent-secret
                    key: AZP_URL
              - name: AZP_TOKEN
                valueFrom:
                  secretKeyRef:
                    name: azdo-agent-secret
                    key: AZP_TOKEN
              - name: AZP_POOL
                value: "Default"
              - name: AZP_WORK
                value: "/_work"
              - name: AZP_AGENT_ONCE
                value: "true"${privileged ? '\n              - name: DOCKER_HOST\n                value: "tcp://127.0.0.1:2375"' : ''}
            securityContext:
              privileged: false
              allowPrivilegeEscalation: false
              runAsNonRoot: ${cfg.nonRoot}
              capabilities:
                drop:
                  - ALL
            resources:
              requests:
                cpu: "500m"
                memory: "1Gi"
                ephemeral-storage: "2Gi"
              limits:
                cpu: "2"
                memory: "4Gi"
                ephemeral-storage: "10Gi"${privileged ? `\n          - name: dind\n            image: "docker:29-dind"\n            env:\n              - name: DOCKER_TLS_CERTDIR\n                value: ""\n            securityContext:\n              privileged: true\n            resources:\n              requests:\n                cpu: "500m"\n                memory: "1Gi"\n              limits:\n                cpu: "2"\n                memory: "4Gi"` : ''}
`;

  const deployCmd = `# 1. Install KEDA (once per cluster)
helm repo add kedacore https://kedacore.github.io/charts && helm repo update
helm upgrade --install keda kedacore/keda --namespace keda --create-namespace

# 2. Create namespace & Azure DevOps PAT secret (Agent Pools: Read & Manage)
kubectl create namespace ${ns} --dry-run=client -o yaml | kubectl apply -f -
kubectl create secret generic azdo-agent-secret \\
  --namespace ${ns} \\
  --from-literal=AZP_URL="https://dev.azure.com/<your-org>" \\
  --from-literal=AZP_TOKEN="<REPLACE_WITH_AZDO_PAT>"

# 3. Apply KEDA TriggerAuthentication & ScaledJob (scales ${minRep}..${maxRep})
kubectl apply -f ${filename}`;

  return {
    methodLabel: 'KEDA ScaledJob (Azure Pipelines Scaler)',
    directory: 'kubernetes/azure-devops-agent',
    primaryFilename: filename,
    primaryManifest: manifest,
    deployCmd,
    scaleSummary: `${minRep} → ${maxRep} ephemeral pods (KEDA)`
  };
}

/**
 * Generate Docker Compose & sibling-repo host launcher rollout config.
 */
export function generateDockerComposeStack(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const imgInfo = resolveImageReference(cfg);
  const sibling = runnerMeta.siblingRepo;
  const useDockerSock = cfg.components.includes('docker-cli') || (cfg.imageSource === 'fok666' && cfg.fok666Profile !== 'minimal');

  const envBlock = runnerMeta.envVars
    .map((e) => `      ${e.key}: "\${${e.key}${e.required ? ':?required' : `:-${e.example}`}}"`)
    .join('\n');

  const composeYaml = `# =============================================================================
# Self-Hosted DevOps - Docker Compose Single-Host / Local Rollout
# Runner: ${runnerMeta.name}
# Image:  ${imgInfo.ref}
# =============================================================================

services:
  ${cfg.runner}:
    image: ${imgInfo.ref}${imgInfo.needsBuild ? '\n    build:\n      context: .' : ''}
    container_name: ${cfg.runner}-1
    restart: ${cfg.ephemeral ? 'on-failure' : 'unless-stopped'}
    stop_grace_period: 90s
    security_opt:
      - no-new-privileges:true
    cap_drop:
      - ALL
    pids_limit: 512
    environment:
${envBlock}
${useDockerSock ? `    volumes:\n      - /var/run/docker.sock:/var/run/docker.sock\n      - runner_work:${runnerMeta.workDir}` : `    volumes:\n      - runner_work:${runnerMeta.workDir}`}
    logging:
      driver: json-file
      options:
        max-size: "50m"
        max-file: "3"
    deploy:
      resources:
        limits:
          cpus: "2.0"
          memory: 4G

volumes:
  runner_work:
`;

  const hostScriptCmd = `# Option A: Start with Docker Compose (export required secrets first)
docker compose up -d

# Option B: Use sibling repo multi-runner host launcher & cloud Spot monitor
# Source: ${sibling.url}
curl -fsSLO ${sibling.rawBaseUrl}/run.sh
curl -fsSLO ${sibling.rawBaseUrl}/stop.sh
curl -fsSLO ${sibling.rawBaseUrl}/ec2_monitor.sh
curl -fsSLO ${sibling.rawBaseUrl}/vmss_monitor.sh
chmod +x run.sh stop.sh ec2_monitor.sh vmss_monitor.sh`;

  return {
    filename: 'docker-compose.yml',
    composeYaml,
    hostScriptCmd
  };
}

/**
 * Generate a deterministic, machine-readable Stack Blueprint (stack-spec.json)
 * and a safe AI-adoption rollout prompt for coding agents.
 */
export function generateStackBlueprint(inputConfig, verificationReport = null) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const imgInfo = resolveImageReference(cfg);
  const target = cfg.infra.deploymentTarget;

  const activePins = cfg.pinVersions ? getActiveVersionPins(cfg) : null;
  const pinnedVersionsMap = activePins && activePins.applicable && activePins.pins.length > 0
    ? Object.fromEntries(activePins.pins.map((p) => [p.arg, p.value]))
    : undefined;

  const spec = {
    $schema: `https://${REPO_OWNER}.github.io/${REPO_NAME}/stack-spec.schema.json`,
    schemaVersion: '1.0.0',
    generator: `https://${REPO_OWNER}.github.io/${REPO_NAME}/`,
    runner: {
      platform: cfg.runner,
      name: runnerMeta.name,
      siblingRepository: runnerMeta.siblingRepo.url,
      ephemeral: cfg.ephemeral,
      nonRoot: cfg.nonRoot
    },
    image: {
      source: cfg.imageSource,
      reference: imgInfo.ref,
      baseReference: imgInfo.baseRef,
      needsCustomBuild: imgInfo.needsBuild,
      platforms: cfg.platforms,
      pinVersions: cfg.pinVersions,
      ...(pinnedVersionsMap ? { pinnedVersions: pinnedVersionsMap } : {}),
      components: cfg.components,
      extraAptPackages: cfg.extraAptPackages
    },
    deployment: {
      target,
      scaleToZero: cfg.infra.scaleToZero,
      projectName: cfg.infra.projectName,
      ...(target === 'kubernetes' || target === 'aws-eks' || target === 'azure-aks'
        ? {
            ...(target !== 'kubernetes' ? { cloud: cfg.infra.cloud, region: cfg.infra.region } : {}),
            kubernetes: {
              namespace: cfg.infra.k8s.namespace,
              containerMode: cfg.infra.k8s.containerMode,
              minReplicas: cfg.infra.scaleToZero ? 0 : cfg.infra.k8s.minReplicas,
              maxReplicas: cfg.infra.k8s.maxReplicas,
              distributedCache: cfg.infra.distributedCache,
              runnerMonitoring: cfg.infra.runnerMonitoring
            }
          }
        : target === 'docker'
          ? {
              docker: {
                composeFile: 'docker-compose.yml',
                siblingLauncherUrl: `${runnerMeta.siblingRepo.rawBaseUrl}/run.sh`
              }
            }
          : {
              cloud: cfg.infra.cloud,
              region: cfg.infra.region,
              tier: cfg.infra.tier,
              useSpot: cfg.infra.useSpot,
              privateNetwork: cfg.infra.privateNetwork,
              distributedCache: cfg.infra.distributedCache,
              centralizedLogging: cfg.infra.centralizedLogging,
              runnerMonitoring: cfg.infra.runnerMonitoring
            })
    },
    safetyGuardrails: [
      'Never commit real tokens, PATs, or private keys; inject via TF_VAR_*, Kubernetes Secrets, or OIDC.',
      'Run terraform plan / helm diff / kubectl apply --dry-run=server before mutating production infrastructure.',
      'Prefer non-root containers, ephemeral single-job execution, and scale-to-zero to minimize blast radius and idle cost.',
      'Verify generated artifacts with node --test, terraform test, or yamllint before rollout.'
    ],
    verification: verificationReport
      ? {
          status: verificationReport.status,
          counts: verificationReport.counts,
          findingIds: verificationReport.findings.map((f) => `${f.id}:${f.severity}`)
        }
      : null
  };

  const json = JSON.stringify(spec, null, 2) + '\n';
  return { filename: 'stack-spec.json', spec, json };
}

/**
 * Generate all files for a complete downloadable DevSecOps stack bundle (.zip).
 */
export function generateStackBundleFiles(inputConfig, verificationReport = null) {
  const cfg = normalizeConfig(inputConfig);
  const runnerMeta = RUNNERS[cfg.runner];
  const imgInfo = resolveImageReference(cfg);
  const dockerfile = generateDockerfile(cfg);
  const commands = generateCommands(cfg);
  const ci = generateCiPipeline(cfg);
  const blueprint = generateStackBlueprint(cfg, verificationReport);
  const diagramSvg = generateArchitectureSvg(cfg, { theme: 'light' });
  const target = cfg.infra.deploymentTarget;

  let deployFile;
  let deploySummary;
  let deploySteps;

  if (target === 'kubernetes') {
    const k8sStack = generateKubernetesStack(cfg);
    deployFile = { name: k8sStack.primaryFilename, content: k8sStack.primaryManifest };
    deploySummary = `Kubernetes - ${k8sStack.methodLabel} (${k8sStack.scaleSummary})`;
    deploySteps = k8sStack.deployCmd;
  } else if (target === 'docker') {
    const dockerStack = generateDockerComposeStack(cfg);
    deployFile = { name: dockerStack.filename, content: dockerStack.composeYaml };
    deploySummary = 'Docker Compose / Single Host';
    deploySteps = dockerStack.hostScriptCmd;
  } else {
    const tfStack = generateTerraformStack(cfg);
    deployFile = { name: `${tfStack.directory}/terraform.tfvars`, content: tfStack.tfvars };
    deploySummary = `\`${tfStack.directory}\` (\`${tfStack.cost.instanceType}\`, ${tfStack.cost.spotLabel}, est. ~$${tfStack.cost.low}-$${tfStack.cost.high}/mo)`;
    deploySteps = tfStack.deployCmd;
  }

  let verifySection = '';
  if (verificationReport && Array.isArray(verificationReport.findings)) {
    const rows = verificationReport.findings.length
      ? verificationReport.findings
          .map((f) => `- **[${f.severity.toUpperCase()} / ${f.id}] ${f.title}** - *Error mode:* ${f.errorMode} *Fix:* ${f.remediation}`)
          .join('\n')
      : '- All security, network, and operational checks passed with no error modes detected.';
    verifySection = `\n## Verification & Error-Mode Audit\n\n${rows}\n`;
  }

  const readme = `# Self-Hosted DevSecOps Runner Stack

Generated by the [Self-Hosted DevOps Stack Builder](https://${REPO_OWNER}.github.io/${REPO_NAME}/).

## Stack Summary

- **Runner Platform:** ${runnerMeta.name} (\`${cfg.runner}\`)
- **Sibling Image Repo:** [${runnerMeta.siblingRepo.name}](${runnerMeta.siblingRepo.url})
- **Image Source:** \`${cfg.imageSource}\` (\`${imgInfo.ref}\`)
- **Target Platforms:** \`${cfg.platforms.join(', ')}\`
- **Hardening:** non-root=\`${cfg.nonRoot}\`, ephemeral=\`${cfg.ephemeral}\`, pinned-versions=\`${cfg.pinVersions}\`, scale-to-zero=\`${cfg.infra.scaleToZero}\`
- **Deployment Target:** ${deploySummary}
${verifySection}
## Included Files

1. \`Dockerfile\` - ${imgInfo.needsBuild ? 'BuildKit runner image' : 'Prebuilt image reference / extension template'}
2. \`${deployFile.name}\` - Ready-to-use deployment configuration
3. \`${ci.filename}\` - Automated ${ci.platformLabel} build, Trivy CVE scan, Syft SBOM & Cosign signing pipeline
4. \`${blueprint.filename}\` - Machine-readable Stack Blueprint JSON for AI-safe adoption and auditing
5. \`environment-architecture.svg\` - Environment architecture diagram (base, perimeters, layers, touch points, adjacent components)

## Quick Start

### 1. Image (${imgInfo.needsBuild ? 'Build locally or via CI' : 'Pull prebuilt image'})

\`\`\`bash
${commands.buildCmd}
\`\`\`

### 2. Deploy

\`\`\`bash
${deploySteps}
\`\`\`
`;

  return [
    { name: 'Dockerfile', content: dockerfile },
    deployFile,
    { name: ci.filename, content: ci.content },
    { name: blueprint.filename, content: blueprint.json },
    { name: 'environment-architecture.svg', content: diagramSvg },
    { name: 'README.md', content: readme }
  ];
}


/**
 * Parse a machine-readable stack-spec.json string or object back into a
 * normalized Stack Builder configuration for bidirectional Web UI & CLI usage.
 */
export function parseStackSpec(specOrJson) {
  let spec = specOrJson;
  if (typeof specOrJson === 'string') {
    try {
      spec = JSON.parse(specOrJson);
    } catch (err) {
      throw new Error(`Invalid stack-spec JSON: ${err.message}`);
    }
  }
  if (!spec || typeof spec !== 'object' || Array.isArray(spec)) {
    throw new Error('Stack spec must be a JSON object.');
  }
  if (!spec.runner || typeof spec.runner.platform !== 'string' || !RUNNERS[spec.runner.platform]) {
    throw new Error('Stack spec is missing a valid runner.platform (github-runner, gitlab-runner, or azure-devops-agent).');
  }
  if (!spec.deployment || typeof spec.deployment.target !== 'string' || !DEPLOYMENT_TARGETS[spec.deployment.target]) {
    throw new Error('Stack spec is missing a valid deployment.target.');
  }

  const image = spec.image && typeof spec.image === 'object' ? spec.image : {};
  const dep = spec.deployment;
  const k8s = dep.kubernetes && typeof dep.kubernetes === 'object' ? dep.kubernetes : {};

  // Infer fok666 profile & registry from baseReference/reference when source === 'fok666'
  const baseRef = String(image.baseReference || image.reference || '');
  const siblingProfiles = RUNNERS[spec.runner.platform].siblingRepo.profiles;
  let fok666Profile = 'iac';
  for (const p of [...siblingProfiles].sort((a, b) => b.length - a.length)) {
    if (baseRef.endsWith(`-${p}`) || baseRef.endsWith(`:${p}`)) {
      fok666Profile = p;
      break;
    }
  }
  const fok666Registry = baseRef.startsWith('ghcr.io/') ? 'ghcr' : (baseRef.includes('/') ? 'dockerhub' : 'ghcr');
  const baseImage = BASE_IMAGES[baseRef] ? baseRef : 'ubuntu:24.04';

  const refStr = String(image.reference || '');
  const tagMatch = refStr.match(/:([^/:@]+)$/);
  const imageTag = tagMatch ? tagMatch[1] : 'custom';

  return normalizeConfig({
    runner: spec.runner.platform,
    imageSource: image.source || 'custom',
    fok666Profile,
    fok666Registry,
    baseImage,
    platforms: Array.isArray(image.platforms) ? image.platforms : ['linux/amd64'],
    components: Array.isArray(image.components) ? image.components : [],
    imageTag,
    ephemeral: spec.runner.ephemeral !== undefined ? Boolean(spec.runner.ephemeral) : true,
    nonRoot: spec.runner.nonRoot !== undefined ? Boolean(spec.runner.nonRoot) : true,
    pinVersions: Boolean(image.pinVersions),
    versionOverrides: image.pinnedVersions && typeof image.pinnedVersions === 'object' ? image.pinnedVersions : {},
    extraAptPackages: Array.isArray(image.extraAptPackages) ? image.extraAptPackages : [],
    infra: {
      deploymentTarget: dep.target,
      cloud: dep.cloud,
      region: dep.region,
      tier: dep.tier,
      projectName: dep.projectName,
      scaleToZero: dep.scaleToZero,
      useSpot: dep.useSpot,
      privateNetwork: dep.privateNetwork,
      distributedCache: dep.distributedCache ?? k8s.distributedCache,
      centralizedLogging: dep.centralizedLogging,
      runnerMonitoring: dep.runnerMonitoring ?? k8s.runnerMonitoring,
      k8s: {
        namespace: k8s.namespace,
        containerMode: k8s.containerMode,
        minReplicas: k8s.minReplicas,
        maxReplicas: k8s.maxReplicas
      }
    }
  });
}
