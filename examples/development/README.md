# Development Configuration

Balanced preset for small-to-medium teams (5-20 developers) that keeps 1 baseline instance warm to avoid cold starts while relying on spot pricing.

## Profile Summary

- **Estimated cost**: $40-80/month on Azure, $35-70/month on AWS (~$20-25/month baseline)
- **Autoscaling**: 1 to 5 instances (2 to 10 concurrent runners)
- **Instance types**: `Standard_D2s_v3` (Azure, 2 vCPU, 8 GB RAM) / `t3.large` (AWS, 2 vCPU, 8 GB RAM)
- **Spot instances**: Enabled (`use_spot_instances = true`)
- **Disk**: 100 GB (`StandardSSD_LRS` / `gp3`)
- **Runners per instance**: Auto-detected (2 per instance)

## Quick Start

```bash
# Azure (or use aws/gitlab-runner with aws-gitlab.tfvars)
cd azure/gitlab-runner
cp ../../examples/development/azure-gitlab.tfvars terraform.tfvars
# Set project_name, platform URL, and token (or export TF_VAR_*)
terraform init
terraform plan
terraform apply
```

Also available for GitHub Actions (`*-github.tfvars`) and Azure DevOps (`*-azdo.tfvars`).

## Common Overrides

```hcl
# Allow scale-to-zero during off-hours (reintroduces cold starts)
min_instances = 0   # Azure
min_size      = 0   # AWS

# Raise ceiling for larger sprints
max_instances = 10  # Azure
max_size      = 10  # AWS
```

When queue times grow or you need multi-instance baseline availability, move to [`examples/production/`](../production/).
