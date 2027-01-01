# AGENTS.md: AI Coding Agent Guide for `selfhosted-devops`

This repository provides production-grade infrastructure, Kubernetes manifests, and an interactive Stack Builder for deploying self-hosted CI/CD runners (**GitHub Actions**, **GitLab Runner**, and **Azure DevOps Agents**) across **AWS ASG**, **Azure VMSS**, **Kubernetes (ARC / Helm / KEDA)**, and **Docker Compose**.

## Ecosystem Map (Sibling Repositories)

| Repository | Purpose | Published Images |
| --- | --- | --- |
| [`fok666/selfhosted-devops`](https://github.com/fok666/selfhosted-devops) | Terraform IaC (`aws/`, `azure/`, `modules/`), Kubernetes (`kubernetes/`), Interactive Stack Builder (`docs/`) | N/A (deploys images below) |
| [`fok666/github-selfhosted-runner`](https://github.com/fok666/github-selfhosted-runner) | Multi-stage GitHub Actions runner Docker images & host/spot scripts | `ghcr.io/fok666/github-selfhosted-runner:latest-{minimal,k8s,iac,iac-pwsh,full}` · `fok666/github-runner:<profile>` |
| [`fok666/gitlab-selfhosted-runner`](https://github.com/fok666/gitlab-selfhosted-runner) | Multi-stage GitLab Runner Docker images & host/spot scripts | `ghcr.io/fok666/gitlab-selfhosted-runner:latest-{minimal,k8s,iac,iac-pwsh,full}` · `fok666/gitlab-runner:<profile>` |
| [`fok666/azure-devops-agent`](https://github.com/fok666/azure-devops-agent) | Multi-stage Azure DevOps Pipelines agent Docker images & host/spot scripts | `ghcr.io/fok666/azure-devops-agent:latest-{minimal,k8s,iac,iac-pwsh,full}` · `fok666/azure-devops-agent:<profile>` |

## Non-Negotiable Safety Guardrails for AI Agents

When assisting a developer with adopting or modifying this repository, **always enforce**:

1. **Zero Hardcoded Secrets**: Never write real GitHub PATs, GitLab `glrt-*` tokens, Azure DevOps PATs, or cloud keys into `terraform.tfvars`, YAML manifests, or Git commits. Always use placeholders (`<REPLACE_WITH_...>`) and instruct injection via `TF_VAR_*`, Kubernetes Secrets / External Secrets Operator, AWS Secrets Manager, Azure Key Vault, or OIDC.
2. **Plan Before Mutate**: Never run `terraform apply -auto-approve`, `helm upgrade`, or `kubectl apply` against live cloud/cluster environments without explicit user confirmation after reviewing `terraform plan` or `--dry-run=server`.
3. **Least-Privilege Defaults**:
   - Keep `enable_ssh_access = false`, `enable_imdsv2 = true`, `associate_public_ip_address = false`, and `enable_vpc_flow_logs = true` on AWS.
   - Keep `nonRoot: true` and `ephemeral: true` on custom runner Dockerfiles.
   - On Kubernetes, prefer `containerMode: kubernetes` / rootless over `privileged: true` DinD unless isolated on tainted CI nodes.
4. **Prefer Scale-to-Zero**: Default to `minRunners: 0` (GitHub ARC), KEDA `minReplicaCount: 0` (Azure DevOps), native K8s executor (GitLab), or `min_size = 0` / `min_instances = 0` (AWS/Azure) when workloads are bursty.
5. **Machine-Readable Blueprints**: Use `docs/stack-spec.schema.json` and `stack-spec.json` (exported by the Stack Builder) as the canonical contract for repeatable stack generation and auditing.

## Programmatic Generation & Verification Commands

> **Pre-Commit Verification Gate**: Before `git commit` or `git push`, always run `./scripts/lint.sh --changed` (or `./scripts/lint.sh` for full parity) and fix all reported issues locally. Do not push to GitHub Actions to discover syntax, YAML, shell, workflow, or Terraform formatting errors.

All Stack Builder generators are pure ES modules under `docs/js/` with zero external runtime dependencies:

```bash
# Unified local lint gate (actionlint, yamllint, shellcheck, terraform fmt, tflint, node check/test)
./scripts/lint.sh --changed

# Full lint & auto-format pass
./scripts/lint.sh --all --fix

# Syntax check & unit tests for the Stack Builder & CLI
npm run check && npm test

# Terraform validation & native tests (no cloud credentials required)
./scripts/run-tests.sh
```

## Deep-Linking the Interactive Stack Builder

AI assistants can generate pre-filled shareable links to `https://fok666.github.io/selfhosted-devops/` using query parameters:

- `runner`: `github-runner` | `gitlab-runner` | `azure-devops-agent`
- `source`: `fok666` | `vendor` | `custom`
- `profile`: `minimal` | `k8s` | `iac` | `iac-pwsh` | `full` (when `source=fok666`)
- `registry`: `ghcr` | `dockerhub` (when `source=fok666`)
- `target`: `aws` | `azure` | `kubernetes` | `docker`
- `s2z`: `1` (scale-to-zero enabled) | `0`
- `k8sNs`: Kubernetes namespace (default `ci-runners`)
- `k8sMode`: `kubernetes` | `dind` | `none`
- `k8sMax`: max parallel pods (`1`–`200`)
- `ephemeral`: `1` | `0`, `pin`: `1` | `0`

Example (GitHub Actions ARC scale-to-zero on Kubernetes using prebuilt `k8s` image):
`https://fok666.github.io/selfhosted-devops/?runner=github-runner&source=fok666&profile=k8s&target=kubernetes&s2z=1&k8sMode=kubernetes&ephemeral=1`
