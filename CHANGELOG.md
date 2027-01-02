# Changelog

All notable changes to this project are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## [Unreleased]

## [1.17.0] - 2027-01-02

### 🚀 Features

* **k8s:** harden K8s/Compose manifests, add NetworkPolicy/ESO/Kyverno/monitoring, align Stack Builder ([#158](https://github.com/fok666/selfhosted-devops/issues/158)) ([924b98f](https://github.com/fok666/selfhosted-devops/commit/924b98f18456740123699fd544970e720c65c2a2))

### 🐛 Bug Fixes

* **terraform:** repair AWS/Azure secrets, networking, AMA DCR, scale-in safety, and Trivy CI gate ([#157](https://github.com/fok666/selfhosted-devops/issues/157)) ([8f9d308](https://github.com/fok666/selfhosted-devops/commit/8f9d308bfb0e968daef79488c1806e1c668afe66))

## [1.16.0] - 2027-01-02

### 🚀 Features

* **stack-builder:** expand and improve tool version pinning UX ([#155](https://github.com/fok666/selfhosted-devops/issues/155)) ([f032b9e](https://github.com/fok666/selfhosted-devops/commit/f032b9e4a1409184ce5e06046be3ce6e43c137d1))

## [1.15.3] - 2027-01-02

### 🐛 Bug Fixes

* **security:** encrypt VPC Flow Logs CloudWatch Log Groups with KMS CMK (AWS-0017) ([#152](https://github.com/fok666/selfhosted-devops/issues/152)) ([78b4472](https://github.com/fok666/selfhosted-devops/commit/78b4472319f5d78513db239f92617d42a68c430c))

## [1.15.2] - 2027-01-02

### 🐛 Bug Fixes

* **security:** resolve CodeQL XSS and bad-tag-filter alerts in Stack Builder ([#151](https://github.com/fok666/selfhosted-devops/issues/151)) ([a0568b9](https://github.com/fok666/selfhosted-devops/commit/a0568b9924dc0ce393b0842b91e35cc1d89e3ec6))

## [1.15.1] - 2027-01-02

### 🐛 Bug Fixes

* **ci:** decouple semantic-release into dedicated release workflow and sync version metadata ([#148](https://github.com/fok666/selfhosted-devops/issues/148)) ([ce29486](https://github.com/fok666/selfhosted-devops/commit/ce29486b912c9b231637d8af3c591570610c191f))

## [1.15.0] - 2027-01-02

### Added
- Linked Stack Builder verification findings directly to controls, fitted desktop right panel, and improved scrollbars (#146).

### Fixed
- Fixed squeezed mobile code panel and improved mobile responsiveness in Stack Builder (#147).

### Changed
- Updated `hashicorp/helm` provider constraint to `~> 3.3` in `aws/eks` (#135) and `azure/aks` (#137), and bumped GitHub Actions workflows (#134, #136, #138, #139, #140).

## [1.14.1] - 2027-01-01

### Fixed
- Resolved all 11 `tflint` unused declaration warnings across Terraform roots and modules and enforced `tflint` in CI (#145).

### Changed
- Added unified local lint gate (`scripts/lint.sh`), `actionlint`, `.tflint.hcl`, and Stack Builder CI checks (#144).

## [1.14.0] - 2027-01-01

### Added
- Added remote Terraform backend state templates, EKS/AKS `ServiceAccount` YAML outputs, and Kubernetes/Docker Compose CI validation (#143).

## [1.13.1] - 2027-01-01

### Changed
- Consolidated Terraform validation matrix jobs, added workflow concurrency guards, and eliminated redundant CI runs (#142).

## [1.13.0] - 2027-01-01

### Added
- Zero-dependency CLI (`bin/selfhosted-devops.mjs` / `package.json`) with `init`, `validate`, and `generate` subcommands for deterministic GitOps stack generation (#141).
- Bidirectional `stack-spec.json` import (`parseStackSpec` + **Import Spec** button in Stack Builder UI) (#141).
- Optional **AWS Secrets Manager** (`runner_token_secret_arn`) and **Azure Key Vault** (`key_vault_secret_id`) boot-time token fetch with least-privilege IAM / Managed Identity access (#141).
- Terraform-to-Stack Builder contract tests verifying every emitted `tfvars` key exists in the target root's `variables.tf` (#141).
- JSON syntax highlighting mode in Stack Builder (`docs/js/highlight.js`) for the AI Blueprint tab (#141).

## [1.12.0] - 2027-01-01

### Added
- `disk_encryption_set_id` variable exposure across `azure/{github-runner,gitlab-runner,azure-devops-agent}` roots (#133).
- `aws/ec2-single`, `aws/eks`, and `azure/aks` coverage in Terraform CI workflows, Dependabot, release validation, and `scripts/run-tests.sh` (#133).

### Changed
- Made `estimateMonthlyCost()` target-aware (Docker host, single EC2, EKS control plane, AWS NAT Gateway, scale-to-zero) (#133).
- Hardened `aws/ec2-single` IMDSv2 hop limit from `2` to `1` and bound VM runner metrics ports to `127.0.0.1` (#133).
- Improved Stack Builder accessibility (WAI-ARIA keyboard tab navigation, modal focus trapping, keyboard-activatable diagram preview) and updated stale "Image Builder" labels to "Stack Builder" (#133).
- Removed undocumented webhook scaling variables from `PRODUCTION_FEATURES.md` in favor of Kubernetes scale-to-zero guidance (#133).

### Fixed
- Fixed Stack Builder URL sharing (`buildShareUrl` / `loadStateFromUrl`) for `aws-ec2`, `aws-eks`, `azure-aks`, and `ephemeral=false` (#133).
- Removed duplicate `modules/aws-asg` and `modules/azure-vmss` entries in `.github/workflows/terraform-validation.yml` (#133).
- Added `docs/js/diagram.js` to the `node --check` step in `.github/workflows/pages.yml` (#133).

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
