# Docker Images for Self-Hosted CI/CD Runners

Multi-architecture (`linux/amd64` and `linux/arm64`) Docker images are published for GitHub Actions, GitLab Runner, and Azure DevOps Agents across five tool profiles.

## Published Repositories

| Platform | GitHub Container Registry (GHCR) | Docker Hub | Source Repository |
| --- | --- | --- | --- |
| **GitHub Actions** | `ghcr.io/fok666/github-selfhosted-runner:latest-<profile>` | `fok666/github-runner:<profile>` | [`fok666/github-selfhosted-runner`](https://github.com/fok666/github-selfhosted-runner) |
| **GitLab Runner** | `ghcr.io/fok666/gitlab-selfhosted-runner:latest-<profile>` | `fok666/gitlab-runner:<profile>` | [`fok666/gitlab-selfhosted-runner`](https://github.com/fok666/gitlab-selfhosted-runner) |
| **Azure DevOps Agent** | `ghcr.io/fok666/azure-devops-agent:latest-<profile>` | `fok666/azure-devops-agent:<profile>` | [`fok666/azure-devops-agent`](https://github.com/fok666/azure-devops-agent) |

## Image Profiles

All three repositories publish the same set of profiles:

| Profile Tag | Capabilities | Typical Use Case | Approx. Size |
| --- | --- | --- | --- |
| `minimal` | Ubuntu 24.04 base, Git, sudo | Lightweight builds, compiled languages (Go, Rust, C++) | ~400 MB |
| `k8s` | Docker, kubectl, kubelogin, kustomize, helm, jq, yq | Kubernetes deployments and GitOps workflows | ~1.5 GB |
| `iac` | Docker, Azure CLI, AWS CLI, jq, yq, Terraform, OpenTofu, Terraspace | Infrastructure as Code without PowerShell | ~2.0 GB |
| `iac-pwsh` | `iac` + PowerShell + Azure/AWS PowerShell modules | Infrastructure as Code with PowerShell automation | ~2.3 GB |
| `full` (`latest`) | All tools from `k8s` and `iac-pwsh` combined | General-purpose runners for mixed stacks | ~2.8 GB |

## Multi-Architecture Support

Every image is published as a multi-platform manifest covering:

- **x86-64 (`linux/amd64`)**: Standard Intel/AMD instances
- **ARM64 (`linux/arm64`)**: AWS Graviton, Azure Ampere Altra, Apple Silicon

Docker pulls the matching architecture automatically:

```hcl
# AWS Graviton (ARM64)
instance_type = "t4g.medium"
docker_image  = "fok666/github-runner:k8s"

# Azure Ampere Altra (ARM64)
vm_sku       = "Standard_D2ps_v5"
docker_image = "fok666/github-runner:k8s"
```

## Image Size vs. Startup Time

| Profile | Size | Approx. Cold Pull | Recommendation |
| --- | --- | --- | --- |
| `minimal` | ~400 MB | ~8s | High-frequency, short-lived jobs |
| `k8s` | ~1.5 GB | ~25s | Kubernetes / Helm / GitOps pipelines |
| `iac` | ~2.0 GB | ~35s | Terraform / OpenTofu pipelines |
| `iac-pwsh` | ~2.3 GB | ~40s | IaC + PowerShell pipelines |
| `full` / `latest` | ~2.8 GB | ~45s | Shared runner pools with varied workloads |

## Tagging Strategy

- **Profile tag** (e.g., `fok666/github-runner:iac`): Receives security updates within the profile while keeping installed tools predictable. Recommended for most teams.
- **Pinned version + profile** (e.g., `fok666/github-runner:2.321.0-full`): Reproducible builds; requires manual updates for security patches.
- **`latest` alias**: Points to `full`. Convenient for development, less explicit for production.

## Customization

### Interactive Stack Builder

Generate a custom BuildKit `Dockerfile` (choosing runner, base OS, architectures, and individual DevOps tools) using the [Interactive Stack Builder](https://fok666.github.io/selfhosted-devops/) (source in [`docs/`](docs/)).

To preview locally:

```bash
python3 -m http.server -d docs 8080
```

### Extending a Prebuilt Profile

```dockerfile
FROM fok666/github-runner:iac

RUN curl -fsSL https://deb.nodesource.com/setup_22.x | bash - && \
    apt-get install -y --no-install-recommends nodejs && \
    apt-get clean && rm -rf /var/lib/apt/lists/*
```

## Security & Verification

Published images are scanned with Trivy (failing builds on `CRITICAL` CVEs), built with SPDX SBOMs, and verified per architecture.

```bash
# Scan an image locally
trivy image fok666/github-runner:iac-pwsh

# Verify installed tools
docker run --rm fok666/github-runner:iac-pwsh bash -c "terraform version && az version"
```

## Troubleshooting

- **Wrong architecture pulled**: Specify the platform explicitly with `docker pull --platform linux/arm64 fok666/github-runner:full`.
- **Disk pressure**: Switch from `full` to `minimal`, `k8s`, or `iac`, and prune unused images periodically (`docker system prune -af --volumes`).
- **Missing CLI tool**: Confirm the tool is part of your chosen profile above, switch to a broader profile, or extend the image with a custom `Dockerfile`.

## Related Documentation

- [QUICKSTART.md](QUICKSTART.md)
- [ARCHITECTURE.md](ARCHITECTURE.md)
- [SECURITY.md](SECURITY.md)
