/**
 * Configuration verification engine for the Self-Hosted DevOps Stack Builder.
 *
 * Validates user selections and explicitly describes the security, reliability,
 * compatibility, and operational error modes that may occur with each setting.
 */

import { estimateSizeMb, normalizeConfig } from './generator.js';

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
  const isCloudVm = target === 'aws' || target === 'azure';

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
      refUrl: 'https://docs.docker.com/build/building/best-practices/#apt-get'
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
      refUrl: 'https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html#rule-2-set-a-user'
    });
  }

  // 3. AWS public IP / disabled IMDSv2 & VPC Flow Logs
  if (target === 'aws' && !cfg.infra.privateNetwork) {
    findings.push({
      id: 'NET-001',
      severity: 'error',
      title: 'Public IP exposure & IMDSv2/Flow Logs disabled (AWS)',
      errorMode: 'Assigns public IPs to runner EC2 instances, disables IMDSv2 (exposing instance IAM role credentials to SSRF attacks), and disables VPC Flow Logs (removing network audit visibility during incidents).',
      remediation: 'Enable "Hardened private network" and route outbound runner traffic through a NAT Gateway or VPC Endpoints.',
      fixAction: 'enablePrivateNetwork',
      fixLabel: 'Harden network',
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
      refUrl: 'https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners/autoscaling-with-self-hosted-runners#using-ephemeral-runners-for-autoscaling'
    });
  }

  // 5. Docker CLI socket attack surface
  if (cfg.components.includes('docker-cli')) {
    findings.push({
      id: 'SEC-003',
      severity: 'warning',
      title: 'Docker CLI with /var/run/docker.sock exposure risk',
      errorMode: 'Mounting the host Docker socket grants root-equivalent host access—any pipeline job can escape the container (e.g. `docker run -v /:/host`).',
      remediation: 'Run only on isolated ephemeral VMs, or replace Docker CLI with rootless Podman & Buildah.',
      refUrl: 'https://docs.docker.com/engine/security/#docker-daemon-attack-surface'
    });
  }

  // 6. Floating unpinned tool versions (only applies when building custom layers)
  if (cfg.imageSource === 'custom' && !cfg.pinVersions) {
    findings.push({
      id: 'SEC-004',
      severity: 'warning',
      title: 'Floating "latest" tool downloads during Docker build',
      errorMode: 'Without ARG version pins, rebuilding the Dockerfile later pulls unreviewed upstream releases—breaking builds on major CLI changes or exposing builds to supply-chain drift.',
      remediation: 'Enable "Pin tool versions via Dockerfile ARGs" for deterministic, auditable builds.',
      fixAction: 'enablePinVersions',
      fixLabel: 'Pin versions',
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
      errorMode: 'When ephemeral or Spot instances terminate, local runner logs are lost permanently—preventing incident forensics and failing SOC2/ISO27001 audit retention.',
      remediation: 'Enable "Centralized logging" to stream logs to CloudWatch Logs or Azure Log Analytics.',
      fixAction: 'enableLogging',
      fixLabel: 'Enable logging',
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
      refUrl: 'https://docs.gitlab.com/runner/configuration/autoscale/#distributed-runners-caching'
    });
  }

  // 10b. Kubernetes privileged DinD sidecar warning
  if (target === 'kubernetes' && cfg.infra.k8s.containerMode === 'dind') {
    findings.push({
      id: 'K8S-001',
      severity: 'warning',
      title: 'Kubernetes DinD requires privileged containers',
      errorMode: 'Docker-in-Docker sidecars require `privileged: true`, which violates Kubernetes Pod Security Standards (Restricted/Baseline) and widens container-escape blast radius on shared cluster nodes.',
      remediation: 'Use "Kubernetes / Rootless" container mode (or Kaniko/Buildah), or isolate DinD pods onto dedicated tainted CI nodes.',
      fixAction: 'setK8sModeKubernetes',
      fixLabel: 'Switch to K8s/Rootless mode',
      refUrl: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/'
    });
  }

  // 10c. Kubernetes KEDA Azure DevOps should use ephemeral single-job mode
  if (target === 'kubernetes' && cfg.runner === 'azure-devops-agent' && !cfg.ephemeral) {
    findings.push({
      id: 'K8S-002',
      severity: 'warning',
      title: 'KEDA ScaledJob requires ephemeral (--once) agent mode',
      errorMode: 'KEDA ScaledJob creates one Kubernetes Job per queued pipeline run. If the agent does not exit after a single job (`--once`), pods linger indefinitely and prevent scale-to-zero.',
      remediation: 'Enable "Ephemeral / single-job mode" so every KEDA-spawned agent pod exits cleanly after one job.',
      fixAction: 'enableEphemeral',
      fixLabel: 'Enable ephemeral',
      refUrl: 'https://keda.sh/docs/latest/scalers/azure-pipelines/'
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
      remediation: 'Push to GHCR/ECR/ACR with `docker buildx build --push` or commit the generated CI Pipeline.',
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
