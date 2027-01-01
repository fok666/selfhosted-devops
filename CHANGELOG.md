# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

### Added
- Zero-dependency CLI (`bin/selfhosted-devops.mjs` / `package.json`) with `init`, `validate`, and `generate` subcommands for deterministic GitOps stack generation.
- Bidirectional `stack-spec.json` import (`parseStackSpec` + **Import Spec** button in Stack Builder UI).
- Optional **AWS Secrets Manager** (`runner_token_secret_arn`) and **Azure Key Vault** (`key_vault_secret_id`) boot-time token fetch with least-privilege IAM / Managed Identity access so runner tokens do not need to be passed in plaintext `user-data` / `cloud-init`.
- Terraform-to-Stack Builder contract tests verifying every emitted `tfvars` key exists in the target root's `variables.tf`.
- JSON syntax highlighting mode in Stack Builder (`docs/js/highlight.js`) for the AI Blueprint tab.
- `disk_encryption_set_id` variable exposure across `azure/{github-runner,gitlab-runner,azure-devops-agent}` roots.
- `aws/ec2-single`, `aws/eks`, and `azure/aks` coverage in Terraform CI workflows, Dependabot, release validation, and `scripts/run-tests.sh`.

### Changed
- Made `estimateMonthlyCost()` target-aware (Docker host, single EC2, EKS control plane, AWS NAT Gateway, scale-to-zero).
- Hardened `aws/ec2-single` IMDSv2 hop limit from `2` to `1` and bound VM runner metrics ports to `127.0.0.1`.
- Improved Stack Builder accessibility (WAI-ARIA keyboard tab navigation, modal focus trapping, keyboard-activatable diagram preview) and updated stale "Image Builder" labels to "Stack Builder".
- Removed undocumented webhook scaling variables from `PRODUCTION_FEATURES.md` in favor of Kubernetes scale-to-zero guidance.

### Fixed
- Fixed Stack Builder URL sharing (`buildShareUrl` / `loadStateFromUrl`) for `aws-ec2`, `aws-eks`, `azure-aks`, and `ephemeral=false`.
- Removed duplicate `modules/aws-asg` and `modules/azure-vmss` entries in `.github/workflows/terraform-validation.yml`.
- Added `docs/js/diagram.js` to the `node --check` step in `.github/workflows/pages.yml`.

## [1.11.0] - 2026-12-31

### Added
- Contributor templates, `CONTRIBUTING.md`, `CODE_OF_CONDUCT.md`, and documentation cleanup (#132).
- EC2, EKS, AKS targets and strict compatibility guards in Stack Builder (#131).

## [1.10.0] - 2026-12-30

### Added
- `single-host/`, `aws/ec2-single`, `aws/eks`, and `azure/aks` deployment targets (#130).
- ARM64 parity enforcement and AWS NAT Gateway support (#129).

## [1.9.0] - 2026-12-29

### Added
- Sibling runner repository integration, vendor image support, Kubernetes scale-to-zero manifests, and AI discovery (`AGENTS.md`, `docs/llms.txt`, `docs/stack-spec.schema.json`) (#126).
- 2.5D isometric environment architecture diagram in docs and Stack Builder (#127, #128).
