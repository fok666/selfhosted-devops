import test from 'node:test';
import assert from 'node:assert/strict';
import * as catalog from './catalog.js';
import {
  estimateSizeMb,
  generateCommands,
  generateDockerfile,
  normalizeConfig,
  resolveComponents,
  sanitizeAptPackages,
  sanitizeTag
} from './generator.js';

test('resolveComponents includes required dependencies and preserves catalog order', () => {
  const resolved = resolveComponents(['az-pwsh', 'terraform']);
  assert.ok(resolved.includes('powershell'), 'az-pwsh must pull in powershell');
  assert.ok(resolved.includes('az-pwsh'));
  assert.ok(resolved.includes('terraform'));
  assert.ok(
    resolved.indexOf('powershell') < resolved.indexOf('az-pwsh'),
    'powershell must appear before az-pwsh'
  );
});

test('sanitizeAptPackages keeps valid names and rejects injection payloads', () => {
  const { valid, rejected } = sanitizeAptPackages('make, gcc;rm -rf / ripgrep $(whoami) make');
  assert.deepEqual(valid, ['make', 'ripgrep']);
  assert.deepEqual(rejected, ['gcc;rm', '-rf', '/', '$(whoami)']);
});

test('sanitizeTag strips unsafe characters and falls back to custom', () => {
  assert.equal(sanitizeTag('custom-iac_1.0'), 'custom-iac_1.0');
  assert.equal(sanitizeTag('bad tag;rm -rf /'), 'bad-tag-rm--rf--');
  assert.equal(sanitizeTag('///'), 'custom');
});

