/**
 * Catalog of runners, base images, architectures, presets, security options,
 * and modular DevOps components for the Self-Hosted DevOps Custom Image Builder.
 *
 * Every option includes a `bestPractice` reference anchoring it to documented
 * vendor, CIS, NIST, or OWASP guidance surfaced in UI tooltips.
 */

export const REPO_OWNER = 'fok666';
export const REPO_NAME = 'selfhosted-devops';

export const RUNNERS = {
  'github-runner': {
    id: 'github-runner',
    name: 'GitHub Actions Runner',
    shortName: 'GitHub Actions',
    badge: 'GH',
    description: 'Official actions/runner with ephemeral support and graceful SIGTERM deregistration.',
    defaultImageName: 'github-runner',
    siblingRepo: {
      name: 'github-selfhosted-runner',
      url: 'https://github.com/fok666/github-selfhosted-runner',
      ghcrImage: 'ghcr.io/fok666/github-selfhosted-runner',
      dockerHubImage: 'fok666/github-runner',
      tagPrefix: 'latest-',
      profiles: ['minimal', 'k8s', 'iac', 'iac-pwsh', 'full'],
      rawBaseUrl: 'https://raw.githubusercontent.com/fok666/github-selfhosted-runner/main'
    },
    vendorImage: {
      ref: 'ghcr.io/actions/actions-runner:latest',
      label: 'Official GitHub Actions Runner (ghcr.io/actions/actions-runner)',
      note: 'Maintained by GitHub for Actions Runner Controller (ARC) and containerized runners.',
      isPrebuilt: true,
      docsUrl: 'https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners-with-actions-runner-controller/about-actions-runner-controller'
    },
    workDir: '/_work',
    homeDir: '/home/runner',
    user: 'runner',
    envVars: [
      { key: 'GITHUB_URL', example: 'https://github.com/org/repo', required: true, desc: 'Repository or organization URL' },
      { key: 'GITHUB_TOKEN', example: 'YOUR_REGISTRATION_TOKEN', required: true, desc: 'Runner registration token or PAT' },
      { key: 'RUNNER_NAME', example: 'custom-runner-1', required: false, desc: 'Display name in GitHub' },
      { key: 'RUNNER_LABELS', example: 'self-hosted,linux,custom', required: false, desc: 'Comma-separated labels' },
      { key: 'RUNNER_WORK_DIRECTORY', example: '/_work', required: false, desc: 'Working directory inside container' }
    ],
    terraformModule: 'aws/github-runner or azure/github-runner',
    terraformVar: 'docker_image',
    sizeMb: 210,
    bestPractice: {
      standard: 'GitHub Actions Hardening',
      summary: 'Use self-hosted runners only on private repos (or isolated ephemeral VMs) and deregister cleanly on SIGTERM so stale runners cannot be hijacked.',
      refLabel: 'GitHub Docs - Hardening for Self-Hosted Runners',
      refUrl: 'https://docs.github.com/en/actions/security-for-github-actions/security-guides/security-hardening-for-github-actions#hardening-for-self-hosted-runners'
    }
  },
  'gitlab-runner': {
    id: 'gitlab-runner',
    name: 'GitLab Runner',
    shortName: 'GitLab Runner',
    badge: 'GL',
    description: 'Official gitlab-runner binary with non-interactive registration and automatic unregister on stop.',
    defaultImageName: 'gitlab-runner',
    siblingRepo: {
      name: 'gitlab-selfhosted-runner',
      url: 'https://github.com/fok666/gitlab-selfhosted-runner',
      ghcrImage: 'ghcr.io/fok666/gitlab-selfhosted-runner',
      dockerHubImage: 'fok666/gitlab-runner',
      tagPrefix: 'latest-',
      profiles: ['minimal', 'k8s', 'iac', 'iac-pwsh', 'full'],
      rawBaseUrl: 'https://raw.githubusercontent.com/fok666/gitlab-selfhosted-runner/main'
    },
    vendorImage: {
      ref: 'gitlab/gitlab-runner:alpine',
      label: 'Official GitLab Runner (gitlab/gitlab-runner:alpine)',
      note: 'Official lightweight Alpine image maintained by GitLab; standard for Docker and Kubernetes Helm deployments.',
      isPrebuilt: true,
      docsUrl: 'https://docs.gitlab.com/runner/install/docker.html'
    },
    workDir: '/builds',
    homeDir: '/home/runner',
    user: 'runner',
    envVars: [
      { key: 'GITLAB_URL', example: 'https://gitlab.com', required: true, desc: 'GitLab instance URL' },
      { key: 'GITLAB_TOKEN', example: 'YOUR_RUNNER_TOKEN', required: true, desc: 'Runner authentication/registration token' },
      { key: 'RUNNER_TAGS', example: 'self-hosted,docker,custom', required: false, desc: 'Comma-separated runner tags' },
      { key: 'RUNNER_NAME', example: 'custom-gitlab-runner', required: false, desc: 'Runner description' }
    ],
    terraformModule: 'aws/gitlab-runner or azure/gitlab-runner',
    terraformVar: 'docker_image',
    sizeMb: 120,
    bestPractice: {
      standard: 'GitLab Runner Security',
      summary: 'Use runner authentication tokens, isolate untrusted jobs from the shell executor, and automatically unregister runners on container termination.',
      refLabel: 'GitLab Docs - GitLab Runner Security',
      refUrl: 'https://docs.gitlab.com/runner/security/'
    }
  },
  'azure-devops-agent': {
    id: 'azure-devops-agent',
    name: 'Azure DevOps Agent',
    shortName: 'Azure DevOps',
    badge: 'AzDO',
    description: 'Official Microsoft Pipelines Agent with unattended config, pool binding, and clean shutdown.',
    defaultImageName: 'azure-devops-agent',
    siblingRepo: {
      name: 'azure-devops-agent',
      url: 'https://github.com/fok666/azure-devops-agent',
      ghcrImage: 'ghcr.io/fok666/azure-devops-agent',
      dockerHubImage: 'fok666/azure-devops-agent',
      tagPrefix: 'latest-',
      profiles: ['minimal', 'k8s', 'iac', 'iac-pwsh', 'full'],
      rawBaseUrl: 'https://raw.githubusercontent.com/fok666/azure-devops-agent/main'
    },
    vendorImage: {
      ref: 'mcr.microsoft.com/dotnet/runtime-deps:8.0',
      label: 'Official Microsoft Agent Pattern (ubuntu/MCR base)',
      note: 'Microsoft does not publish a prebuilt public agent image; this uses the official Microsoft Pipelines Agent Dockerfile & start.sh pattern.',
      isPrebuilt: false,
      docsUrl: 'https://learn.microsoft.com/en-us/azure/devops/pipelines/agents/docker'
    },
    workDir: '/_work',
    homeDir: '/azp',
    user: 'runner',
    envVars: [
      { key: 'AZP_URL', example: 'https://dev.azure.com/your-org', required: true, desc: 'Azure DevOps organization URL' },
      { key: 'AZP_TOKEN', example: 'YOUR_AZDO_PAT', required: true, desc: 'PAT with Agent Pools (read, manage) scope' },
      { key: 'AZP_POOL', example: 'Default', required: false, desc: 'Target agent pool name' },
      { key: 'AZP_AGENT_NAME', example: 'custom-azp-agent', required: false, desc: 'Agent name' },
      { key: 'AZP_WORK', example: '/_work', required: false, desc: 'Agent work directory' }
    ],
    terraformModule: 'aws/azure-devops-agent or azure/azure-devops-agent',
    terraformVar: 'docker_image',
    sizeMb: 230,
    bestPractice: {
      standard: 'Azure Pipelines Agent Security',
      summary: 'Scope the registration PAT strictly to Agent Pools (read, manage), remove the agent on shutdown, and avoid persisting tokens inside image layers.',
      refLabel: 'Microsoft Learn - Run a Self-Hosted Agent in Docker',
      refUrl: 'https://learn.microsoft.com/en-us/azure/devops/pipelines/agents/docker'
    }
  }
};

export const BASE_IMAGES = {
  'ubuntu:26.04': {
    id: 'ubuntu:26.04',
    label: 'Ubuntu 26.04 LTS (Resolute)',
    note: 'Newest LTS - matches project VM host defaults, supported until 2031',
    sizeMb: 185,
    bestPractice: {
      standard: 'CIS Docker Benchmark 4.2 / LTS Parity',
      summary: 'Matches the repository’s Ubuntu 26.04 LTS host VM default for kernel/glibc parity and longest security maintenance window.',
      refLabel: 'Ubuntu - Release & LTS Support Cycle',
      refUrl: 'https://ubuntu.com/about/release-cycle'
    }
  },
  'ubuntu:24.04': {
    id: 'ubuntu:24.04',
    label: 'Ubuntu 24.04 LTS (Noble)',
    note: 'Recommended container base - Ubuntu 24.04 LTS, supported until 2029',
    sizeMb: 180,
    bestPractice: {
      standard: 'CIS Docker Benchmark 4.2 / LTS Lifecycle',
      summary: 'Use a trusted, actively maintained LTS official base image (supported through 2029) and rebuild regularly to pick up upstream CVE patches.',
      refLabel: 'Docker Docs - Choose the Right Base Image',
      refUrl: 'https://docs.docker.com/build/building/best-practices/#choose-the-right-base-image'
    }
  },
  'ubuntu:22.04': {
    id: 'ubuntu:22.04',
    label: 'Ubuntu 22.04 LTS (Jammy)',
    note: 'Broad compatibility with legacy toolchains',
    sizeMb: 175,
    bestPractice: {
      standard: 'Ubuntu LTS Support Policy',
      summary: 'Standard security maintenance runs until April 2027; use when legacy build toolchains require Jammy libraries, and plan migration to 24.04 LTS.',
      refLabel: 'Ubuntu - Release & LTS Support Cycle',
      refUrl: 'https://ubuntu.com/about/release-cycle'
    }
  },
  'debian:bookworm-slim': {
    id: 'debian:bookworm-slim',
    label: 'Debian 12 (Bookworm Slim)',
    note: 'Lighter base footprint (~75MB before base packages)',
    sizeMb: 130,
    bestPractice: {
      standard: 'OWASP Docker Security / Minimal Base',
      summary: 'Slim official images strip unnecessary OS packages, shrinking the attack surface, CVE count, and container pull times.',
      refLabel: 'OWASP - Docker Security Cheat Sheet',
      refUrl: 'https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html'
    }
  }
};

