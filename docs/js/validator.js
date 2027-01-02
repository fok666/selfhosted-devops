/**
 * Configuration verification engine for the Self-Hosted DevOps Stack Builder.
 *
 * Validates user selections and explicitly describes the security, reliability,
 * compatibility, and operational error modes that may occur with each setting.
 */

import { estimateSizeMb, getActiveVersionPins, normalizeConfig } from './generator.js';

/**
 * Validate a builder configuration and return structured findings with
 * severity ('error' | 'warning' | 'info'), errorMode description, remediation,
 * optional quick-fix action ID, and documented best-practice reference.
 */
export function validateConfig(inputConfig) {
  const cfg = normalizeConfig(inputConfig);
  const findings = [];
  const sizeMb = estimateSizeMb(cfg);
  const target = cfg.infra.deploymentTarget;
  const isCloudVm = target === 'aws' || target === 'azure' || target === 'aws-ec2';
  const isK8sLike = target === 'kubernetes' || target === 'aws-eks' || target === 'azure-aks';

  // 1. Invalid extra APT package names rejected by sanitizer
  if (cfg.rejectedAptPackages.length > 0) {
    findings.push({
      id: 'INPUT-001',
      severity: 'error',
      title: 'Invalid APT package name(s) stripped',
      errorMode: `Rejected token(s): ${cfg.rejectedAptPackages.join(', ')}. They were omitted from the Dockerfile to prevent shell injection, so jobs depending on those tools will fail with "command not found".`,
      remediation: 'Use valid Debian/Ubuntu package names (lowercase alphanumeric, +, ., -) separated by spaces.',
      fixAction: 'clearInvalidApt',
      fixLabel: 'Remove invalid tokens',
      controlTarget: { step: 'Step 5', label: 'Extra APT Packages', elementId: 'extra-apt-input' },
      refUrl: 'https://docs.docker.com/build/building/best-practices/#apt-get'
    });
  }

  // 1b. Invalid custom version pin overrides rejected by sanitizer
  if (cfg.rejectedVersionOverrides.length > 0) {
    const badList = cfg.rejectedVersionOverrides.map((r) => `${r.arg}=${r.value}`).join(', ');
    findings.push({
      id: 'INPUT-002',
      severity: 'error',
      title: 'Invalid tool version pin(s) ignored',
      errorMode: `Rejected version override(s): ${badList}. Only alphanumeric characters, dots, underscores, hyphens, and plus signs are permitted to prevent Dockerfile/shell injection; defaults were used instead.`,
      remediation: 'Enter valid semantic version strings (e.g. v1.38.0, 8.30.1) or reset invalid pins to defaults.',
      fixAction: 'clearInvalidPins',
      fixLabel: 'Reset invalid pins',
      controlTarget: { step: 'Step 5', label: 'Pin tool versions', elementId: 'pin-versions-checkbox' },
      refUrl: 'https://slsa.dev/spec/v1.0/threats-overview'
    });
  }

  // 2. Running container as root
  if (!cfg.nonRoot) {
    findings.push({
      id: 'SEC-001',
      severity: 'error',
      title: 'Runner container executes as root (UID 0)',
      errorMode: 'Enables RUNNER_ALLOW_RUNASROOT / AGENT_ALLOW_RUNASROOT. A compromised build script or malicious dependency can alter system binaries, read sensitive host mounts, or escalate to host root if Docker socket access is enabled.',
      remediation: 'Enable "Run as non-root user (runner)" to enforce least privilege (CIS Docker Benchmark 4.1).',
      fixAction: 'enableNonRoot',
      fixLabel: 'Enable non-root',
      controlTarget: { step: 'Step 5', label: 'Run as non-root user', elementId: 'non-root-checkbox' },
      refUrl: 'https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html#rule-2-set-a-user'
    });
  }

  // 3. AWS public IP / disabled IMDSv2 & VPC Flow Logs
  if ((target === 'aws' || target === 'aws-ec2') && !cfg.infra.privateNetwork) {
    findings.push({
      id: 'NET-001',
      severity: 'error',
      title: 'Public IP exposure & IMDSv2/Flow Logs disabled (AWS)',
      errorMode: 'Assigns public IPs to runner EC2 instances, disables IMDSv2 (exposing instance IAM role credentials to SSRF attacks), and disables VPC Flow Logs (removing network audit visibility during incidents).',
      remediation: 'Enable "Hardened private network" and route outbound runner traffic through a NAT Gateway or VPC Endpoints.',
      fixAction: 'enablePrivateNetwork',
      fixLabel: 'Harden network',
      controlTarget: { step: 'Step 6', label: 'Hardened private network', elementId: 'infra-private-checkbox' },
      refUrl: 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html'
    });
  }

  // 4. Persistent (non-ephemeral) runner across jobs
  if (!cfg.ephemeral) {
    findings.push({
      id: 'SEC-002',
      severity: 'warning',
      title: 'Persistent runner reused across multiple jobs',
      errorMode: 'Files, cached credentials, environment mutations, or trojanized binaries left behind by one CI job can persist and compromise subsequent jobs on the same container.',
      remediation: 'Enable "Ephemeral / single-job mode" for clean per-job isolation on autoscaling pools.',
      fixAction: 'enableEphemeral',
      fixLabel: 'Enable ephemeral',
      controlTarget: { step: 'Step 5', label: 'Ephemeral / single-job mode', elementId: 'ephemeral-checkbox' },
      refUrl: 'https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners/autoscaling-with-self-hosted-runners#using-ephemeral-runners-for-autoscaling'
    });
  }

  // 5. Docker CLI socket attack surface
  if (cfg.components.includes('docker-cli')) {
    findings.push({
      id: 'SEC-003',
      severity: 'warning',
      title: 'Docker CLI with /var/run/docker.sock exposure risk',
      errorMode: 'Mounting the host Docker socket grants root-equivalent host access; any pipeline job can escape the container (e.g. `docker run -v /:/host`).',
      remediation: 'Run only on isolated ephemeral VMs, or replace Docker CLI with rootless Podman & Buildah.',
      controlTarget: { step: 'Step 4', label: 'Docker CLI', componentId: 'docker-cli' },
      refUrl: 'https://docs.docker.com/engine/security/#docker-daemon-attack-surface'
    });
  }

  // 6. Floating unpinned tool versions (applies whenever building custom or extension layers with pinnable tools)
  const activePins = getActiveVersionPins(cfg);
  if (activePins.applicable && activePins.pins.length > 0 && !cfg.pinVersions) {
    findings.push({
      id: 'SEC-004',
      severity: 'warning',
      title: `Floating "latest" tool downloads (${activePins.pins.length} pinnable tool${activePins.pins.length === 1 ? '' : 's'})`,
      errorMode: 'Without ARG version pins, rebuilding the Dockerfile later pulls unreviewed upstream releases, breaking builds on major CLI changes or exposing builds to supply-chain drift.',
      remediation: 'Enable "Pin tool versions via Dockerfile ARGs" for deterministic, auditable builds.',
      fixAction: 'enablePinVersions',
      fixLabel: 'Pin versions',
      controlTarget: { step: 'Step 5', label: 'Pin tool versions', elementId: 'pin-versions-checkbox' },
      refUrl: 'https://slsa.dev/spec/v1.0/threats-overview'
    });
  }

  // 7. Mutable :latest tag
  if (cfg.imageTag.toLowerCase() === 'latest') {
    findings.push({
      id: 'SEC-005',
      severity: 'warning',
      title: 'Mutable ":latest" image tag selected',
      errorMode: 'Autoscaled VMSS/ASG nodes launched at different times can pull different image digests under `:latest`, causing environment drift and breaking deterministic rollbacks.',
      remediation: 'Use a versioned tag (e.g. `custom-iac-v1`) or digest pin in production Terraform.',
      fixAction: 'fixLatestTag',
      fixLabel: 'Use versioned tag',
      controlTarget: { step: 'Step 5', label: 'Image Tag', elementId: 'image-tag-input' },
      refUrl: 'https://kubernetes.io/docs/concepts/configuration/overview/#container-images'
    });
  }

  // 8. Spot instances on production/high-performance without ephemeral mode
  if (
    isCloudVm &&
    cfg.infra.useSpot &&
    (cfg.infra.tier === 'production' || cfg.infra.tier === 'high-performance') &&
    !cfg.ephemeral
  ) {
    findings.push({
      id: 'OPS-001',
      severity: 'warning',
      title: 'Spot instances in production without ephemeral mode',
      errorMode: 'Spot VMs receive only 30–120s eviction notices; stateful runners may abort mid-job leaving dirty workspaces or stale registrations.',
      remediation: 'Enable ephemeral mode so interrupted jobs cleanly re-queue on a fresh replacement runner.',
      fixAction: 'enableEphemeral',
      fixLabel: 'Enable ephemeral',
      controlTarget: { step: 'Step 5', label: 'Ephemeral / single-job mode', elementId: 'ephemeral-checkbox' },
      refUrl: 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-best-practices.html'
    });
  }

  // 9. Production/high-performance without centralized logging
  if (
    isCloudVm &&
    (cfg.infra.tier === 'production' || cfg.infra.tier === 'high-performance') &&
    !cfg.infra.centralizedLogging
  ) {
    findings.push({
      id: 'OPS-002',
      severity: 'warning',
      title: 'Production tier missing centralized logging',
      errorMode: 'When ephemeral or Spot instances terminate, local runner logs are lost permanently, preventing incident forensics and failing SOC2/ISO27001 audit retention.',
      remediation: 'Enable "Centralized logging" to stream logs to CloudWatch Logs or Azure Log Analytics.',
      fixAction: 'enableLogging',
      fixLabel: 'Enable logging',
      controlTarget: { step: 'Step 6', label: 'Centralized logging', elementId: 'infra-logging-checkbox' },
      refUrl: 'https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/sec_detect_investigate_events_app_service_logging.html'
    });
  }

  // 10. Scale-to-zero without distributed build cache
  if ((cfg.infra.scaleToZero || (isCloudVm && cfg.infra.tier === 'minimal')) && !cfg.infra.distributedCache && target !== 'docker') {
    findings.push({
      id: 'COMPAT-001',
      severity: 'warning',
      title: 'Scale-to-zero without distributed build cache',
      errorMode: 'Scaling to 0 destroys local runner caches between runs; cold-start jobs will re-download all package/Docker dependencies from scratch, increasing job duration and egress cost.',
      remediation: 'Enable "Distributed build cache" (S3 / Azure Blob) to retain caches across scale-to-zero cycles.',
      fixAction: 'enableCache',
      fixLabel: 'Enable cache',
      controlTarget: { step: 'Step 6', label: 'Distributed build cache', elementId: 'infra-cache-checkbox' },
      refUrl: 'https://docs.gitlab.com/runner/configuration/autoscale/#distributed-runners-caching'
    });
  }

  // 10b. Kubernetes / EKS / AKS privileged DinD sidecar warning
  if (isK8sLike && cfg.infra.k8s.containerMode === 'dind') {
    findings.push({
      id: 'K8S-001',
      severity: 'warning',
      title: 'Kubernetes DinD requires privileged containers',
      errorMode: 'Docker-in-Docker sidecars require `privileged: true`, which violates Kubernetes Pod Security Standards (Restricted/Baseline) and widens container-escape blast radius on shared cluster nodes.',
      remediation: 'Use "Kubernetes / Rootless" container mode (or Kaniko/Buildah), or isolate DinD pods onto dedicated tainted CI nodes.',
      fixAction: 'setK8sModeKubernetes',
      fixLabel: 'Switch to K8s/Rootless mode',
      controlTarget: { step: 'Step 6', label: 'Container / Executor Mode', elementId: 'k8s-mode-select' },
      refUrl: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/'
    });
  }

  // 10c. Kubernetes / EKS / AKS KEDA Azure DevOps should use ephemeral single-job mode
  if (isK8sLike && cfg.runner === 'azure-devops-agent' && !cfg.ephemeral) {
    findings.push({
      id: 'K8S-002',
      severity: 'warning',
      title: 'KEDA ScaledJob requires ephemeral (--once) agent mode',
      errorMode: 'KEDA ScaledJob creates one Kubernetes Job per queued pipeline run. If the agent does not exit after a single job (`--once`), pods linger indefinitely and prevent scale-to-zero.',
      remediation: 'Enable "Ephemeral / single-job mode" so every KEDA-spawned agent pod exits cleanly after one job.',
      fixAction: 'enableEphemeral',
      fixLabel: 'Enable ephemeral',
      controlTarget: { step: 'Step 5', label: 'Ephemeral / single-job mode', elementId: 'ephemeral-checkbox' },
      refUrl: 'https://keda.sh/docs/latest/scalers/azure-pipelines/'
    });
  }

  // 10d. Incompatible: docker-cli selected on K8s/EKS/AKS with containerMode = 'none'
  if (isK8sLike && cfg.infra.k8s.containerMode === 'none' && cfg.components.includes('docker-cli')) {
    findings.push({
      id: 'K8S-003',
      severity: 'error',
      title: 'Docker CLI has no daemon in Standard Pod (none) mode',
      errorMode: 'Modern Kubernetes/EKS/AKS nodes run containerd without `/var/run/docker.sock`, and containerMode="none" disables sidecar/job-pod container builds. Any `docker build` or `docker run` step will fail with "Cannot connect to the Docker daemon".',
      remediation: 'Switch container mode to "Kubernetes / Rootless" (or use Podman/Buildah/Kaniko) instead of Docker CLI in `none` mode.',
      fixAction: 'setK8sModeKubernetes',
      fixLabel: 'Switch to K8s/Rootless mode',
      controlTarget: { step: 'Step 6', label: 'Container / Executor Mode', elementId: 'k8s-mode-select' },
      refUrl: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/'
    });
  }

  // 10e. Incompatible: Official vendor image source with Azure DevOps Agent
  if (cfg.imageSource === 'vendor' && cfg.runner === 'azure-devops-agent') {
    findings.push({
      id: 'COMPAT-005',
      severity: 'error',
      title: 'Microsoft does not publish an official prebuilt Azure DevOps Agent image',
      errorMode: 'Unlike GitHub Actions and GitLab Runner, Microsoft only publishes a reference Dockerfile for Azure Pipelines agents; referencing a vendor registry tag directly will fail with ImagePullBackOff.',
      remediation: 'Switch Image Source to "Prebuilt Ecosystem (fok666/*)" (ready-to-run multi-arch GHCR/Docker Hub) or "Custom Built Dockerfile".',
      fixAction: 'useFok666Source',
      fixLabel: 'Use fok666/* prebuilt',
      controlTarget: { step: 'Step 2', label: 'Image Source', elementId: 'image-source-grid' },
      refUrl: 'https://learn.microsoft.com/en-us/azure/devops/pipelines/agents/docker'
    });
  }

  // 10f. Missing companion tool: kubelogin without kubectl
  if (cfg.components.includes('kubelogin') && !cfg.components.includes('kubectl')) {
    findings.push({
      id: 'COMPAT-006',
      severity: 'warning',
      title: 'kubelogin selected without kubectl',
      errorMode: '`kubelogin` is an executive credential plugin invoked by `kubectl` for AKS Entra ID authentication; without `kubectl` in the image, cluster commands will fail.',
      remediation: 'Add `kubectl` alongside `kubelogin` so AKS authentication works end-to-end.',
      fixAction: 'addKubectl',
      fixLabel: 'Add kubectl',
      controlTarget: { step: 'Step 4', label: 'kubectl', componentId: 'kubectl' },
      refUrl: 'https://learn.microsoft.com/en-us/azure/aks/managed-aad'
    });
  }

  // 10g. Single-host Docker Compose + ephemeral mode caveat
  if (target === 'docker' && cfg.ephemeral) {
    findings.push({
      id: 'COMPAT-007',
      severity: 'info',
      title: 'Single-host ephemeral container requires persistent restart & renewable auth',
      errorMode: 'In ephemeral mode, the container exits after completing 1 job. Docker Compose `restart: unless-stopped` (or the `systemd` unit) will relaunch it, but short-lived 1-hour GitHub registration tokens will fail on relaunch.',
      remediation: 'Use a long-lived runner auth token (GitLab `glrt-*`, AzDO PAT) or GitHub App/ARC on Kubernetes for ephemeral pools.',
      controlTarget: { step: 'Step 5', label: 'Ephemeral / single-job mode', elementId: 'ephemeral-checkbox' },
      refUrl: 'https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners/autoscaling-with-self-hosted-runners'
    });
  }

  // 10h. Non-root container + docker-cli on host requires Docker socket GID mapping
  if ((target === 'docker' || target === 'aws-ec2') && cfg.nonRoot && cfg.components.includes('docker-cli')) {
    findings.push({
      id: 'COMPAT-008',
      severity: 'info',
      title: 'Non-root runner with Docker socket needs host docker GID',
      errorMode: 'When mounting `/var/run/docker.sock` into a non-root container (`USER runner`), Docker commands fail with "permission denied" unless the host docker group GID is passed via `--group-add`.',
      remediation: 'Pass `--group-add $(stat -c \'%g\' /var/run/docker.sock)` (or use the sibling repo `run.sh` launcher, which auto-detects `DOCKER_GID`).',
      controlTarget: { step: 'Step 4', label: 'Docker CLI', componentId: 'docker-cli' },
      refUrl: 'https://docs.docker.com/engine/security/rootless/'
    });
  }

  // 11. Large image footprint (> 1.8 GB)
  if (sizeMb > 1800) {
    findings.push({
      id: 'COMPAT-002',
      severity: 'warning',
      title: `Large estimated image size (~${(sizeMb / 1000).toFixed(1)} GB)`,
      errorMode: 'Images over ~1.8 GB add 45–90s+ pull latency on fresh Spot/autoscaled VMs and can exhaust 64 GB OS disks during concurrent Docker builds.',
      remediation: 'Split into workload-specific runner pools (e.g. `k8s`, `iac`, `devsecops`) or bump disk size to >= 128 GB.',
      controlTarget: { step: 'Step 4', label: 'Toolchain Components', elementId: 'components-container' },
      refUrl: 'https://docs.docker.com/build/building/best-practices/#dont-install-unnecessary-packages'
    });
  }

  // 12. ARM64 build/provider compatibility note
  const armHeavyTools = ['terraspace', 'dotnet', 'azure-cli'].filter((t) =>
    cfg.components.includes(t)
  );
  if (cfg.platforms.includes('linux/arm64') && armHeavyTools.length > 0) {
    findings.push({
      id: 'COMPAT-003',
      severity: 'info',
      title: `ARM64 build & provider check (${armHeavyTools.join(', ')})`,
      errorMode: 'Cross-building Ruby native gems or large SDKs under QEMU emulation can be slow or time out, and some legacy Terraform providers omit linux_arm64 binaries.',
      remediation: 'Use native ARM64 builders (or the generated CI pipeline with Buildx caching) and verify provider ARM64 support.',
      controlTarget: { step: 'Step 3', label: 'Target Platforms', elementId: 'platform-list' },
      refUrl: 'https://docs.docker.com/build/building/multi-platform/'
    });
  }

  // 13. Multi-arch requires registry push
  if (cfg.platforms.length > 1) {
    findings.push({
      id: 'COMPAT-004',
      severity: 'info',
      title: 'Multi-arch manifest requires registry push',
      errorMode: 'Docker Buildx cannot load multi-platform manifests into the local Docker daemon (`--load` fails for >1 platform); local-only builds will error unless pushed to a registry.',
      remediation: 'Select a single platform under Step 3 -> Target Platforms for local builds, or push to GHCR/ECR/ACR with `docker buildx build --push` / the generated CI Pipeline.',
      fixAction: 'useSinglePlatform',
      fixLabel: 'Use single platform (amd64)',
      controlTarget: { step: 'Step 3', label: 'Target Platforms', elementId: 'platform-list' },
      refUrl: 'https://docs.docker.com/build/building/multi-platform/'
    });
  }

  // 14. No shift-left security scanner in image
  const hasScanner = ['trivy', 'gitleaks', 'checkov'].some((t) => cfg.components.includes(t));
  if (!hasScanner) {
    findings.push({
      id: 'OPS-003',
      severity: 'info',
      title: 'No shift-left security scanner selected',
      errorMode: 'Without Trivy, Gitleaks, or Checkov in the runner image, pipelines cannot block leaked secrets, IaC misconfigurations, or critical CVEs before merge.',
      remediation: 'Add Trivy (or use the DevSecOps preset) to enable automated security gates.',
      fixAction: 'addTrivy',
      fixLabel: 'Add Trivy',
      controlTarget: { step: 'Step 4', label: 'Trivy', componentId: 'trivy' },
      refUrl: 'https://trivy.dev/latest/tutorials/integrations/github-actions/'
    });
  }

  const counts = {
    error: findings.filter((f) => f.severity === 'error').length,
    warning: findings.filter((f) => f.severity === 'warning').length,
    info: findings.filter((f) => f.severity === 'info').length
  };

  const status = counts.error > 0 ? 'error' : counts.warning > 0 ? 'warning' : 'pass';

  return {
    status,
    counts,
    findings
  };
}
