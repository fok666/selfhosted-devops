/**
 * Catalog of runners, base images, architectures, presets, and modular
 * DevOps components for the Self-Hosted DevOps Custom Image Builder.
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
    sizeMb: 210
  },
  'gitlab-runner': {
    id: 'gitlab-runner',
    name: 'GitLab Runner',
    shortName: 'GitLab Runner',
    badge: 'GL',
    description: 'Official gitlab-runner binary with non-interactive registration and automatic unregister on stop.',
    defaultImageName: 'gitlab-runner',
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
    sizeMb: 120
  },
  'azure-devops-agent': {
    id: 'azure-devops-agent',
    name: 'Azure DevOps Agent',
    shortName: 'Azure DevOps',
    badge: 'AzDO',
    description: 'Official Microsoft Pipelines Agent with unattended config, pool binding, and clean shutdown.',
    defaultImageName: 'azure-devops-agent',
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
    sizeMb: 230
  }
};

export const BASE_IMAGES = {
  'ubuntu:24.04': {
    id: 'ubuntu:24.04',
    label: 'Ubuntu 24.04 LTS (Noble)',
    note: 'Recommended container base — Ubuntu 24.04 LTS, supported until 2029',
    sizeMb: 180
  },
  'ubuntu:22.04': {
    id: 'ubuntu:22.04',
    label: 'Ubuntu 22.04 LTS (Jammy)',
    note: 'Broad compatibility with legacy toolchains',
    sizeMb: 175
  },
  'debian:bookworm-slim': {
    id: 'debian:bookworm-slim',
    label: 'Debian 12 (Bookworm Slim)',
    note: 'Lighter base footprint (~75MB before base packages)',
    sizeMb: 130
  }
};

export const PLATFORMS = [
  {
    id: 'linux/amd64',
    label: 'linux/amd64 (x86-64)',
    desc: 'Standard Intel/AMD — AWS EC2, Azure D-series, GitHub hosted runners'
  },
  {
    id: 'linux/arm64',
    label: 'linux/arm64 (ARM64)',
    desc: 'AWS Graviton2/3, Azure Ampere Altra, Apple Silicon (up to 40-50% cheaper)'
  }
];

export const COMPONENT_CATEGORIES = [
  { id: 'containers', name: 'Containers & Runtime' },
  { id: 'cloud', name: 'Cloud CLIs' },
  { id: 'iac', name: 'Infrastructure as Code' },
  { id: 'kubernetes', name: 'Kubernetes & GitOps' },
  { id: 'shell', name: 'PowerShell & Automation' },
  { id: 'utilities', name: 'Utilities & Security' },
  { id: 'languages', name: 'Language Runtimes' }
];

export const COMPONENTS = {
  'docker-cli': {
    id: 'docker-cli',
    name: 'Docker CLI + Buildx + Compose',
    category: 'containers',
    sizeMb: 140,
    desc: 'Docker client, buildx, and compose plugin for DinD or mounted /var/run/docker.sock.',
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
    dockerfile: `# Azure CLI
RUN curl -fsSL https://aka.ms/InstallAzureCLIDeb | bash \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'aws-cli': {
    id: 'aws-cli',
    name: 'AWS CLI v2',
    category: 'cloud',
    sizeMb: 240,
    desc: 'Official AWS CLI v2 (multi-arch: x86_64 & aarch64).',
    dockerfile: `# AWS CLI v2
RUN ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "aarch64" || echo "x86_64") \\
    && curl -fsSL "https://awscli.amazonaws.com/awscli-exe-linux-\${ARCH}.zip" -o /tmp/awscliv2.zip \\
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
    desc: 'HashiCorp Terraform CLI from official apt repository.',
    dockerfile: `# HashiCorp Terraform
RUN curl -fsSL https://apt.releases.hashicorp.com/gpg | gpg --dearmor -o /usr/share/keyrings/hashicorp-archive-keyring.gpg \\
    && . /etc/os-release \\
    && echo "deb [arch=\${TARGETARCH} signed-by=/usr/share/keyrings/hashicorp-archive-keyring.gpg] https://apt.releases.hashicorp.com \${VERSION_CODENAME} main" > /etc/apt/sources.list.d/hashicorp.list \\
    && apt-get update \\
    && apt-get install -y --no-install-recommends terraform \\
    && rm -rf /var/lib/apt/lists/*`
  },
  'opentofu': {
    id: 'opentofu',
    name: 'OpenTofu',
    category: 'iac',
    sizeMb: 90,
    desc: 'Open-source Terraform-compatible IaC engine.',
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
    desc: 'DRY wrapper for Terraform/OpenTofu configurations.',
    dockerfile: `# Terragrunt
RUN TG_VERSION=$(curl -fsSL https://api.github.com/repos/gruntwork-io/terragrunt/releases/latest | jq -r '.tag_name') \\
    && curl -fsSL "https://github.com/gruntwork-io/terragrunt/releases/download/\${TG_VERSION}/terragrunt_linux_\${TARGETARCH}" -o /usr/local/bin/terragrunt \\
    && chmod +x /usr/local/bin/terragrunt`
  },
  'ansible': {
    id: 'ansible',
    name: 'Ansible',
    category: 'iac',
    sizeMb: 210,
    desc: 'Agentless configuration management and automation.',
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
    desc: 'Kubernetes command-line tool (latest stable).',
    dockerfile: `# kubectl
RUN KUBECTL_VERSION=$(curl -fsSL https://dl.k8s.io/release/stable.txt) \\
    && curl -fsSL "https://dl.k8s.io/release/\${KUBECTL_VERSION}/bin/linux/\${TARGETARCH}/kubectl" -o /usr/local/bin/kubectl \\
    && chmod +x /usr/local/bin/kubectl`
  },
  'helm': {
    id: 'helm',
    name: 'Helm',
    category: 'kubernetes',
    sizeMb: 55,
    desc: 'Kubernetes package manager (v3).',
    dockerfile: `# Helm
RUN curl -fsSL https://raw.githubusercontent.com/helm/helm/main/scripts/get-helm-3 | bash`
  },
  'kustomize': {
    id: 'kustomize',
    name: 'Kustomize',
    category: 'kubernetes',
    sizeMb: 35,
    desc: 'Kubernetes native configuration customization.',
    dockerfile: `# Kustomize
RUN curl -fsSL https://raw.githubusercontent.com/kubernetes-sigs/kustomize/master/hack/install_kustomize.sh | bash -s -- /usr/local/bin`
  },
  'kubelogin': {
    id: 'kubelogin',
    name: 'kubelogin (AKS AAD)',
    category: 'kubernetes',
    sizeMb: 40,
    desc: 'Azure Kubernetes Service Entra ID / AAD credential plugin.',
    dockerfile: `# kubelogin
RUN KUBELOGIN_VERSION=$(curl -fsSL https://api.github.com/repos/Azure/kubelogin/releases/latest | jq -r '.tag_name') \\
    && curl -fsSL "https://github.com/Azure/kubelogin/releases/download/\${KUBELOGIN_VERSION}/kubelogin-linux-\${TARGETARCH}.zip" -o /tmp/kubelogin.zip \\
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
    desc: 'GitOps continuous delivery CLI for Kubernetes.',
    dockerfile: `# Argo CD CLI
RUN curl -fsSL "https://github.com/argoproj/argo-cd/releases/latest/download/argocd-linux-\${TARGETARCH}" -o /usr/local/bin/argocd \\
    && chmod +x /usr/local/bin/argocd`
  },
  'flux': {
    id: 'flux',
    name: 'Flux CLI',
    category: 'kubernetes',
    sizeMb: 45,
    desc: 'GitOps toolkit CLI for Kubernetes.',
    dockerfile: `# Flux CLI
RUN curl -fsSL https://fluxcd.io/install.sh | bash`
  },
  'powershell': {
    id: 'powershell',
    name: 'PowerShell (pwsh)',
    category: 'shell',
    sizeMb: 220,
    desc: 'Cross-platform PowerShell 7 (multi-arch: x64 & arm64).',
    dockerfile: `# PowerShell 7 (includes libicu for .NET globalization on minimal bases)
RUN apt-get update \\
    && apt-get install -y --no-install-recommends libicu-dev \\
    && rm -rf /var/lib/apt/lists/* \\
    && PWSH_ARCH=$([ "\${TARGETARCH}" = "arm64" ] && echo "arm64" || echo "x64") \\
    && PWSH_VERSION=$(curl -fsSL https://api.github.com/repos/PowerShell/PowerShell/releases/latest | jq -r '.tag_name | ltrimstr("v")') \\
    && curl -fsSL "https://github.com/PowerShell/PowerShell/releases/download/v\${PWSH_VERSION}/powershell-\${PWSH_VERSION}-linux-\${PWSH_ARCH}.tar.gz" -o /tmp/powershell.tar.gz \\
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
    dockerfile: `# AWS Tools for PowerShell
RUN pwsh -NoLogo -NoProfile -Command "Set-PSRepository -Name PSGallery -InstallationPolicy Trusted; Install-Module -Name AWS.Tools.Common,AWS.Tools.S3 -Scope AllUsers -Force"`
  },
  'jq-yq': {
    id: 'jq-yq',
    name: 'jq & yq',
    category: 'utilities',
    sizeMb: 18,
    desc: 'Lightweight JSON (jq) and YAML (mikefarah/yq) processors.',
    dockerfile: `# yq (jq is included in base utilities)
RUN curl -fsSL "https://github.com/mikefarah/yq/releases/latest/download/yq_linux_\${TARGETARCH}" -o /usr/local/bin/yq \\
    && chmod +x /usr/local/bin/yq`
  },
  'trivy': {
    id: 'trivy',
    name: 'Trivy Security Scanner',
    category: 'utilities',
    sizeMb: 85,
    desc: 'Vulnerability, IaC misconfiguration, and SBOM scanner.',
    dockerfile: `# Trivy security scanner
RUN curl -fsSL https://raw.githubusercontent.com/aquasecurity/trivy/main/contrib/install.sh | sh -s -- -b /usr/local/bin`
  },
  'tflint': {
    id: 'tflint',
    name: 'TFLint',
    category: 'utilities',
    sizeMb: 35,
    desc: 'Pluggable Terraform linter.',
    dockerfile: `# TFLint
RUN curl -fsSL https://raw.githubusercontent.com/terraform-linters/tflint/master/install_linux.sh | bash`
  },
  'sops-age': {
    id: 'sops-age',
    name: 'SOPS & age',
    category: 'utilities',
    sizeMb: 35,
    desc: 'Encrypted secrets management for GitOps workflows.',
    dockerfile: `# SOPS & age
RUN SOPS_VERSION=$(curl -fsSL https://api.github.com/repos/getsops/sops/releases/latest | jq -r '.tag_name') \\
    && curl -fsSL "https://github.com/getsops/sops/releases/download/\${SOPS_VERSION}/sops-\${SOPS_VERSION}.linux.\${TARGETARCH}" -o /usr/local/bin/sops \\
    && chmod +x /usr/local/bin/sops \\
    && apt-get update && apt-get install -y --no-install-recommends age && rm -rf /var/lib/apt/lists/*`
  },
  'python': {
    id: 'python',
    name: 'Python 3 + pip + venv',
    category: 'languages',
    sizeMb: 120,
    desc: 'Python 3 runtime with pip and virtual environments.',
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
    desc: 'Go compiler and toolchain installed to /usr/local/go.',
    dockerfile: `# Go toolchain
RUN GO_VERSION=$(curl -fsSL https://go.dev/VERSION?m=text | head -n 1) \\
    && curl -fsSL "https://go.dev/dl/\${GO_VERSION}.linux-\${TARGETARCH}.tar.gz" -o /tmp/go.tar.gz \\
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
    components: []
  },
  k8s: {
    id: 'k8s',
    name: 'Kubernetes',
    desc: 'Docker CLI + kubectl + helm + kustomize + kubelogin + jq/yq',
    components: ['docker-cli', 'kubectl', 'helm', 'kustomize', 'kubelogin', 'jq-yq']
  },
  iac: {
    id: 'iac',
    name: 'IaC',
    desc: 'Docker CLI + Azure/AWS CLIs + Terraform + OpenTofu + Terraspace + jq/yq',
    components: ['docker-cli', 'azure-cli', 'aws-cli', 'terraform', 'opentofu', 'terraspace', 'jq-yq']
  },
  'iac-pwsh': {
    id: 'iac-pwsh',
    name: 'IaC + PowerShell',
    desc: 'IaC profile plus PowerShell 7 and Az/AWS modules',
    components: ['docker-cli', 'azure-cli', 'aws-cli', 'terraform', 'opentofu', 'terraspace', 'powershell', 'az-pwsh', 'aws-pwsh', 'jq-yq']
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
    ]
  }
};
