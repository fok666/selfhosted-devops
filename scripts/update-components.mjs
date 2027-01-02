#!/usr/bin/env node
/**
 * Zero-dependency component version updater for selfhosted-devops.
 *
 * Updates non-Dependabot pinned versions across:
 *   - .tflint.hcl (tflint-ruleset-aws, tflint-ruleset-azurerm)
 *   - .github/workflows/*.yml (terraform_version, actionlint, semantic-release)
 *   - docs/js/catalog.js (pinned binary ARG defaults)
 *   - docs/js/generator.js (runner ARG defaults, generated CI action/image versions)
 *
 * Usage:
 *   node scripts/update-components.mjs [--check] [--summary-file <path>]
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

function stripLeadingV(tag) {
  return String(tag || '').trim().replace(/^v/, '');
}

function ensureLeadingV(tag) {
  const clean = stripLeadingV(tag);
  return clean ? `v${clean}` : '';
}

export function extractMajor(tag) {
  const match = stripLeadingV(tag).match(/^(\d+)/);
  if (!match) throw new Error(`Cannot parse major version from "${tag}"`);
  return match[1];
}

export function extractMinorConstraint(tag) {
  const match = stripLeadingV(tag).match(/^(\d+)\.(\d+)/);
  if (!match) throw new Error(`Cannot parse major.minor from "${tag}"`);
  return `~${match[1]}.${match[2]}.0`;
}

async function fetchText(url, options = {}) {
  const res = await fetch(url, options);
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  return res.text();
}

/**
 * Fetch latest GitHub release tag using the Releases redirect (rate-limit free)
 * with API fallback when GITHUB_TOKEN is provided.
 */