test('generateCommands outputs docker_image Terraform variable for all runners', () => {
  for (const runner of ['github-runner', 'gitlab-runner', 'azure-devops-agent']) {
    const cmds = generateCommands({ runner, imageTag: 'v1' });
    assert.match(cmds.tfSnippet, /^# Drop into .+\ndocker_image = "/m);
    assert.doesNotMatch(cmds.tfSnippet, /runner_docker_image/);
  }
});

test('generateDockerfile defaults TARGETARCH=amd64 and enforces least-privilege non-root', () => {
  const df = generateDockerfile({
    runner: 'github-runner',
    nonRoot: true,
    ephemeral: true,
    components: ['docker-cli', 'powershell']
  });
  assert.match(df, /ARG TARGETARCH=amd64/);
  assert.match(df, /USER runner/);
  assert.doesNotMatch(df, /NOPASSWD:ALL/);
  assert.match(df, /--ephemeral/);
  assert.match(df, /libicu-dev/);
  assert.match(df, /kill -TERM "\$\{RUNNER_PID\}"/);
});

test('gitlab-runner Dockerfile avoids exec so cleanup trap runs and handles glrt-* tokens', () => {
  const df = generateDockerfile({ runner: 'gitlab-runner', nonRoot: true });
  assert.doesNotMatch(df, /exec gitlab-runner run/);
  assert.match(df, /gitlab-runner run --config "\$\{CONFIG_FILE\}" --working-directory \/builds &/);
  assert.match(df, /glrt-\*/);
});

test('azure-devops-agent Dockerfile forwards signals and supports --once in ephemeral mode', () => {
  const df = generateDockerfile({ runner: 'azure-devops-agent', ephemeral: true });
  assert.match(df, /\.\/run\.sh --once &/);
  assert.match(df, /kill -TERM "\$\{AGENT_PID\}"/);
});

test('estimateSizeMb scales with selected components and extra apt packages', () => {
  const base = estimateSizeMb({ runner: 'github-runner', components: [] });
  const larger = estimateSizeMb({
    runner: 'github-runner',
    components: ['terraform'],
    extraAptPackages: 'ripgrep fd-find'
  });
  assert.ok(larger > base);
});

test('normalizeConfig falls back safely on invalid inputs', () => {
  const cfg = normalizeConfig({ runner: 'invalid', baseImage: 'invalid', platforms: [] });
  assert.equal(cfg.runner, 'github-runner');
  assert.equal(cfg.baseImage, 'ubuntu:24.04');
  assert.deepEqual(cfg.platforms, ['linux/amd64']);
});

test('gitlab-runner ephemeral mode uses run-single --max-builds 1', () => {
  const df = generateDockerfile({ runner: 'gitlab-runner', ephemeral: true });
  assert.match(df, /gitlab-runner run-single --max-builds 1 --config "\$\{CONFIG_FILE\}" --working-directory \/builds &/);
});

test('devsecops preset resolves checkov python dependency and includes all security scanners', () => {
  const resolved = resolveComponents(catalog.PRESETS.devsecops.components);
  for (const tool of ['trivy', 'gitleaks', 'cosign', 'syft', 'checkov', 'hadolint', 'conftest', 'sops-age', 'python']) {
    assert.ok(resolved.includes(tool), `devsecops preset should include ${tool}`);
  }
  const df = generateDockerfile({ baseImage: 'ubuntu:26.04', components: resolved });
  assert.match(df, /^FROM ubuntu:26\.04$/m);
  assert.match(df, /\/usr\/local\/bin\/gitleaks/);
  assert.match(df, /\/usr\/local\/bin\/cosign/);
  assert.match(df, /\/usr\/local\/bin\/syft/);
  assert.match(df, /\/usr\/local\/bin\/checkov/);
  assert.match(df, /\/usr\/local\/bin\/hadolint/);
  assert.match(df, /\/usr\/local\/bin\/conftest/);
});

test('pinVersions emits deterministic Dockerfile ARG version pins', () => {
  const df = generateDockerfile({
    runner: 'github-runner',
    components: ['kubectl', 'gitleaks', 'cosign', 'syft', 'hadolint', 'conftest', 'sops-age'],
    pinVersions: true
  });
  assert.match(df, /^ARG GITHUB_RUNNER_VERSION=/m);
  assert.match(df, /^ARG KUBECTL_VERSION=/m);
  assert.match(df, /^ARG GITLEAKS_VERSION=/m);
  assert.match(df, /^ARG COSIGN_VERSION=/m);
  assert.match(df, /^ARG SYFT_VERSION=/m);
  assert.match(df, /^ARG HADOLINT_VERSION=/m);
  assert.match(df, /^ARG CONFTEST_VERSION=/m);
  assert.match(df, /^ARG SOPS_VERSION=/m);
});

test('every catalog option includes a documented best-practice reference', () => {
  const groups = [
    ['RUNNERS', Object.values(catalog.RUNNERS)],
    ['BASE_IMAGES', Object.values(catalog.BASE_IMAGES)],
    ['PLATFORMS', catalog.PLATFORMS],
    ['COMPONENTS', Object.values(catalog.COMPONENTS)],
    ['PRESETS', Object.values(catalog.PRESETS)],
    ['SECURITY_OPTIONS', Object.entries(catalog.SECURITY_OPTIONS).map(([id, bestPractice]) => ({ id, bestPractice }))]
  ];

  for (const [groupName, items] of groups) {
    assert.ok(items.length > 0, `${groupName} should not be empty`);
    for (const item of items) {
      const bp = item.bestPractice;
      assert.ok(bp, `Missing bestPractice on ${groupName}:${item.id}`);
      assert.ok(bp.standard && bp.standard.length > 2, `Missing standard on ${groupName}:${item.id}`);
      assert.ok(bp.summary && bp.summary.length > 10, `Missing summary on ${groupName}:${item.id}`);
      assert.ok(bp.refLabel && bp.refLabel.length > 3, `Missing refLabel on ${groupName}:${item.id}`);
      assert.match(bp.refUrl, /^https:\/\/.+/, `Invalid refUrl on ${groupName}:${item.id}`);
    }
  }
});