export const PLATFORMS = [
  {
    id: 'linux/amd64',
    label: 'linux/amd64 (x86-64)',
    desc: 'Standard Intel/AMD - AWS EC2, Azure D-series, GitHub hosted runners',
    bestPractice: {
      standard: 'Docker Buildx Multi-Platform',
      summary: 'Uses BuildKit TARGETARCH so the same Dockerfile builds deterministically for x86-64 without hardcoded architecture strings.',
      refLabel: 'Docker Docs - Multi-Platform Builds',
      refUrl: 'https://docs.docker.com/build/building/multi-platform/'
    }
  },
  {
    id: 'linux/arm64',
    label: 'linux/arm64 (ARM64)',
    desc: 'AWS Graviton2/3, Azure Ampere Altra, Apple Silicon (up to 40-50% cheaper)',
    bestPractice: {
      standard: 'AWS Well-Architected Cost & Sustainability',
      summary: 'Running CI workloads on ARM64 (Graviton / Ampere) delivers up to 40–50% better price-performance and lower energy consumption.',
      refLabel: 'AWS Well-Architected - Select Compute Resources',
      refUrl: 'https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/cost_select_resource_type_size_and_num_resources.html'
    }
  }
];

export const COMPONENT_CATEGORIES = [
  { id: 'containers', name: 'Containers & Runtime' },
  { id: 'security', name: 'DevSecOps & Security' },
  { id: 'cloud', name: 'Cloud CLIs' },
  { id: 'iac', name: 'Infrastructure as Code' },
  { id: 'kubernetes', name: 'Kubernetes & GitOps' },
  { id: 'shell', name: 'PowerShell & Automation' },
  { id: 'utilities', name: 'Utilities & Linters' },
  { id: 'languages', name: 'Language Runtimes' }
];

