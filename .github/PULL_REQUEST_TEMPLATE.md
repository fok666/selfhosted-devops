## Summary

<!-- Briefly describe what this PR changes and why. -->

## Related Issue

<!-- Link any related issue, e.g., Fixes #123 or Relates to #456 -->

## Type of Change

- [ ] Bug fix (non-breaking change that fixes an issue)
- [ ] New feature (non-breaking change that adds functionality)
- [ ] Breaking change (fix or feature that would change existing behavior or variables)
- [ ] Documentation or examples update
- [ ] CI / tooling / refactoring

## Affected Areas

- [ ] AWS Terraform (`aws/`, `modules/aws-asg/`)
- [ ] Azure Terraform (`azure/`, `modules/azure-vmss/`)
- [ ] Kubernetes manifests (`kubernetes/`)
- [ ] Single-host Compose (`single-host/`)
- [ ] Interactive Stack Builder (`docs/`)
- [ ] Documentation (`*.md`)

## Security & Cost Impact

<!-- Note any changes to default security posture (SSH, IMDSv2, IAM/RBAC, networking) or expected cloud cost. Write "None" if neutral. -->

- **Security:**
- **Cost:**

## Verification

<!-- Check all commands you ran locally. -->

- [ ] `terraform fmt -check -recursive`
- [ ] `./scripts/run-tests.sh` (or `terraform init -backend=false && terraform validate && terraform test` in modified dirs)
- [ ] `node --test docs/js/generator.test.mjs` (if `docs/` changed)
- [ ] `yamllint -c .yamllint kubernetes/ azure/*/cloud-init.yaml` (if YAML changed)
- [ ] Verified no hardcoded secrets, tokens, or personal credentials were committed
- [ ] Updated relevant documentation and `terraform.tfvars.example` files
