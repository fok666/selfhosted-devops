# Contributing to `selfhosted-devops`

Thanks for your interest in contributing. This guide covers how the repository is organized, how to test changes locally, and what we look for in pull requests.

## Repository Scope & Ecosystem

This repository contains Terraform Infrastructure as Code (`aws/`, `azure/`, `modules/`), Kubernetes manifests (`kubernetes/`), single-host Docker Compose configs (`single-host/`), and the Interactive Stack Builder (`docs/`).

If your change is specific to a runner Docker image or host/spot monitor script, open the issue or pull request in the corresponding sibling repository:

| Repository | Scope |
| --- | --- |
| [`fok666/selfhosted-devops`](https://github.com/fok666/selfhosted-devops) | Terraform IaC, Kubernetes manifests, single-host Compose, Stack Builder UI |
| [`fok666/github-selfhosted-runner`](https://github.com/fok666/github-selfhosted-runner) | GitHub Actions runner Dockerfiles and host/spot scripts |
| [`fok666/gitlab-selfhosted-runner`](https://github.com/fok666/gitlab-selfhosted-runner) | GitLab Runner Dockerfiles and host/spot scripts |
| [`fok666/azure-devops-agent`](https://github.com/fok666/azure-devops-agent) | Azure DevOps agent Dockerfiles and host/spot scripts |

## Prerequisites

Install the tools relevant to the area you are changing:

- **Terraform** `>= 1.6.0` (required for `terraform test`; configs target `>= 1.5.0`)
- **Node.js** `>= 20` (for Stack Builder syntax checks and unit tests under `docs/js/`)
- **yamllint** (for Kubernetes manifests and cloud-init linting)
- **pre-commit** (optional, recommended: `pre-commit install`)

## Development Workflow

1. Fork the repository and create a branch from `main`:
   ```bash
   git checkout -b feat/short-description
   ```
   Use prefixes like `feat/`, `fix/`, `docs/`, `refactor/`, or `test/`.

2. Make your changes, keeping these project defaults intact:
   - **No secrets in Git**: Never commit real tokens, PATs, or private keys. Use placeholders (`<REPLACE_WITH_...>`) in examples and mark secret variables `sensitive = true`.
   - **Secure defaults**: Keep SSH disabled (`enable_ssh_access = false`), AWS IMDSv2 required (`enable_imdsv2 = true`), private networking by default, and encrypted disks.
   - **Cost-conscious defaults**: Preserve scale-to-zero (`min_instances = 0` / `min_size = 0`) and spot instance support where applicable.
   - **Multi-cloud consistency**: When adding a feature to AWS or Azure, consider whether the equivalent option belongs on the other cloud and in the Stack Builder (`docs/js/`).
   - **Zero external runtime dependencies in `docs/js/`**: The Stack Builder is pure vanilla ES modules served directly from GitHub Pages.

3. Run local checks before committing (see below).

4. Write clear commit messages following [Conventional Commits](https://www.conventionalcommits.org/):
   - `feat(aws): add mixed instance policy override`
   - `fix(pages): correct AKS architecture validation`
   - `docs: update Kubernetes rollout instructions`
   - `test(azure): add integration test for spot eviction`

5. Open a pull request against `main` using the PR template.

## Local Verification Commands

Run the checks that apply to your changes:

### Terraform (modules, `aws/`, `azure/`)

```bash
# Format check
terraform fmt -check -recursive

# Validate and run native Terraform tests (no cloud credentials required)
./scripts/run-tests.sh
```

To test a single module or target:

```bash
cd aws/github-runner
terraform init -backend=false
terraform validate
terraform test
```

### Interactive Stack Builder (`docs/`)

```bash
# Syntax check all ES modules
node --check docs/js/catalog.js docs/js/generator.js docs/js/highlight.js docs/js/validator.js docs/js/zip.js docs/js/app.js

# Run unit tests
node --test docs/js/generator.test.mjs

# Preview locally
python3 -m http.server -d docs 8080
```

### YAML & Pre-Commit

```bash
# Lint Kubernetes manifests and cloud-init files
yamllint -c .yamllint kubernetes/ azure/*/cloud-init.yaml

# Run all pre-commit hooks
pre-commit run --all-files
```

Note: See [YAML_LINTING.md](YAML_LINTING.md) for known `yamllint` false positives inside cloud-init heredoc blocks.

## Documentation Guidelines

- Keep documentation concise, accurate, and aligned with actual variable names and file paths.
- Update `terraform.tfvars.example` and relevant docs (`README.md`, `QUICKSTART.md`, `SECURITY.md`, etc.) when adding or renaming variables.
- Avoid placeholder dates or marketing filler.

## Reporting Bugs & Requesting Features

- Use the [Bug Report](https://github.com/fok666/selfhosted-devops/issues/new?template=bug_report.yml) or [Feature Request](https://github.com/fok666/selfhosted-devops/issues/new?template=feature_request.yml) issue templates.
- For security vulnerabilities, do **not** open a public issue. Follow the disclosure process in [SECURITY.md](SECURITY.md).

## Code of Conduct

All contributors are expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).