export const COMPONENTS = {
  'docker-cli': {
    id: 'docker-cli',
    name: 'Docker CLI + Buildx + Compose',
    category: 'containers',
    sizeMb: 140,
    desc: 'Docker client, buildx, and compose plugin for DinD or mounted /var/run/docker.sock.',
    bestPractice: {
      standard: 'Docker Engine Security',
      summary: 'Installed via Docker’s GPG-signed APT repository. Note: mounting /var/run/docker.sock grants host root-equivalent access; prefer isolated ephemeral VMs or rootless DinD.',
      refLabel: 'Docker Docs - Docker Daemon Attack Surface',
      refUrl: 'https://docs.docker.com/engine/security/#docker-daemon-attack-surface'
    },
    dockerfile: `# Docker CLI, Buildx, and Compose plugin
RUN install -m 0755 -d /etc/apt/keyrings \\
    && . /etc/os-release \\
    && curl -fsSL "https://download.docker.com/linux/\${ID}/gpg" -o /etc/apt/keyrings/docker.asc \\
    && chmod a+r /etc/apt/keyrings/docker.asc \\
    && echo "deb [arch=\${TARGETARCH} signed-by=/etc/apt/keyrings/docker.asc] https://download.docker.com/linux/\${ID} \${VERSION_CODENAME} stable" > /etc/apt/sources.list.d/docker.list \\
    && apt-get update \\
    && apt-get install -y --no-install-recommends docker-ce-cli docker-buildx-plugin docker-compose-plugin \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'podman': {
    id: 'podman',
    name: 'Podman & Buildah',
    category: 'containers',
    sizeMb: 165,
    desc: 'Daemonless OCI container engine and image builder.',
    bestPractice: {
      standard: 'Rootless OCI Builds',
      summary: 'Daemonless, rootless container builds avoid exposing a privileged Docker socket, reducing container-escape blast radius in CI.',
      refLabel: 'Podman Docs - Rootless Mode',
      refUrl: 'https://docs.podman.io/en/latest/markdown/podman.1.html#rootless-mode'
    },
    dockerfile: `# Podman & Buildah
RUN apt-get update \\
    && apt-get install -y --no-install-recommends podman buildah skopeo \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'azure-cli': {
    id: 'azure-cli',
    name: 'Azure CLI (az)',
    category: 'cloud',
    sizeMb: 420,
    desc: 'Microsoft Azure command-line interface.',
    bestPractice: {
      standard: 'Azure Workload Identity / Managed Identity',
      summary: 'Authenticate `az` in CI via Managed Identity or OIDC Workload Identity Federation instead of long-lived service principal secrets.',
      refLabel: 'Microsoft Learn - Install Azure CLI on Linux',
      refUrl: 'https://learn.microsoft.com/en-us/cli/azure/install-azure-cli-linux'
    },
    dockerfile: `# Azure CLI
RUN curl -fsSL https://aka.ms/InstallAzureCLIDeb | bash \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'aws-cli': {
    id: 'aws-cli',
    name: 'AWS CLI v2',
    category: 'cloud',
    sizeMb: 240,
    versionPin: { arg: 'AWS_CLI_VERSION', default: '2.24.0' },
    desc: 'Official AWS CLI v2 (multi-arch: x86_64 & aarch64).',
    bestPractice: {
      standard: 'AWS IAM Temporary Credentials',
      summary: 'Official multi-arch v2 bundle; pair with EC2 IAM instance profiles (IMDSv2) or OIDC AssumeRole instead of static IAM access keys.',
      refLabel: 'AWS Docs - Install or Update AWS CLI v2',
      refUrl: 'https://docs.aws.amazon.com/cli/latest/userguide/getting-started-install.html'
    },
    dockerfile: `# AWS CLI v2
RUN ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "aarch64" || echo "x86_64") \\
    && curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-\${ARCH}\${AWS_CLI_VERSION:+-\${AWS_CLI_VERSION}}.zip" -o /tmp/awscliv2.zip \\
    && unzip -q /tmp/awscliv2.zip -d /tmp \\
    && /tmp/aws/install \\
    && rm -rf /tmp/aws /tmp/awscliv2.zip`
  },
  'gcloud-cli': {
    id: 'gcloud-cli',
    name: 'Google Cloud CLI (gcloud)',
    category: 'cloud',
    sizeMb: 480,
    desc: 'Google Cloud SDK for GCP deployments and Artifact Registry.',
    bestPractice: {
      standard: 'GCP Signed APT & Workload Identity',
      summary: 'Installed via Google’s signed APT keyring; use Workload Identity Federation in pipelines rather than exported JSON service account keys.',
      refLabel: 'Google Cloud Docs - Install the gcloud CLI',
      refUrl: 'https://cloud.google.com/sdk/docs/install#deb'
    },
    dockerfile: `# Google Cloud CLI
RUN curl -fsSL https://packages.cloud.google.com/apt/doc/apt-key.gpg | gpg --dearmor -o /usr/share/keyrings/cloud.google.gpg \\
    && echo "deb [arch=\${TARGETARCH} signed-by=/usr/share/keyrings/cloud.google.gpg] https://packages.cloud.google.com/apt cloud-sdk main" > /etc/apt/sources.list.d/google-cloud-sdk.list \\
    && apt-get update \\
    && apt-get install -y --no-install-recommends google-cloud-cli \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'gh-cli': {
    id: 'gh-cli',
    name: 'GitHub CLI (gh)',
    category: 'cloud',
    sizeMb: 45,
    desc: 'Interact with GitHub PRs, releases, and workflows from jobs.',
    bestPractice: {
      standard: 'Least-Privilege GITHUB_TOKEN',
      summary: 'Installed from GitHub’s signed APT keyring; always grant explicit minimal `permissions:` blocks to GITHUB_TOKEN in workflows.',
      refLabel: 'GitHub CLI - Linux Installation & Docs',
      refUrl: 'https://github.com/cli/cli/blob/trunk/docs/install_linux.md'
    },
    dockerfile: `# GitHub CLI
RUN curl -fsSL https://cli.github.com/packages/githubcli-archive-keyring.gpg | dd of=/usr/share/keyrings/githubcli-archive-keyring.gpg \\
    && chmod go+r /usr/share/keyrings/githubcli-archive-keyring.gpg \\
    && echo "deb [arch=\${TARGETARCH} signed-by=/usr/share/keyrings/githubcli-archive-keyring.gpg] https://cli.github.com/packages stable main" > /etc/apt/sources.list.d/github-cli.list \\
    && apt-get update \\
    && apt-get install -y --no-install-recommends gh \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'terraform': {
    id: 'terraform',
    name: 'Terraform',
    category: 'iac',
    sizeMb: 95,
    versionPin: { arg: 'TERRAFORM_VERSION', default: '1.11.4' },
    desc: 'HashiCorp Terraform CLI from official apt repository.',
    bestPractice: {
      standard: 'HashiCorp Signed APT & Automation',
      summary: 'Installed from HashiCorp’s GPG-signed APT repository; use remote state locking, `-input=false`, and separate plan/apply stages in CI.',
      refLabel: 'HashiCorp Developer - Install Terraform',
      refUrl: 'https://developer.hashicorp.com/terraform/install'
    },
    dockerfile: `# HashiCorp Terraform
RUN curl -fsSL https://apt.releases.hashicorp.com/gpg | gpg --dearmor -o /usr/share/keyrings/hashicorp-archive-keyring.gpg \\
    && . /etc/os-release \\
    && echo "deb [arch=\${TARGETARCH} signed-by=/usr/share/keyrings/hashicorp-archive-keyring.gpg] https://apt.releases.hashicorp.com \${VERSION_CODENAME} main" > /etc/apt/sources.list.d/hashicorp.list \\
    && apt-get update \\
    && apt-get install -y --no-install-recommends "terraform\${TERRAFORM_VERSION:+=\${TERRAFORM_VERSION}*}" \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'opentofu': {
    id: 'opentofu',
    name: 'OpenTofu',
    category: 'iac',
    sizeMb: 90,
    desc: 'Open-source Terraform-compatible IaC engine.',
    bestPractice: {
      standard: 'OpenTofu Official Deb Repository',
      summary: 'Uses the official `--install-method deb` repository setup; supports client-side state encryption for sensitive IaC state files.',
      refLabel: 'OpenTofu Docs - Installing via Deb',
      refUrl: 'https://opentofu.org/docs/intro/install/deb/'
    },
    dockerfile: `# OpenTofu
RUN curl -fsSL https://get.opentofu.org/install-opentofu.sh -o /tmp/install-opentofu.sh \\
    && chmod +x /tmp/install-opentofu.sh \\
    && /tmp/install-opentofu.sh --install-method deb \\
    && rm -f /tmp/install-opentofu.sh \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'terraspace': {
    id: 'terraspace',
    name: 'Terraspace',
    category: 'iac',
    sizeMb: 180,
    desc: 'Ruby-based Terraform/OpenTofu framework.',
    bestPractice: {
      standard: 'Minimal Build Tool Cleanup',
      summary: 'Purges `build-essential` and skips gem documentation in the same RUN layer so compilers do not remain in the final runner image.',
      refLabel: 'Terraspace Docs - Installation',
      refUrl: 'https://terraspace.cloud/docs/install/'
    },
    dockerfile: `# Terraspace (Ruby + gem)
RUN apt-get update \\
    && apt-get install -y --no-install-recommends ruby-full build-essential \\
    && gem install --no-document terraspace \\
    && apt-get purge -y --auto-remove build-essential \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'terragrunt': {
    id: 'terragrunt',
    name: 'Terragrunt',
    category: 'iac',
    sizeMb: 70,
    versionPin: { arg: 'TERRAGRUNT_VERSION', default: 'v1.2.4' },
    desc: 'DRY wrapper for Terraform/OpenTofu configurations.',
    bestPractice: {
      standard: 'DRY Multi-Environment IaC',
      summary: 'Centralizes remote state and provider configuration across environments to prevent configuration drift in CI/CD.',
      refLabel: 'Terragrunt Docs - Installation',
      refUrl: 'https://terragrunt.gruntwork.io/docs/getting-started/install/'
    },
    dockerfile: `# Terragrunt
RUN TG_VERSION="\${TERRAGRUNT_VERSION:-\$(curl -fsSL https://api.github.com/repos/gruntwork-io/terragrunt/releases/latest | jq -r '.tag_name')}" \\
    && curl -fsSL "https://github.com/gruntwork-io/terragrunt/releases/download/\${TG_VERSION}/terragrunt_linux_\${TARGETARCH}" -o /usr/local/bin/terragrunt \\
    && chmod +x /usr/local/bin/terragrunt`
  },
  'ansible': {
    id: 'ansible',
    name: 'Ansible',
    category: 'iac',
    sizeMb: 210,
    desc: 'Agentless configuration management and automation.',
    bestPractice: {
      standard: 'Agentless Configuration & Vault',
      summary: 'Installed via distro APT with `--no-install-recommends`; encrypt inventory secrets with Ansible Vault or an external secrets manager.',
      refLabel: 'Ansible Docs - Tips & Best Practices',
      refUrl: 'https://docs.ansible.com/ansible/latest/tips_tricks/ansible_tips_tricks.html'
    },
    dockerfile: `# Ansible
RUN apt-get update \\
    && apt-get install -y --no-install-recommends ansible \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'kubectl': {
    id: 'kubectl',
    name: 'kubectl',
    category: 'kubernetes',
    sizeMb: 55,
    versionPin: { arg: 'KUBECTL_VERSION', default: 'v1.38.0' },
    desc: 'Kubernetes command-line tool (latest stable).',
    bestPractice: {
      standard: 'Kubernetes Official Release & RBAC',
      summary: 'Downloads the official `dl.k8s.io` binary for `TARGETARCH`; authenticate with short-lived OIDC/RBAC-scoped credentials rather than cluster-admin kubeconfigs.',
      refLabel: 'Kubernetes Docs - Install kubectl on Linux',
      refUrl: 'https://kubernetes.io/docs/tasks/tools/install-kubectl-linux/'
    },
    dockerfile: `# kubectl
RUN KUBECTL_VER="\${KUBECTL_VERSION:-\$(curl -fsSL https://dl.k8s.io/release/stable.txt)}" \\
    && curl -fsSL "https://dl.k8s.io/release/\${KUBECTL_VER}/bin/linux/\${TARGETARCH}/kubectl" -o /usr/local/bin/kubectl \\
    && chmod +x /usr/local/bin/kubectl`
  },
  'helm': {
    id: 'helm',
    name: 'Helm',
    category: 'kubernetes',
    sizeMb: 55,
    versionPin: { arg: 'HELM_VERSION', default: 'v3.17.3' },
    desc: 'Kubernetes package manager (v3).',
    bestPractice: {
      standard: 'Helm v3 Provenance & Pinning',
      summary: 'Helm v3 removes Tiller for native Kubernetes RBAC enforcement; pin chart versions and verify provenance/digests in CI pipelines.',
      refLabel: 'Helm Docs - Provenance & Integrity',
      refUrl: 'https://helm.sh/docs/topics/provenance/'
    },
    dockerfile: `# Helm
RUN curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | DESIRED_VERSION="\${HELM_VERSION:-}" bash`
  },
  'kustomize': {
    id: 'kustomize',
    name: 'Kustomize',
    category: 'kubernetes',
    sizeMb: 35,
    versionPin: { arg: 'KUSTOMIZE_VERSION', default: '5.6.0' },
    desc: 'Kubernetes native configuration customization.',
    bestPractice: {
      standard: 'Declarative Kubernetes Overlays',
      summary: 'Template-free YAML overlays make manifest diffs auditable in Git reviews before applying to clusters.',
      refLabel: 'Kubernetes Docs - Managing Objects with Kustomize',
      refUrl: 'https://kubernetes.io/docs/tasks/manage-kubernetes-objects/kustomization/'
    },
    dockerfile: `# Kustomize
RUN if [ -n "\${KUSTOMIZE_VERSION:-}" ]; then \\
      curl -fsSL https://raw.githubusercontent.com/kubernetes-sigs/kustomize/master/hack/install_kustomize.sh | bash -s -- "\${KUSTOMIZE_VERSION#v}" /usr/local/bin; \\
    else \\
      curl -fsSL https://raw.githubusercontent.com/kubernetes-sigs/kustomize/master/hack/install_kustomize.sh | bash -s -- /usr/local/bin; \\
    fi`
  },
  'kubelogin': {
    id: 'kubelogin',
    name: 'kubelogin (AKS AAD)',
    category: 'kubernetes',
    sizeMb: 40,
    versionPin: { arg: 'KUBELOGIN_VERSION', default: 'v0.2.8' },
    desc: 'Azure Kubernetes Service Entra ID / AAD credential plugin.',
    bestPractice: {
      standard: 'AKS Entra ID & Non-Interactive Auth',
      summary: 'Enables Azure Entra ID / Workload Identity authentication to AKS so pipelines never need static cluster-admin credentials.',
      refLabel: 'Microsoft Learn - AKS-Managed Entra ID',
      refUrl: 'https://learn.microsoft.com/en-us/azure/aks/managed-aad'
    },
    dockerfile: `# kubelogin
RUN KUBELOGIN_VER="\${KUBELOGIN_VERSION:-\$(curl -fsSL https://api.github.com/repos/Azure/kubelogin/releases/latest | jq -r '.tag_name')}" \\
    && curl -fsSL "https://github.com/Azure/kubelogin/releases/download/\${KUBELOGIN_VER}/kubelogin-linux-\${TARGETARCH}.zip" -o /tmp/kubelogin.zip \\
    && unzip -q /tmp/kubelogin.zip -d /tmp/kubelogin \\
    && mv "/tmp/kubelogin/bin/linux_\${TARGETARCH}/kubelogin" /usr/local/bin/kubelogin \\
    && chmod +x /usr/local/bin/kubelogin \\
    && rm -rf /tmp/kubelogin /tmp/kubelogin.zip`
  },
  'argocd': {
    id: 'argocd',
    name: 'Argo CD CLI',
    category: 'kubernetes',
    sizeMb: 120,
    versionPin: { arg: 'ARGOCD_VERSION', default: 'v2.14.11' },
    desc: 'GitOps continuous delivery CLI for Kubernetes.',
    bestPractice: {
      standard: 'CNCF GitOps Delivery',
      summary: 'Decouples CI from cluster credentials by letting Argo CD pull signed Git state; use project-scoped API tokens with minimal RBAC.',
      refLabel: 'Argo CD Docs - Security Considerations',
      refUrl: 'https://argo-cd.readthedocs.io/en/stable/operator-manual/security/'
    },
    dockerfile: `# Argo CD CLI
RUN ARGOCD_VER="\${ARGOCD_VERSION:-\$(curl -fsSL https://api.github.com/repos/argoproj/argo-cd/releases/latest | jq -r '.tag_name')}" \\
    && curl -fsSL "https://github.com/argoproj/argo-cd/releases/download/\${ARGOCD_VER}/argocd-linux-\${TARGETARCH}" -o /usr/local/bin/argocd \\
    && chmod +x /usr/local/bin/argocd`
  },
  'flux': {
    id: 'flux',
    name: 'Flux CLI',
    category: 'kubernetes',
    sizeMb: 45,
    versionPin: { arg: 'FLUX_VERSION', default: '2.5.1' },
    desc: 'GitOps toolkit CLI for Kubernetes.',
    bestPractice: {
      standard: 'CNCF Flux GitOps Security',
      summary: 'Supports pull-based reconciliation, GPG/Cosign artifact verification, and multi-tenant RBAC isolation for Kubernetes clusters.',
      refLabel: 'Flux Docs - Security Best Practices',
      refUrl: 'https://fluxcd.io/flux/security/'
    },
    dockerfile: `# Flux CLI
RUN curl -fsSL https://fluxcd.io/install.sh | FLUX_VERSION="\${FLUX_VERSION:-}" bash`
  },
  'powershell': {
    id: 'powershell',
    name: 'PowerShell (pwsh)',
    category: 'shell',
    sizeMb: 220,
    versionPin: { arg: 'POWERSHELL_VERSION', default: '7.5.1' },
    desc: 'Cross-platform PowerShell 7 (multi-arch: x64 & arm64).',
    bestPractice: {
      standard: 'Cross-Platform PowerShell 7',
      summary: 'Installed from official multi-arch GitHub release tarballs with libicu for .NET globalization; run CI scripts with `-NoLogo -NoProfile`.',
      refLabel: 'Microsoft Learn - Install PowerShell on Linux',
      refUrl: 'https://learn.microsoft.com/en-us/powershell/scripting/install/installing-powershell-on-linux'
    },
    dockerfile: `# PowerShell 7 (includes libicu for .NET globalization on minimal bases)
RUN apt-get update \\
    && apt-get install -y --no-install-recommends libicu-dev \\
    && rm -rf /var/lib/apt/lists/* \\
    && PWSH_ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "arm64" || echo "x64") \\
    && PWSH_VER="\${POWERSHELL_VERSION:-\$(curl -fsSL https://api.github.com/repos/PowerShell/PowerShell/releases/latest | jq -r '.tag_name | ltrimstr(\"v\")')}" \\
    && PWSH_VER="\${PWSH_VER#v}" \\
    && curl -fsSL "https://github.com/PowerShell/PowerShell/releases/download/v\${PWSH_VER}/powershell-\${PWSH_VER}-linux-\${PWSH_ARCH}.tar.gz" -o /tmp/powershell.tar.gz \\
    && mkdir -p /opt/microsoft/powershell/7 \\
    && tar -xzf /tmp/powershell.tar.gz -C /opt/microsoft/powershell/7 \\
    && chmod +x /opt/microsoft/powershell/7/pwsh \\
    && ln -sf /opt/microsoft/powershell/7/pwsh /usr/local/bin/pwsh \\
    && rm -f /tmp/powershell.tar.gz`
  },
  'az-pwsh': {
    id: 'az-pwsh',
    name: 'Azure PowerShell (Az)',
    category: 'shell',
    sizeMb: 260,
    requires: ['powershell'],
    desc: 'Core Az.Accounts & Az.Resources PowerShell modules (requires PowerShell).',
    bestPractice: {
      standard: 'Modular Az Installation',
      summary: 'Installs only core `Az.Accounts` and `Az.Resources` instead of the monolithic `Az` meta-module, cutting image size and attack surface.',
      refLabel: 'Microsoft Learn - Install Azure PowerShell on Linux',
      refUrl: 'https://learn.microsoft.com/en-us/powershell/azure/install-azps-linux'
    },
    dockerfile: `# Azure PowerShell modules
RUN pwsh -NoLogo -NoProfile -Command "Set-PSRepository -Name PSGallery -InstallationPolicy Trusted; Install-Module -Name Az.Accounts,Az.Resources -Scope AllUsers -Force"`
  },
  'aws-pwsh': {
    id: 'aws-pwsh',
    name: 'AWS Tools for PowerShell',
    category: 'shell',
    sizeMb: 180,
    requires: ['powershell'],
    desc: 'AWS.Tools.Common & AWS.Tools.S3 PowerShell modules (requires PowerShell).',
    bestPractice: {
      standard: 'Modular AWS.Tools Packages',
      summary: 'Uses modular `AWS.Tools.*` packages rather than monolithic `AWSPowerShell.NetCore` as recommended by AWS for containerized CI.',
      refLabel: 'AWS Docs - Install AWS Tools for PowerShell on Linux',
      refUrl: 'https://docs.aws.amazon.com/powershell/latest/userguide/pstools-getting-set-up-linux-mac.html'
    },
    dockerfile: `# AWS Tools for PowerShell
RUN pwsh -NoLogo -NoProfile -Command "Set-PSRepository -Name PSGallery -InstallationPolicy Trusted; Install-Module -Name AWS.Tools.Common,AWS.Tools.S3 -Scope AllUsers -Force"`
  },
  'jq-yq': {
    id: 'jq-yq',
    name: 'jq & yq',
    category: 'utilities',
    sizeMb: 18,
    versionPin: { arg: 'YQ_VERSION', default: 'v4.45.4' },
    desc: 'Lightweight JSON (jq) and YAML (mikefarah/yq) processors.',
    bestPractice: {
      standard: 'Safe Structured Parsing in CI',
      summary: 'Using dedicated JSON/YAML parsers prevents brittle regex/sed text munging and shell injection bugs in pipeline scripts.',
      refLabel: 'mikefarah/yq - Official Documentation',
      refUrl: 'https://mikefarah.gitbook.io/yq/'
    },
    dockerfile: `# yq (jq is included in base utilities)
RUN YQ_VER="\${YQ_VERSION:-\$(curl -fsSL https://api.github.com/repos/mikefarah/yq/releases/latest | jq -r '.tag_name')}" \\
    && curl -fsSL "https://github.com/mikefarah/yq/releases/download/\${YQ_VER}/yq_linux_\${TARGETARCH}" -o /usr/local/bin/yq \\
    && chmod +x /usr/local/bin/yq`
  },
  'trivy': {
    id: 'trivy',
    name: 'Trivy Security Scanner',
    category: 'security',
    sizeMb: 85,
    versionPin: { arg: 'TRIVY_VERSION', default: 'v0.62.1' },
    desc: 'Vulnerability, IaC misconfiguration, and SBOM scanner.',
    bestPractice: {
      standard: 'NIST SSDF / Shift-Left Scanning',
      summary: 'Enables automated CVE, IaC misconfiguration, secret, and SBOM checks inside CI before artifacts reach registries or production.',
      refLabel: 'Aqua Security Trivy - CI/CD Integration',
      refUrl: 'https://trivy.dev/latest/tutorials/integrations/github-actions/'
    },
    dockerfile: `# Trivy security scanner
RUN curl -fsSL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh | sh -s -- -b /usr/local/bin \${TRIVY_VERSION:+v\${TRIVY_VERSION#v}}`
  },
  'gitleaks': {
    id: 'gitleaks',
    name: 'Gitleaks Secret Scanner',
    category: 'security',
    sizeMb: 18,
    versionPin: { arg: 'GITLEAKS_VERSION', default: '8.30.1' },
    desc: 'Fast Git secret and credential leak detection for CI gates.',
    bestPractice: {
      standard: 'OWASP CI/CD-SEC-6 / Secret Hygiene',
      summary: 'Detects hardcoded API keys, tokens, and private keys in commits and PR diffs before credentials reach shared repositories.',
      refLabel: 'Gitleaks - Official Documentation',
      refUrl: 'https://github.com/gitleaks/gitleaks#readme'
    },
    dockerfile: `# Gitleaks secret scanner
RUN GL_ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "arm64" || echo "x64") \\
    && GITLEAKS_VER="\${GITLEAKS_VERSION:-\$(curl -fsSL https://api.github.com/repos/gitleaks/gitleaks/releases/latest | jq -r '.tag_name | ltrimstr(\"v\")')}" \\
    && curl -fsSL "https://github.com/gitleaks/gitleaks/releases/download/v\${GITLEAKS_VER}/gitleaks_\${GITLEAKS_VER}_linux_\${GL_ARCH}.tar.gz" -o /tmp/gitleaks.tar.gz \\
    && tar -xzf /tmp/gitleaks.tar.gz -C /usr/local/bin gitleaks \\
    && chmod +x /usr/local/bin/gitleaks \\
    && rm -f /tmp/gitleaks.tar.gz`
  },
  'cosign': {
    id: 'cosign',
    name: 'Cosign (Sigstore)',
    category: 'security',
    sizeMb: 60,
    versionPin: { arg: 'COSIGN_VERSION', default: 'v3.1.7' },
    desc: 'Keyless OIDC container signing, verification, and attestation.',
    bestPractice: {
      standard: 'SLSA / Sigstore Supply-Chain Integrity',
      summary: 'Signs container images and attestations using ephemeral OIDC identities so deployment clusters can verify artifact provenance.',
      refLabel: 'Sigstore Docs - Signing with Cosign',
      refUrl: 'https://docs.sigstore.dev/signing/quickstart/'
    },
    dockerfile: `# Cosign (Sigstore)
RUN COSIGN_VER="\${COSIGN_VERSION:-\$(curl -fsSL https://api.github.com/repos/sigstore/cosign/releases/latest | jq -r '.tag_name')}" \\
    && curl -fsSL "https://github.com/sigstore/cosign/releases/download/\${COSIGN_VER}/cosign-linux-\${TARGETARCH}" -o /usr/local/bin/cosign \\
    && chmod +x /usr/local/bin/cosign`
  },
  'syft': {
    id: 'syft',
    name: 'Syft SBOM Generator',
    category: 'security',
    sizeMb: 35,
    versionPin: { arg: 'SYFT_VERSION', default: '1.58.0' },
    desc: 'Generate SPDX & CycloneDX Software Bill of Materials (SBOM).',
    bestPractice: {
      standard: 'NTIA / Executive Order 14028 SBOM',
      summary: 'Produces machine-readable SPDX/CycloneDX SBOMs during CI builds to track transitive dependencies and accelerate CVE response.',
      refLabel: 'Anchore Syft - Official Documentation',
      refUrl: 'https://github.com/anchore/syft#readme'
    },
    dockerfile: `# Syft SBOM generator
RUN SYFT_VER="\${SYFT_VERSION:-\$(curl -fsSL https://api.github.com/repos/anchore/syft/releases/latest | jq -r '.tag_name | ltrimstr(\"v\")')}" \\
    && curl -fsSL "https://github.com/anchore/syft/releases/download/v\${SYFT_VER}/syft_\${SYFT_VER}_linux_\${TARGETARCH}.tar.gz" -o /tmp/syft.tar.gz \\
    && tar -xzf /tmp/syft.tar.gz -C /usr/local/bin syft \\
    && chmod +x /usr/local/bin/syft \\
    && rm -f /tmp/syft.tar.gz`
  },
  'checkov': {
    id: 'checkov',
    name: 'Checkov IaC Scanner',
    category: 'security',
    sizeMb: 190,
    requires: ['python'],
    desc: 'Static analysis for Terraform, Kubernetes, Dockerfile, and CloudFormation (requires Python).',
    bestPractice: {
      standard: 'CIS Cloud Benchmarks / Policy-as-Code',
      summary: 'Evaluates Terraform, Kubernetes, and Dockerfiles against 1,000+ CIS and cloud security policies before infrastructure is applied.',
      refLabel: 'Checkov - Official Documentation',
      refUrl: 'https://www.checkov.io/1.Welcome/Quick%20Start.html'
    },
    dockerfile: `# Checkov IaC policy scanner (isolated venv)
RUN python3 -m venv /opt/checkov \\
    && /opt/checkov/bin/pip install --no-cache-dir checkov \\
    && ln -sf /opt/checkov/bin/checkov /usr/local/bin/checkov`
  },
  'hadolint': {
    id: 'hadolint',
    name: 'Hadolint Dockerfile Linter',
    category: 'security',
    sizeMb: 15,
    versionPin: { arg: 'HADOLINT_VERSION', default: 'v2.20.0' },
    desc: 'Haskell Dockerfile linter with ShellCheck integration.',
    bestPractice: {
      standard: 'Docker & ShellCheck Best Practices',
      summary: 'Validates Dockerfiles and inline RUN shell commands against Docker build and ShellCheck best-practice rules in CI.',
      refLabel: 'Hadolint - Official Documentation',
      refUrl: 'https://github.com/hadolint/hadolint#readme'
    },
    dockerfile: `# Hadolint Dockerfile linter
RUN HL_ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "arm64" || echo "x86_64") \\
    && HL_VER="\${HADOLINT_VERSION:-\$(curl -fsSL https://api.github.com/repos/hadolint/hadolint/releases/latest | jq -r '.tag_name')}" \\
    && curl -fsSL "https://github.com/hadolint/hadolint/releases/download/\${HL_VER}/hadolint-linux-\${HL_ARCH}" -o /usr/local/bin/hadolint \\
    && chmod +x /usr/local/bin/hadolint`
  },
  'conftest': {
    id: 'conftest',
    name: 'Conftest (OPA Policy)',
    category: 'security',
    sizeMb: 45,
    versionPin: { arg: 'CONFTEST_VERSION', default: '0.71.1' },
    desc: 'Open Policy Agent (Rego) testing for Terraform, K8s, and Dockerfiles.',
    bestPractice: {
      standard: 'CNCF Open Policy Agent (OPA)',
      summary: 'Enforces custom organizational Rego policies against structured configuration files (Terraform plan JSON, K8s manifests, Dockerfiles).',
      refLabel: 'Conftest - Official Documentation',
      refUrl: 'https://www.conftest.dev/'
    },
    dockerfile: `# Conftest (OPA Rego policy tester)
RUN CF_ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "arm64" || echo "x86_64") \\
    && CF_VER="\${CONFTEST_VERSION:-\$(curl -fsSL https://api.github.com/repos/open-policy-agent/conftest/releases/latest | jq -r '.tag_name | ltrimstr(\"v\")')}" \\
    && curl -fsSL "https://github.com/open-policy-agent/conftest/releases/download/v\${CF_VER}/conftest_\${CF_VER}_Linux_\${CF_ARCH}.tar.gz" -o /tmp/conftest.tar.gz \\
    && tar -xzf /tmp/conftest.tar.gz -C /usr/local/bin conftest \\
    && chmod +x /usr/local/bin/conftest \\
    && rm -f /tmp/conftest.tar.gz`
  },
  'tflint': {
    id: 'tflint',
    name: 'TFLint',
    category: 'utilities',
    sizeMb: 35,
    versionPin: { arg: 'TFLINT_VERSION', default: 'v0.56.0' },
    desc: 'Pluggable Terraform linter.',
    bestPractice: {
      standard: 'IaC Static Analysis Gate',
      summary: 'Catches cloud-provider-specific errors, deprecated syntax, and naming/security violations prior to `terraform plan`.',
      refLabel: 'TFLint - Official Documentation',
      refUrl: 'https://github.com/terraform-linters/tflint#readme'
    },
    dockerfile: `# TFLint
RUN curl -fsSL https://raw.githubusercontent.com/terraform-linters/tflint/master/install_linux.sh | TFLINT_VERSION="\${TFLINT_VERSION:-}" bash`
  },
  'sops-age': {
    id: 'sops-age',
    name: 'SOPS & age',
    category: 'security',
    sizeMb: 35,
    versionPin: { arg: 'SOPS_VERSION', default: 'v3.13.3' },
    desc: 'Encrypted secrets management for GitOps workflows.',
    bestPractice: {
      standard: 'OWASP Secrets Management / GitOps',
      summary: 'Encrypts secret values at rest in Git with modern `age` keys or cloud KMS while keeping YAML/JSON structure diffable.',
      refLabel: 'CNCF SOPS - Official Documentation',
      refUrl: 'https://getsops.io/docs/'
    },
    dockerfile: `# SOPS & age
RUN SOPS_VER="\${SOPS_VERSION:-\$(curl -fsSL https://api.github.com/repos/getsops/sops/releases/latest | jq -r '.tag_name')}" \\
    && curl -fsSL "https://github.com/getsops/sops/releases/download/\${SOPS_VER}/sops-\${SOPS_VER}.linux.\${TARGETARCH}" -o /usr/local/bin/sops \\
    && chmod +x /usr/local/bin/sops \\
    && apt-get update && apt-get install -y --no-install-recommends age && rm -rf /var/lib/apt/lists/*`
  },
  'python': {
    id: 'python',
    name: 'Python 3 + pip + venv',
    category: 'languages',
    sizeMb: 120,
    desc: 'Python 3 runtime with pip and virtual environments.',
    bestPractice: {
      standard: 'PEP 668 / Isolated Virtual Environments',
      summary: 'Includes `python3-venv` with `--no-install-recommends` so CI jobs isolate dependencies in virtualenvs instead of mutating system Python.',
      refLabel: 'Docker Docs - APT Best Practices',
      refUrl: 'https://docs.docker.com/build/building/best-practices/#apt-get'
    },
    dockerfile: `# Python 3 + pip + venv
RUN apt-get update \\
    && apt-get install -y --no-install-recommends python3 python3-pip python3-venv \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'nodejs': {
    id: 'nodejs',
    name: 'Node.js 22 LTS + npm',
    category: 'languages',
    sizeMb: 150,
    desc: 'Node.js 22 LTS runtime from NodeSource.',
    bestPractice: {
      standard: 'Node.js Active LTS Release Line',
      summary: 'Pins to an Active LTS major version (22.x) for predictable security fixes; prefer `npm ci` in pipelines for lockfile-verified installs.',
      refLabel: 'Node.js - Release Schedule & LTS',
      refUrl: 'https://nodejs.org/en/about/previous-releases'
    },
    dockerfile: `# Node.js 22 LTS
RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - \\
    && apt-get install -y --no-install-recommends nodejs \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'golang': {
    id: 'golang',
    name: 'Go (latest stable)',
    category: 'languages',
    sizeMb: 260,
    versionPin: { arg: 'GO_VERSION', default: 'go1.24.3' },
    desc: 'Go compiler and toolchain installed to /usr/local/go.',
    bestPractice: {
      standard: 'Official Go Multi-Arch Tarball',
      summary: 'Installs the official Go distribution matching `TARGETARCH`; pair with `go mod verify` and `govulncheck` in CI.',
      refLabel: 'Go Docs - Download and Install',
      refUrl: 'https://go.dev/doc/install'
    },
    dockerfile: `# Go toolchain
RUN GO_VER="\${GO_VERSION:-\$(curl -fsSL https://go.dev/VERSION?m=text | head -n 1)}" \\
    && curl -fsSL "https://go.dev/dl/\${GO_VER}.linux-\${TARGETARCH}.tar.gz" -o /tmp/go.tar.gz \\
    && tar -C /usr/local -xzf /tmp/go.tar.gz \\
    && rm -f /tmp/go.tar.gz
ENV PATH="/usr/local/go/bin:\${PATH}"`
  },
  'dotnet': {
    id: 'dotnet',
    name: '.NET 8 SDK',
    category: 'languages',
    sizeMb: 420,
    desc: 'Microsoft .NET 8 SDK for C# / F# builds and tests.',
    bestPractice: {
      standard: '.NET Long-Term Support (LTS)',
      summary: 'Targets the official `.NET 8.0` LTS channel with `libicu` for globalization and extended security updates.',
      refLabel: 'Microsoft - .NET Support Policy',
      refUrl: 'https://dotnet.microsoft.com/en-us/platform/support/policy/dotnet-core'
    },
    dockerfile: `# .NET 8 SDK (includes libicu for globalization on minimal bases)
RUN apt-get update \\
    && apt-get install -y --no-install-recommends libicu-dev \\
    && rm -rf /var/lib/apt/lists/* \\
    && curl -fsSL https://dot.net/v1/dotnet-install.sh -o /tmp/dotnet-install.sh \\
    && chmod +x /tmp/dotnet-install.sh \\
    && /tmp/dotnet-install.sh --channel 8.0 --install-dir /usr/local/dotnet \\
    && ln -sf /usr/local/dotnet/dotnet /usr/local/bin/dotnet \\
    && rm -f /tmp/dotnet-install.sh
ENV DOTNET_ROOT="/usr/local/dotnet"`
  }
};

export const PRESETS = {
  minimal: {
    id: 'minimal',
    name: 'Minimal',
    desc: 'Base OS + Git + runner only (~400MB)',
    components: [],
    bestPractice: {
      standard: 'CIS Docker Benchmark 4.3 / Minimal Image',
      summary: 'Installing only essential binaries minimizes image pull time, CVE exposure, and attack surface for lightweight CI jobs.',
      refLabel: 'Docker Docs - Don’t Install Unnecessary Packages',
      refUrl: 'https://docs.docker.com/build/building/best-practices/#dont-install-unnecessary-packages'
    }
  },
  k8s: {
    id: 'k8s',
    name: 'Kubernetes',
    desc: 'Docker CLI + kubectl + helm + kustomize + kubelogin + jq/yq',
    components: ['docker-cli', 'kubectl', 'helm', 'kustomize', 'kubelogin', 'jq-yq'],
    bestPractice: {
      standard: 'Workload-Scoped Runner Pool',
      summary: 'Dedicated Kubernetes deployment profile keeps cluster CLIs isolated to deployment pools rather than general-purpose build runners.',
      refLabel: 'Kubernetes Docs - Security Overview',
      refUrl: 'https://kubernetes.io/docs/concepts/security/overview/'
    }
  },
  iac: {
    id: 'iac',
    name: 'IaC',
    desc: 'Docker CLI + Azure/AWS CLIs + Terraform + OpenTofu + Terraspace + jq/yq',
    components: ['docker-cli', 'azure-cli', 'aws-cli', 'terraform', 'opentofu', 'terraspace', 'jq-yq'],
    bestPractice: {
      standard: 'Terraform in Automation',
      summary: 'Dedicated IaC runner profile separates cloud-provisioning credentials and tooling from application build jobs.',
      refLabel: 'HashiCorp Developer - Running Terraform in Automation',
      refUrl: 'https://developer.hashicorp.com/terraform/tutorials/automation/automate-terraform'
    }
  },
  'iac-pwsh': {
    id: 'iac-pwsh',
    name: 'IaC + PowerShell',
    desc: 'IaC profile plus PowerShell 7 and Az/AWS modules',
    components: ['docker-cli', 'azure-cli', 'aws-cli', 'terraform', 'opentofu', 'terraspace', 'powershell', 'az-pwsh', 'aws-pwsh', 'jq-yq'],
    bestPractice: {
      standard: 'Modular Cloud Automation',
      summary: 'Pairs IaC CLIs with minimal PowerShell Az/AWS modules to avoid bloating runner images with unused cmdlets.',
      refLabel: 'Microsoft Learn - Install Azure PowerShell',
      refUrl: 'https://learn.microsoft.com/en-us/powershell/azure/install-azure-powershell'
    }
  },
  devsecops: {
    id: 'devsecops',
    name: 'DevSecOps',
    desc: 'Security-first CI gates: Trivy + Gitleaks + Cosign + Syft + Checkov + Hadolint + Conftest + SOPS',
    components: [
      'docker-cli', 'trivy', 'gitleaks', 'cosign', 'syft',
      'checkov', 'hadolint', 'conftest', 'sops-age', 'jq-yq'
    ],
    bestPractice: {
      standard: 'NIST SSDF SP 800-218 / SLSA',
      summary: 'Combines secret scanning, IaC/Dockerfile linting, CVE & SBOM generation, and keyless Cosign signing into a dedicated DevSecOps runner.',
      refLabel: 'NIST SP 800-218 - Secure Software Development Framework',
      refUrl: 'https://csrc.nist.gov/pubs/sp/800/218/final'
    }
  },
  full: {
    id: 'full',
    name: 'Full Enterprise',
    desc: 'Complete toolchain matching fok666/*:full',
    components: [
      'docker-cli', 'azure-cli', 'aws-cli', 'gh-cli',
      'terraform', 'opentofu', 'terraspace',
      'kubectl', 'helm', 'kustomize', 'kubelogin',
      'powershell', 'az-pwsh', 'aws-pwsh',
      'jq-yq', 'trivy'
    ],
    bestPractice: {
      standard: 'NIST SP 800-190 / Standardized Baseline',
      summary: 'Provides a single audited enterprise image for polyglot teams; pair with Trivy scanning and scheduled rebuilds to manage larger CVE surface.',
      refLabel: 'NIST SP 800-190 - Application Container Security Guide',
      refUrl: 'https://csrc.nist.gov/pubs/sp/800/190/final'
    }
  }
};

export const SECURITY_OPTIONS = {
  imageTag: {
    standard: 'Immutable Image Tagging',
    summary: 'Avoid mutable `:latest` tags in production Terraform/K8s configs; use versioned or SHA-pinned tags for deterministic rollbacks and supply-chain traceability.',
    refLabel: 'Kubernetes Docs - Container Images Best Practices',
    refUrl: 'https://kubernetes.io/docs/concepts/configuration/overview/#container-images'
  },
  extraAptPackages: {
    standard: 'Docker APT Hygiene & Input Validation',
    summary: 'Uses `--no-install-recommends`, clears `/var/lib/apt/lists/*` in the same layer, and strictly validates Debian package names to prevent shell injection.',
    refLabel: 'Docker Docs - Dockerfile APT Best Practices',
    refUrl: 'https://docs.docker.com/build/building/best-practices/#apt-get'
  },
  nonRoot: {
    standard: 'CIS Docker Benchmark 4.1 / OWASP Rule #2',
    summary: 'Runs the runner process as a dedicated least-privilege non-root user with no passwordless sudo, minimizing blast radius on compromise.',
    refLabel: 'OWASP - Docker Security Cheat Sheet (Rule #2)',
    refUrl: 'https://cheatsheetseries.owasp.org/cheatsheets/Docker_Security_Cheat_Sheet.html#rule-2-set-a-user'
  },
  ephemeral: {
    standard: 'OWASP CI/CD-SEC-1 / Ephemeral Runners',
    summary: 'Configures single-job execution (`--ephemeral` for GitHub, `run-single --max-builds 1` for GitLab, `--once` for Azure DevOps) so each job runs in a fresh container with no cross-job persistence.',
    refLabel: 'GitHub Docs - Using Ephemeral Runners for Autoscaling',
    refUrl: 'https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners/autoscaling-with-self-hosted-runners#using-ephemeral-runners-for-autoscaling'
  },
  pinVersions: {
    standard: 'SLSA Build L2+ / Deterministic Builds',
    summary: 'Emits explicit Dockerfile `ARG` version pins for downloaded binaries so rebuilds are reproducible, auditable, and overrideable via `--build-arg`.',
    refLabel: 'SLSA - Supply-Chain Levels for Software Artifacts',
    refUrl: 'https://slsa.dev/spec/v1.0/threats-overview'
  },
  ciPipeline: {
    standard: 'SLSA Build L2+ / Automated CVE & Signing Gate',
    summary: 'Builds multi-arch images on a weekly patch schedule, fails builds on HIGH/CRITICAL Trivy CVEs, generates an SPDX SBOM with Syft, and signs digests with keyless Cosign OIDC.',
    refLabel: 'Sigstore Cosign - Keyless Signing in CI',
    refUrl: 'https://docs.sigstore.dev/cosign/signing/signing_with_containers/'
  }
};

export const CLOUD_PROVIDERS = {
  aws: {
    id: 'aws',
    name: 'AWS (Auto Scaling Group)',
    shortName: 'AWS',
    badge: 'AWS',
    defaultRegion: 'us-east-1',
    regions: [
      { id: 'us-east-1', label: 'us-east-1 (N. Virginia)' },
      { id: 'us-west-2', label: 'us-west-2 (Oregon)' },
      { id: 'eu-central-1', label: 'eu-central-1 (Frankfurt)' },
      { id: 'eu-west-1', label: 'eu-west-1 (Ireland)' },
      { id: 'ap-southeast-1', label: 'ap-southeast-1 (Singapore)' }
    ],
    instanceMap: {
      minimal: { amd64: 't3.medium', arm64: 't4g.medium' },
      development: { amd64: 't3.medium', arm64: 't4g.medium' },
      production: { amd64: 't3.large', arm64: 't4g.large' },
      'high-performance': { amd64: 'c6i.xlarge', arm64: 'c7g.xlarge' }
    },
    bestPractice: {
      standard: 'AWS Well-Architected Security & Cost',
      summary: 'Uses EC2 Auto Scaling Groups with IMDSv2 enforced, encrypted gp3 EBS volumes, private subnets, and Spot diversification.',
      refLabel: 'AWS Docs - EC2 Spot & Auto Scaling Best Practices',
      refUrl: 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/spot-best-practices.html'
    }
  },
  azure: {
    id: 'azure',
    name: 'Azure (VM Scale Sets)',
    shortName: 'Azure',
    badge: 'AZ',
    defaultRegion: 'East US',
    regions: [
      { id: 'East US', label: 'East US' },
      { id: 'West US 2', label: 'West US 2' },
      { id: 'West Europe', label: 'West Europe' },
      { id: 'North Europe', label: 'North Europe' },
      { id: 'Southeast Asia', label: 'Southeast Asia' }
    ],
    instanceMap: {
      minimal: { amd64: 'Standard_B2s', arm64: 'Standard_D2ps_v5' },
      development: { amd64: 'Standard_D2s_v3', arm64: 'Standard_D2ps_v5' },
      production: { amd64: 'Standard_D2s_v3', arm64: 'Standard_D2ps_v5' },
      'high-performance': { amd64: 'Standard_D4s_v3', arm64: 'Standard_D4ps_v5' }
    },
    bestPractice: {
      standard: 'Azure Cloud Adoption & Security Baseline',
      summary: 'Deploys multi-zone Azure VMSS with Managed Identity, NSG isolation, encrypted managed disks, and Spot eviction handling.',
      refLabel: 'Microsoft Learn - Azure Spot Virtual Machines',
      refUrl: 'https://learn.microsoft.com/en-us/azure/virtual-machines/spot-vms'
    }
  }
};

export const SIZING_TIERS = {
  minimal: {
    id: 'minimal',
    name: 'Minimal',
    desc: 'Scale-to-zero (0–2 instances), testing & solo projects',
    min: 0,
    desired: 1,
    max: 2,
    diskGb: 64,
    baseMonthlyUsd: { aws: [15, 35], azure: [20, 45] },
    bestPractice: {
      standard: 'FinOps Scale-to-Zero',
      summary: 'Scales down to zero idle instances when no jobs are queued, eliminating overnight and weekend compute waste.',
      refLabel: 'FinOps Framework - Cloud Usage Optimization',
      refUrl: 'https://www.finops.org/framework/capabilities/workload-optimization/'
    }
  },
  development: {
    id: 'development',
    name: 'Development',
    desc: '1–3 instances for small teams & daily PR checks',
    min: 1,
    desired: 1,
    max: 3,
    diskGb: 64,
    baseMonthlyUsd: { aws: [70, 140], azure: [80, 160] },
    bestPractice: {
      standard: 'Right-Sized Warm Capacity',
      summary: 'Keeps a single warm instance online for fast PR feedback while capping burst capacity to prevent runaway spend.',
      refLabel: 'AWS Well-Architected - Right Sizing',
      refUrl: 'https://docs.aws.amazon.com/wellarchitected/latest/cost-optimization-pillar/cost_select_resource_type_size_and_num_resources.html'
    }
  },
  production: {
    id: 'production',
    name: 'Production',
    desc: '2–10 instances across AZs with 128 GB disk',
    min: 2,
    desired: 3,
    max: 10,
    diskGb: 128,
    baseMonthlyUsd: { aws: [260, 480], azure: [300, 560] },
    bestPractice: {
      standard: 'Multi-AZ High Availability',
      summary: 'Maintains a 2-instance minimum across availability zones so Spot evictions or AZ faults never halt deployments.',
      refLabel: 'AWS Well-Architected - Reliability Pillar',
      refUrl: 'https://docs.aws.amazon.com/wellarchitected/latest/reliability-pillar/welcome.html'
    }
  },
  'high-performance': {
    id: 'high-performance',
    name: 'High-Performance',
    desc: '5–20 compute-optimized instances for enterprise CI',
    min: 5,
    desired: 6,
    max: 20,
    diskGb: 256,
    baseMonthlyUsd: { aws: [850, 1600], azure: [950, 1800] },
    bestPractice: {
      standard: 'High-Throughput Fleet Isolation',
      summary: 'Dedicated compute-optimized instances with 256 GB SSDs for heavy Docker builds, monorepos, and parallel test matrices.',
      refLabel: 'GitHub Docs - Scaling Self-Hosted Runners',
      refUrl: 'https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners/autoscaling-with-self-hosted-runners'
    }
  }
};

export const INFRA_OPTIONS = {
  useSpot: {
    standard: 'Spot Compute Optimization (60–90% Savings)',
    summary: 'Uses Spot VMs / EC2 Spot capacity with graceful SIGTERM deregistration on eviction notices, ideal for stateless ephemeral CI jobs.',
    refLabel: 'AWS Docs - EC2 Spot Instances',
    refUrl: 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/using-spot-instances.html'
  },
  privateNetwork: {
    standard: 'CIS Cloud Benchmarks / Zero Public Exposure',
    summary: 'Disables SSH and public IPs, enforces IMDSv2 (AWS), enables VPC Flow Logs (`REJECT`), and restricts egress to HTTPS (443) by default.',
    refLabel: 'AWS Docs - Require IMDSv2',
    refUrl: 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/configuring-instance-metadata-service.html'
  },
  distributedCache: {
    standard: 'Ephemeral Runner Build Acceleration',
    summary: 'Persists dependency and layer caches in S3 (AWS) or Azure Blob Storage so ephemeral/Spot replacements keep 2–5x faster build times.',
    refLabel: 'GitLab Docs - Distributed Runner Caching',
    refUrl: 'https://docs.gitlab.com/runner/configuration/autoscale/#distributed-runners-caching'
  },
  centralizedLogging: {
    standard: 'NIST AU-6 / Immutable Audit Trail',
    summary: 'Ships runner and job logs to CloudWatch Logs or Azure Log Analytics (30-day retention) so logs survive ephemeral instance termination.',
    refLabel: 'AWS Well-Architected - Security Logging',
    refUrl: 'https://docs.aws.amazon.com/wellarchitected/latest/security-pillar/sec_detect_investigate_events_app_service_logging.html'
  },
  runnerMonitoring: {
    standard: 'Prometheus Observability & SLA Tracking',
    summary: 'Exposes a Prometheus metrics endpoint (restricted to your monitoring CIDR) to track queue depth, job duration, and runner health.',
    refLabel: 'Prometheus - Best Practices & Instrumentation',
    refUrl: 'https://prometheus.io/docs/practices/instrumentation/'
  },
  scaleToZero: {
    standard: 'FinOps Dynamic Scale-to-Zero',
    summary: 'Scales idle runner capacity down to 0 when no CI jobs are queued (via ARC, KEDA ScaledJob, GitLab K8s Executor, or ASG/VMSS min=0), eliminating idle compute waste.',
    refLabel: 'FinOps Framework - Workload Optimization',
    refUrl: 'https://www.finops.org/framework/capabilities/workload-optimization/'
  }
};

export const IMAGE_SOURCES = {
  fok666: {
    id: 'fok666',
    name: 'Prebuilt Ecosystem (fok666/*)',
    shortName: 'fok666/* Prebuilt',
    badge: 'PREBUILT',
    desc: 'Ready-to-run multi-arch images from sibling repos (GHCR & Docker Hub). Zero build needed, or extend with extra tools.',
    bestPractice: {
      standard: 'Pre-Scanned Multi-Arch Ecosystem Images',
      summary: 'Uses the sibling fok666/* repositories (multi-stage builds with minimal, k8s, iac, iac-pwsh, and full profiles) published to GHCR and Docker Hub with Trivy scans and SBOMs.',
      refLabel: 'Self-Hosted DevOps - Docker Images Guide',
      refUrl: 'https://github.com/fok666/selfhosted-devops/blob/main/DOCKER_IMAGES.md'
    }
  },
  vendor: {
    id: 'vendor',
    name: 'Official Vendor Image',
    shortName: 'Official Vendor',
    badge: 'VENDOR',
    desc: 'Standard upstream image (ghcr.io/actions/actions-runner, gitlab/gitlab-runner, or MS agent pattern).',
    bestPractice: {
      standard: 'CIS Docker Benchmark 4.2 / Trusted Upstream',
      summary: 'Deploys official vendor-maintained runner images directly for minimal attack surface and fastest upstream CVE turnaround.',
      refLabel: 'Docker Docs - Choose Trusted Base Images',
      refUrl: 'https://docs.docker.com/build/building/best-practices/#choose-the-right-base-image'
    }
  },
  custom: {
    id: 'custom',
    name: 'Custom Built Dockerfile',
    shortName: 'Custom Build',
    badge: 'CUSTOM',
    desc: 'Full self-contained BuildKit Dockerfile stitched from Base OS + selected DevOps toolchain.',
    bestPractice: {
      standard: 'SLSA / Reproducible Custom Toolchains',
      summary: 'Builds a self-contained image with only the exact CLIs your pipelines need, paired with weekly automated Trivy, Syft SBOM, and Cosign signing.',
      refLabel: 'SLSA - Supply-Chain Levels for Software Artifacts',
      refUrl: 'https://slsa.dev/spec/v1.0/threats-overview'
    }
  }
};

export const DEPLOYMENT_TARGETS = {
  aws: {
    id: 'aws',
    name: 'AWS (EC2 Auto Scaling Group)',
    shortName: 'AWS ASG',
    badge: 'AWS',
    method: 'Terraform',
    desc: 'Spot-optimized EC2 Auto Scaling Groups with IMDSv2, encrypted gp3, NAT Gateway, and S3/CloudWatch add-ons.',
    bestPractice: CLOUD_PROVIDERS.aws.bestPractice
  },
  'aws-ec2': {
    id: 'aws-ec2',
    name: 'AWS (Single EC2 Host)',
    shortName: 'AWS EC2',
    badge: 'EC2',
    method: 'Terraform',
    desc: 'Fixed-cost single EC2 instance (Graviton ARM64 or x86-64) with IMDSv2, SSM Session Manager, and optional Spot.',
    bestPractice: {
      standard: 'AWS Well-Architected Least Privilege',
      summary: 'Uses a single hardened EC2 host with IMDSv2 enforced, encrypted gp3 root disk, no SSH, and SSM Session Manager for low-overhead teams.',
      refLabel: 'AWS Docs - EC2 Security Best Practices',
      refUrl: 'https://docs.aws.amazon.com/AWSEC2/latest/UserGuide/ec2-security.html'
    }
  },
  'aws-eks': {
    id: 'aws-eks',
    name: 'AWS EKS (IRSA + Helm / KEDA)',
    shortName: 'AWS EKS',
    badge: 'EKS',
    method: 'Terraform + Helm',
    desc: 'Terraform-managed IRSA IAM role + GitHub ARC, GitLab Helm, or Azure DevOps KEDA ScaledJob on Amazon EKS.',
    bestPractice: {
      standard: 'AWS EKS Best Practices - IRSA & Scale-to-Zero',
      summary: 'Uses IAM Roles for Service Accounts (IRSA) instead of static AWS keys, schedules ephemeral pods by architecture, and blocks unacknowledged privileged DinD.',
      refLabel: 'AWS Docs - EKS Best Practices for Security',
      refUrl: 'https://aws.github.io/aws-eks-best-practices/security/docs/iam/'
    }
  },
  azure: {
    id: 'azure',
    name: 'Azure (VM Scale Sets)',
    shortName: 'Azure VMSS',
    badge: 'AZ',
    method: 'Terraform',
    desc: 'Multi-zone Azure VMSS with Spot eviction handling, Managed Identity, and Blob/Log Analytics add-ons.',
    bestPractice: CLOUD_PROVIDERS.azure.bestPractice
  },
  'azure-aks': {
    id: 'azure-aks',
    name: 'Azure AKS (Workload Identity + Helm)',
    shortName: 'Azure AKS',
    badge: 'AKS',
    method: 'Terraform + Helm',
    desc: 'Terraform-managed Workload Identity + GitHub ARC, GitLab Helm, or Azure DevOps KEDA ScaledJob on Azure AKS.',
    bestPractice: {
      standard: 'Azure AKS Security Baseline - Workload Identity',
      summary: 'Federates runner ServiceAccounts to User-Assigned Managed Identities via OIDC (no static secrets) with scale-to-zero ephemeral pods.',
      refLabel: 'Microsoft Learn - AKS Workload Identity',
      refUrl: 'https://learn.microsoft.com/en-us/azure/aks/workload-identity-overview'
    }
  },
  kubernetes: {
    id: 'kubernetes',
    name: 'Kubernetes (ARC / Helm / KEDA)',
    shortName: 'Kubernetes',
    badge: 'K8S',
    method: 'Helm / KEDA',
    desc: 'Cloud-agnostic dynamic scale-to-zero runners using GitHub ARC, GitLab Helm Chart, or Azure DevOps KEDA ScaledJob.',
    bestPractice: {
      standard: 'CNCF Kubernetes Ephemeral CI/CD',
      summary: 'Runs each CI job in an isolated ephemeral pod with namespace RBAC, network policies, and automatic scale-to-zero when idle.',
      refLabel: 'Kubernetes Docs - Pod Security Standards',
      refUrl: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/'
    }
  },
  docker: {
    id: 'docker',
    name: 'Single Host (Docker Compose + systemd)',
    shortName: 'Single Host',
    badge: 'HOST',
    method: 'Compose / systemd',
    desc: 'Single-host Linux VM, bare-metal, or local rollout via docker-compose.yml, systemd unit, or sibling run.sh.',
    bestPractice: {
      standard: 'CIS Docker Benchmark / Host Isolation',
      summary: 'Provides fast local testing and single-VM rollout with resource limits, log rotation, and graceful SIGTERM deregistration.',
      refLabel: 'Docker Docs - Compose in Production',
      refUrl: 'https://docs.docker.com/compose/how-tos/production/'
    }
  }
};

export const K8S_CONTAINER_MODES = {
  kubernetes: {
    id: 'kubernetes',
    label: 'Kubernetes / Rootless (No Privileged DinD)',
    note: 'Recommended - runs job containers as native K8s pods or uses rootless/Kaniko/Buildah without privileged Docker-in-Docker.',
    bestPractice: {
      standard: 'Kubernetes Pod Security - Restricted / Baseline',
      summary: 'Avoids privileged DinD sidecars by scheduling job containers as Kubernetes pods or using rootless image builders.',
      refLabel: 'GitHub Docs - ARC Kubernetes Container Mode',
      refUrl: 'https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners-with-actions-runner-controller/deploying-runner-scale-sets-with-actions-runner-controller#using-kubernetes-mode'
    }
  },
  dind: {
    id: 'dind',
    label: 'Docker-in-Docker (DinD Sidecar)',
    note: 'Full Docker daemon per pod for docker build / compose jobs (requires privileged sidecar container).',
    bestPractice: {
      standard: 'Isolated DinD Ephemeral Pods',
      summary: 'Provides full Docker compatibility inside Kubernetes pods; isolate DinD runner pools to dedicated tainted node pools.',
      refLabel: 'GitHub Docs - ARC Docker-in-Docker Mode',
      refUrl: 'https://docs.github.com/en/actions/hosting-your-own-runners/managing-self-hosted-runners-with-actions-runner-controller/deploying-runner-scale-sets-with-actions-runner-controller#using-docker-in-docker-mode'
    }
  },
  none: {
    id: 'none',
    label: 'Standard Pod (No Container Builds)',
    note: 'Lightest and most secure - ideal for IaC (Terraform/OpenTofu), Helm/kubectl deploys, and lint/test jobs.',
    bestPractice: {
      standard: 'Least-Privilege Workload Isolation',
      summary: 'Disables Docker daemon access completely so pods can run under strict Pod Security Standards (Restricted profile).',
      refLabel: 'Kubernetes Docs - Pod Security Standards',
      refUrl: 'https://kubernetes.io/docs/concepts/security/pod-security-standards/'
    }
  }
};
