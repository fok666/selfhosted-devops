# Configuration Examples

Preset `terraform.tfvars` files for four sizing tiers across Azure and AWS, covering GitLab Runner, GitHub Actions Runner, and Azure DevOps Agent.

## Comparison

| Tier | Min Instances | Max Instances | VM / Instance Size | Disk | Spot | Est. Monthly Cost | Best For |
| --- | --- | --- | --- | --- | --- | --- | --- |
| [`minimal/`](minimal/) | 0 | 3 | `Standard_B2s` / `t3.medium` | 64 GB | Yes | $5-20 | Learning, testing, scale-to-zero |
| [`development/`](development/) | 1 | 5 | `Standard_D2s_v3` / `t3.large` | 100 GB | Yes | $40-80 | Dev/test environments, small teams |
| [`production/`](production/) | 2 | 10 | `Standard_D2s_v3` / `t3.large` | 128 GB | Mixed | $150-300 | Production CI/CD, medium teams |
| [`high-performance/`](high-performance/) | 3 | 20 | `Standard_D4s_v3` / `t3.xlarge` | 256 GB | Mixed | $500-1000 | Heavy monorepos, large teams |

Each tier directory contains six `.tfvars` files:

- `azure-gitlab.tfvars`, `aws-gitlab.tfvars`
- `azure-github.tfvars`, `aws-github.tfvars`
- `azure-azdo.tfvars`, `aws-azdo.tfvars`

## Usage

1. Copy the preset for your cloud and CI/CD platform into the matching deployment directory:

```bash
# Example: Production GitLab Runner on Azure
cd azure/gitlab-runner
cp ../../examples/production/azure-gitlab.tfvars terraform.tfvars

# Example: Production GitHub Actions on AWS
cd aws/github-runner
cp ../../examples/production/aws-github.tfvars terraform.tfvars

# Example: Minimal Azure DevOps Agent on Azure
cd azure/azure-devops-agent
cp ../../examples/minimal/azure-azdo.tfvars terraform.tfvars
```

2. Set the required variables in `terraform.tfvars` (or inject tokens via `TF_VAR_*` environment variables so secrets never touch disk):

- **GitLab**: `project_name`, `gitlab_url`, `gitlab_token` (`glrt-*`)
- **GitHub**: `project_name`, `github_url`, `github_token` (`ghp_*`)
- **Azure DevOps**: `project_name`, `azp_url`, `azp_token`, `azp_pool`

3. Review the plan before applying:

```bash
terraform init
terraform plan
terraform apply
```

## Related Documentation

- [QUICKSTART.md](../QUICKSTART.md)
- [ARCHITECTURE.md](../ARCHITECTURE.md)
- [SECURITY.md](../SECURITY.md)
- [TESTING_GUIDE.md](../TESTING_GUIDE.md)
