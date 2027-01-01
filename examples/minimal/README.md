# Minimal Configuration

Lowest-cost preset with scale-to-zero and 100% spot instances. Intended for testing, evaluation, or light CI/CD workloads.

## Profile Summary

- **Estimated cost**: $5-20/month on Azure, $3-15/month on AWS ($0 compute when idle)
- **Autoscaling**: 0 to 3 instances (scales to zero when idle)
- **Instance types**: `Standard_B2s` (Azure, 2 vCPU, 4 GB RAM) / `t3.medium` (AWS, 2 vCPU, 4 GB RAM)
- **Spot instances**: Enabled (`use_spot_instances = true`)
- **Disk**: 64 GB (`StandardSSD_LRS` / `gp3`)
- **Runners per instance**: Auto-detected (2 per 2-vCPU instance)

## Tradeoffs

- **Cold starts**: 2-3 minute startup time when scaling from 0.
- **Burstable CPU**: `Standard_B2s` and `t3.medium` throttle under sustained CPU load.
- **Spot evictions**: Instances may be reclaimed with a 2-minute warning (handled gracefully by the spot monitor).

## Quick Start

```bash
# Azure (or use aws/gitlab-runner with aws-gitlab.tfvars)
cd azure/gitlab-runner
cp ../../examples/minimal/azure-gitlab.tfvars terraform.tfvars
# Set project_name, platform URL, and token (or export TF_VAR_*)
terraform init
terraform plan
terraform apply
```

Also available for GitHub Actions (`*-github.tfvars`) and Azure DevOps (`*-azdo.tfvars`).

## Upgrading

If jobs queue regularly or cold starts become noticeable, switch to [`examples/development/`](../development/) or increase `max_instances` / `max_size`.
