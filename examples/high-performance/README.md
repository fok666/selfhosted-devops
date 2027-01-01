# High-Performance Configuration

High-capacity preset for large teams (50+ developers), monorepos, and compute-heavy build/test pipelines.

## Profile Summary

- **Estimated cost**: $500-1000/month on Azure, $400-800/month on AWS (~$150-200/month baseline)
- **Autoscaling**: 3 to 20 instances (12 to 80 concurrent runners)
- **Instance types**: `Standard_D4s_v3` (Azure, 4 vCPU, 16 GB RAM) / `t3.xlarge` (AWS, 4 vCPU, 16 GB RAM)
- **Spot instances**: Configurable; consider disabling spot or combining with reserved/on-demand baseline for strict SLAs
- **Disk**: 256 GB (`Premium_LRS` / high-IOPS `gp3`)
- **Runners per instance**: Auto-detected (4 per instance)

## Quick Start

```bash
# Azure (or use aws/gitlab-runner with aws-gitlab.tfvars)
cd azure/gitlab-runner
cp ../../examples/high-performance/azure-gitlab.tfvars terraform.tfvars
# Set project_name, platform URL, and token (or export TF_VAR_*)
terraform init
terraform plan
terraform apply
```

Also available for GitHub Actions (`*-github.tfvars`) and Azure DevOps (`*-azdo.tfvars`).

## Common Overrides

```hcl
# Compute-optimized instances for heavy compilation
vm_sku        = "Standard_F8s_v2"  # Azure (8 vCPU)
instance_type = "c5.2xlarge"       # AWS (8 vCPU)

# Disable spot for guaranteed capacity
use_spot_instances = false
```

Enable distributed caching, centralized logging, and metrics monitoring as documented in [PRODUCTION_FEATURES.md](../../PRODUCTION_FEATURES.md).
