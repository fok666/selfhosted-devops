#!/usr/bin/env bash
# Unified, token-efficient lint runner for selfhosted-devops.
# Usage:
#   ./scripts/lint.sh              # lint all checks
#   ./scripts/lint.sh --changed    # lint only checks relevant to changed files
#   ./scripts/lint.sh --fix        # auto-format Terraform before checking

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
REPO_ROOT="$(cd "$SCRIPT_DIR/.." && pwd)"
cd "$REPO_ROOT"

MODE="all"
FIX=false
for arg in "$@"; do
  case "$arg" in
    --changed) MODE="changed" ;;
    --all) MODE="all" ;;
    --fix) FIX=true ;;
    -h|--help)
      sed -n '2,7p' "$0"
      exit 0
      ;;
    *)
      echo "Unknown option: $arg" >&2
      exit 2
      ;;
  esac
done

FAILURES=0
SKIPPED=0

run_check() {
  local name="$1"
  shift
  local out
  if out=$("$@" 2>&1); then
    printf '[PASS] %s\n' "$name"
  else
    printf '[FAIL] %s\n' "$name"
    printf '%s\n' "$out" | head -n 60
    FAILURES=$((FAILURES + 1))
  fi
}

skip_check() {
  local name="$1"
  local reason="$2"
  printf '[SKIP] %s (%s)\n' "$name" "$reason"
  SKIPPED=$((SKIPPED + 1))
}

has_changed() {
  local pattern="$1"
  if [ "$MODE" = "all" ]; then
    return 0
  fi
  grep -Eq "$pattern" <<< "$CHANGED_FILES"
}

CHANGED_FILES=""
if [ "$MODE" = "changed" ]; then
  BASE_REF=""
  if git rev-parse --verify origin/main >/dev/null 2>&1; then
    BASE_REF="origin/main"
  elif git rev-parse --verify main >/dev/null 2>&1; then
    BASE_REF="main"
  fi
  CHANGED_FILES=$(
    {
      if [ -n "$BASE_REF" ]; then
        git diff --name-only "$BASE_REF"...HEAD 2>/dev/null || true
      fi
      git diff --name-only 2>/dev/null || true
      git diff --name-only --cached 2>/dev/null || true
      git ls-files --others --exclude-standard 2>/dev/null || true
    } | sort -u
  )
  if [ -z "$CHANGED_FILES" ]; then
    echo "No changed files detected; running all checks."
    MODE="all"
  fi
fi

# 1. GitHub Actions workflow linting
if has_changed '^\.github/workflows/'; then
  if command -v actionlint >/dev/null 2>&1; then
    run_check "actionlint" actionlint -no-color -oneline \
      -ignore 'shellcheck reported issue in this script: SC[0-9]+:(info|style):'
  else
    skip_check "actionlint" "not installed"
  fi
fi

# 2. YAML linting (workflows, kubernetes manifests, cloud-init)
if has_changed '\.(yml|yaml)$|^\.yamllint'; then
  if command -v yamllint >/dev/null 2>&1; then
    run_check "yamllint" yamllint -f parsable -c .yamllint --strict \
      .github/workflows kubernetes/ azure/*/cloud-init.yaml single-host/docker-compose.yml
  else
    skip_check "yamllint" "not installed"
  fi
fi

# 3. Shell scripts linting
if has_changed '\.sh$'; then
  if command -v shellcheck >/dev/null 2>&1; then
    SH_FILES=()
    while IFS= read -r f; do
      SH_FILES+=("$f")
    done < <(
      find . \( -path './.git' -o -path './.terraform' -o -path './node_modules' \) -prune \
        -o -type f -name '*.sh' -print | sort
    )
    if [ "${#SH_FILES[@]}" -gt 0 ]; then
      run_check "shellcheck" shellcheck -f gcc -x "${SH_FILES[@]}"
    fi
  else
    skip_check "shellcheck" "not installed"
  fi
fi

# 4. Terraform formatting & linting
if has_changed '\.(tf|tfvars|hcl)$'; then
  if command -v terraform >/dev/null 2>&1; then
    if [ "$FIX" = true ]; then
      terraform fmt -recursive >/dev/null
    fi
    run_check "terraform fmt" terraform fmt -check -recursive -diff
  else
    skip_check "terraform fmt" "terraform not installed"
  fi

  if command -v tflint >/dev/null 2>&1; then
    # shellcheck disable=SC2317,SC2329
    run_tflint() {
      tflint --config="$REPO_ROOT/.tflint.hcl" --init >/dev/null
      local dirs=(
        aws/azure-devops-agent aws/ec2-single aws/eks aws/github-runner aws/gitlab-runner
        azure/aks azure/azure-devops-agent azure/github-runner azure/gitlab-runner
        modules/aws-asg modules/azure-vmss
      )
      local rc=0
      for d in "${dirs[@]}"; do
        [ -d "$d" ] || continue
        if ! (cd "$d" && tflint --config="$REPO_ROOT/.tflint.hcl" --format=compact); then
          rc=1
        fi
      done
      return "$rc"
    }
    run_check "tflint" run_tflint
  else
    skip_check "tflint" "not installed"
  fi
fi

# 5. Stack Builder JS/CLI syntax & unit tests
if has_changed '^(docs/|bin/|scripts/.*\.mjs|package\.json)'; then
  if command -v node >/dev/null 2>&1; then
    run_check "node check" npm run --silent check
    run_check "node test" npm test --silent
  else
    skip_check "node check/test" "node not installed"
  fi
fi

printf '\nSummary: %d failed, %d skipped\n' "$FAILURES" "$SKIPPED"
exit "$FAILURES"