async function fetchGitHubLatestRelease(repo, token = process.env.GITHUB_TOKEN || '') {
  if (token) {
    const res = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
      headers: {
        Accept: 'application/vnd.github+json',
        Authorization: `Bearer ${token}`,
        'User-Agent': 'selfhosted-devops-component-updater'
      }
    });
    if (res.ok) {
      const data = await res.json();
      if (data?.tag_name) return String(data.tag_name).trim();
    }
  }

  const res = await fetch(`https://github.com/${repo}/releases/latest`, {
    method: 'HEAD',
    redirect: 'manual',
    headers: { 'User-Agent': 'selfhosted-devops-component-updater' }
  });
  const location = res.headers.get('location') || '';
  const match = location.match(/\/releases\/tag\/([^/?#]+)$/);
  if (!match) {
    throw new Error(`Unable to resolve latest release tag for ${repo} (status=${res.status}, location=${location})`);
  }
  return decodeURIComponent(match[1]).trim();
}

async function fetchNpmLatest(pkg) {
  const raw = await fetchText(`https://registry.npmjs.org/${encodeURIComponent(pkg)}/latest`, {
    headers: { 'User-Agent': 'selfhosted-devops-component-updater' }
  });
  const data = JSON.parse(raw);
  if (!data?.version) throw new Error(`Missing version in npm response for ${pkg}`);
  return String(data.version).trim();
}

async function fetchKubectlStable() {
  const tag = (await fetchText('https://dl.k8s.io/release/stable.txt')).trim();
  if (!/^v\d+\.\d+\.\d+$/.test(tag)) {
    throw new Error(`Unexpected kubectl stable version: "${tag}"`);
  }
  return tag;
}

async function fetchDockerDindMajor() {
  const raw = await fetchText(
    'https://hub.docker.com/v2/repositories/library/docker/tags?page_size=50&name=-dind',
    { headers: { 'User-Agent': 'selfhosted-devops-component-updater' } }
  );
  const data = JSON.parse(raw);
  const majors = (data?.results || [])
    .map((r) => String(r.name || '').match(/^(\d+)-dind$/)?.[1])
    .filter(Boolean)
    .map((n) => Number.parseInt(n, 10));
  if (majors.length === 0) {
    throw new Error('Could not resolve latest docker:<major>-dind tag from Docker Hub');
  }
  return String(Math.max(...majors));
}

async function fetchCodeqlMajor(rootDir) {
  // Prefer reading Dependabot-managed major from terraform-validation.yml when available
  try {
    const wf = fs.readFileSync(path.join(rootDir, '.github/workflows/terraform-validation.yml'), 'utf8');
    const m = wf.match(/github\/codeql-action\/upload-sarif@v(\d+)/);
    if (m) return m[1];
  } catch {
    // Fall through to default
  }
  return '4';
}

export async function resolveLatestVersions(rootDir = DEFAULT_ROOT) {
  const entries = await Promise.all([
    fetchGitHubLatestRelease('terraform-linters/tflint-ruleset-aws').then((v) => ['tflintAws', stripLeadingV(v)]),
    fetchGitHubLatestRelease('terraform-linters/tflint-ruleset-azurerm').then((v) => ['tflintAzurerm', stripLeadingV(v)]),
    fetchGitHubLatestRelease('hashicorp/terraform').then((v) => ['terraform', stripLeadingV(v)]),
    fetchGitHubLatestRelease('rhysd/actionlint').then((v) => ['actionlint', stripLeadingV(v)]),
    fetchNpmLatest('semantic-release').then((v) => ['semanticRelease', v]),
    fetchNpmLatest('conventional-changelog-conventionalcommits').then((v) => ['conventionalChangelog', v]),
    fetchGitHubLatestRelease('gruntwork-io/terragrunt').then((v) => ['terragrunt', ensureLeadingV(v)]),
    fetchKubectlStable().then((v) => ['kubectl', ensureLeadingV(v)]),
    fetchGitHubLatestRelease('gitleaks/gitleaks').then((v) => ['gitleaks', stripLeadingV(v)]),
    fetchGitHubLatestRelease('sigstore/cosign').then((v) => ['cosign', ensureLeadingV(v)]),
    fetchGitHubLatestRelease('anchore/syft').then((v) => ['syft', stripLeadingV(v)]),
    fetchGitHubLatestRelease('hadolint/hadolint').then((v) => ['hadolint', ensureLeadingV(v)]),
    fetchGitHubLatestRelease('open-policy-agent/conftest').then((v) => ['conftest', stripLeadingV(v)]),
    fetchGitHubLatestRelease('getsops/sops').then((v) => ['sops', ensureLeadingV(v)]),
    fetchGitHubLatestRelease('actions/runner').then((v) => ['githubRunner', stripLeadingV(v)]),
    fetchGitHubLatestRelease('microsoft/azure-pipelines-agent').then((v) => ['azpAgent', stripLeadingV(v)]),
    fetchGitHubLatestRelease('actions/checkout').then((v) => ['actionCheckoutMajor', extractMajor(v)]),
    fetchGitHubLatestRelease('docker/setup-qemu-action').then((v) => ['actionQemuMajor', extractMajor(v)]),
    fetchGitHubLatestRelease('docker/setup-buildx-action').then((v) => ['actionBuildxMajor', extractMajor(v)]),
    fetchGitHubLatestRelease('docker/login-action').then((v) => ['actionLoginMajor', extractMajor(v)]),
    fetchGitHubLatestRelease('docker/build-push-action').then((v) => ['actionBuildPushMajor', extractMajor(v)]),
    fetchGitHubLatestRelease('aquasecurity/trivy-action').then((v) => ['actionTrivy', ensureLeadingV(v)]),
    fetchGitHubLatestRelease('sigstore/cosign-installer').then((v) => ['actionCosignMajor', extractMajor(v)]),
    fetchCodeqlMajor(rootDir).then((v) => ['actionCodeqlMajor', v]),
    fetchDockerDindMajor().then((v) => ['dockerMajor', v])
  ]);
  return Object.fromEntries(entries);
}

function replaceRule(content, regex, nextVal, label, relPath, changes) {
  let matched = false;
  const updated = content.replace(regex, (full, prefix, current, suffix) => {
    matched = true;
    if (current !== nextVal) {
      changes.push({ file: relPath, component: label, from: current, to: nextVal });
      return `${prefix}${nextVal}${suffix}`;
    }
    return full;
  });
  if (!matched) {
    throw new Error(`Pattern for "${label}" did not match in ${relPath}`);
  }
  return updated;
}

/**
 * Pure transformation over repo file contents. Returns updated files map and change records.
 */
export function applyComponentUpdates(filesMap, versions) {
  const updatedFiles = { ...filesMap };
  const changes = [];

  const updateFile = (relPath, rules) => {
    let text = updatedFiles[relPath];
    if (typeof text !== 'string') return;
    for (const [regex, nextVal, label] of rules) {
      text = replaceRule(text, regex, nextVal, label, relPath, changes);
    }
    updatedFiles[relPath] = text;
  };

  // 1. .tflint.hcl
  updateFile('.tflint.hcl', [
    [
      /(plugin "aws" \{\s*\n\s*enabled = true\s*\n\s*version = ")([^"]+)(")/,
      versions.tflintAws,
      'tflint-ruleset-aws'
    ],
    [
      /(plugin "azurerm" \{\s*\n\s*enabled = true\s*\n\s*version = ")([^"]+)(")/,
      versions.tflintAzurerm,
      'tflint-ruleset-azurerm'
    ]
  ]);

  // 2. GitHub Workflows (terraform_version, actionlint, semantic-release)
  const tfConstraint = extractMinorConstraint(versions.terraform);
  for (const wf of [
    '.github/workflows/terraform-validation.yml',
    '.github/workflows/pre-commit.yml',
    '.github/workflows/release.yml'
  ]) {
    updateFile(wf, [
      [/(terraform_version:\s*)(~[0-9]+\.[0-9]+\.0)(\s*)/g, tfConstraint, 'terraform_version']
    ]);
  }

  updateFile('.github/workflows/pre-commit.yml', [
    [
      /(bash <\(curl -fsSL "\$ACTIONLINT_SCRIPT"\) )([0-9]+\.[0-9]+\.[0-9]+)( \/usr\/local\/bin)/,
      versions.actionlint,
      'actionlint'
    ]
  ]);

  updateFile('.github/workflows/release.yml', [
    [
      /(semantic-release@\^)([0-9]+\.0\.0)(\s*\\)/g,
      `${extractMajor(versions.semanticRelease)}.0.0`,
      'semantic-release'
    ],
    [
      /(conventional-changelog-conventionalcommits@\^)([0-9]+\.0\.0)(\s*)/g,
      `${extractMajor(versions.conventionalChangelog)}.0.0`,
      'conventional-changelog-conventionalcommits'
    ]
  ]);

  // 3. docs/js/catalog.js (Stack Builder pinned tool defaults)
  updateFile('docs/js/catalog.js', [
    [/(versionPin: \{ arg: 'TERRAGRUNT_VERSION', default: ')([^']+)(' \})/, versions.terragrunt, 'TERRAGRUNT_VERSION'],
    [/(versionPin: \{ arg: 'KUBECTL_VERSION', default: ')([^']+)(' \})/, versions.kubectl, 'KUBECTL_VERSION'],
    [/(versionPin: \{ arg: 'GITLEAKS_VERSION', default: ')([^']+)(' \})/, versions.gitleaks, 'GITLEAKS_VERSION'],
    [/(versionPin: \{ arg: 'COSIGN_VERSION', default: ')([^']+)(' \})/, versions.cosign, 'COSIGN_VERSION'],
    [/(versionPin: \{ arg: 'SYFT_VERSION', default: ')([^']+)(' \})/, versions.syft, 'SYFT_VERSION'],
    [/(versionPin: \{ arg: 'HADOLINT_VERSION', default: ')([^']+)(' \})/, versions.hadolint, 'HADOLINT_VERSION'],
    [/(versionPin: \{ arg: 'CONFTEST_VERSION', default: ')([^']+)(' \})/, versions.conftest, 'CONFTEST_VERSION'],
    [/(versionPin: \{ arg: 'SOPS_VERSION', default: ')([^']+)(' \})/, versions.sops, 'SOPS_VERSION']
  ]);

  // 4. docs/js/generator.js (runner pin defaults & generated CI templates)
  updateFile('docs/js/generator.js', [
    [/(arg: 'GITHUB_RUNNER_VERSION', default: ')([0-9]+\.[0-9]+\.[0-9]+)(')/, versions.githubRunner, 'GITHUB_RUNNER_VERSION'],
    [/(arg: 'AZP_AGENT_VERSION', default: ')([0-9]+\.[0-9]+\.[0-9]+)(')/, versions.azpAgent, 'AZP_AGENT_VERSION'],
    [/(uses: actions\/checkout@)(v\d+)(\s)/, `v${versions.actionCheckoutMajor}`, 'generated actions/checkout'],
    [/(uses: docker\/setup-qemu-action@)(v\d+)(\s)/, `v${versions.actionQemuMajor}`, 'generated docker/setup-qemu-action'],
    [/(uses: docker\/setup-buildx-action@)(v\d+)(\s)/, `v${versions.actionBuildxMajor}`, 'generated docker/setup-buildx-action'],
    [/(uses: docker\/login-action@)(v\d+)(\s)/, `v${versions.actionLoginMajor}`, 'generated docker/login-action'],
    [/(uses: docker\/build-push-action@)(v\d+)(\s)/, `v${versions.actionBuildPushMajor}`, 'generated docker/build-push-action'],
    [/(uses: aquasecurity\/trivy-action@)([^\s]+)(\s)/, versions.actionTrivy, 'generated aquasecurity/trivy-action'],
    [/(uses: github\/codeql-action\/upload-sarif@)(v\d+)(\s)/, `v${versions.actionCodeqlMajor}`, 'generated github/codeql-action'],
    [/(uses: sigstore\/cosign-installer@)(v\d+)(\s)/, `v${versions.actionCosignMajor}`, 'generated sigstore/cosign-installer'],
    [/(image: docker:)(\d+)(-cli)/, versions.dockerMajor, 'generated gitlab docker-cli'],
    [/(-\s+docker:)(\d+)(-dind)/, versions.dockerMajor, 'generated gitlab docker-dind'],
    [/(image: gcr\.io\/projectsigstore\/cosign:)(v[0-9]+\.[0-9]+\.[0-9]+)(\s)/, versions.cosign, 'generated gitlab cosign']
  ]);

  return { updatedFiles, changes };
}

export function formatSummaryMarkdown(changes) {
  if (changes.length === 0) {
    return 'All tracked component versions are already up to date.\n';
  }
  // Deduplicate identical (file, component, from, to) entries from global regexes
  const seen = new Set();
  const unique = [];
  for (const c of changes) {
    const key = `${c.file}|${c.component}|${c.from}|${c.to}`;
    if (!seen.has(key)) {
      seen.add(key);
      unique.push(c);
    }
  }
  const lines = [
    '| File | Component | Previous | Updated |',
    '| --- | --- | --- | --- |',
    ...unique.map((c) => `| \`${c.file}\` | \`${c.component}\` | \`${c.from}\` | \`${c.to}\` |`),
    ''
  ];
  return lines.join('\n');
}

const TARGET_FILES = [
  '.tflint.hcl',
  '.github/workflows/terraform-validation.yml',
  '.github/workflows/pre-commit.yml',
  '.github/workflows/release.yml',
  'docs/js/catalog.js',
  'docs/js/generator.js'
];

async function main() {
  const args = process.argv.slice(2);
  const checkOnly = args.includes('--check');
  const summaryIdx = args.indexOf('--summary-file');
  const summaryFile = summaryIdx !== -1 ? args[summaryIdx + 1] : null;

  const versions = await resolveLatestVersions(DEFAULT_ROOT);
  const filesMap = {};
  for (const relPath of TARGET_FILES) {
    const fullPath = path.join(DEFAULT_ROOT, relPath);
    if (fs.existsSync(fullPath)) {
      filesMap[relPath] = fs.readFileSync(fullPath, 'utf8');
    }
  }

  const { updatedFiles, changes } = applyComponentUpdates(filesMap, versions);
  const summary = formatSummaryMarkdown(changes);

  if (!checkOnly && changes.length > 0) {
    for (const relPath of TARGET_FILES) {
      if (updatedFiles[relPath] !== filesMap[relPath]) {
        fs.writeFileSync(path.join(DEFAULT_ROOT, relPath), updatedFiles[relPath], 'utf8');
      }
    }
  }

  if (summaryFile) {
    fs.writeFileSync(summaryFile, summary, 'utf8');
  }

  process.stdout.write(summary);
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  main().catch((err) => {
    console.error(`Error updating components: ${err.message}`);
    process.exit(1);
  });
}
