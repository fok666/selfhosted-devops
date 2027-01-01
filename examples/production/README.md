# Production Configuration

Multi-zone preset for business-critical CI/CD pipelines (10-50 developers) with warm baseline capacity and larger disks for Docker layer caching.

## Profile Summary

- **Estimated cost**: $150-300/month on Azure, $120-250/month on AWS (~$50-70/month baseline)
- **Autoscaling**: 2 to 10 instances (4 to 20 concurrent runners)
- **Instance types**: `Standard_D2s_v3` (Azure, 2 vCPU, 8 GB RAM) / `t3.large` (AWS, 2 vCPU, 8 GB RAM)
- **Spot instances**: Enabled with conservative scale-in (set `use_spot_instances = false` if evictions are unacceptable)
- **Disk**: 128 GB (`StandardSSD_LRS` / `gp3`)
- **Runners per instance**: Auto-detected (2 per instance)

## Quick Start

```bash
# Azure (or use aws/gitlab-runner with aws-gitlab.tfvars)
cd azure/gitlab-runner
cp ../../examples/production/azure-gitlab.tfvars terraform.tfvars
# Set project_name, platform URL, and token (or export TF_VAR_*)
terraform init
terraform plan
terraform apply
```

Also available for GitHub Actions (`*-github.tfvars`) and Azure DevOps (`*-azdo.tfvars`).

## Recommended Additions

Pair this preset with the optional features in [PRODUCTION_FEATURES.md](../../PRODUCTION_FEATURES.md):

- Distributed build caching (`enable_distributed_cache = true`)
- Centralized logging (`enable_centralized_logging = true`)
- Prometheus metrics (`enable_runner_monitoring = true`)
- Security checklist in [SECURITY.md](../../SECURITY.md)

For heavier compilation or monorepo workloads, see [`examples/high-performance/`](../high-performance/).
