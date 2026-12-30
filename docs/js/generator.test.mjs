import test from 'node:test';
import assert from 'node:assert/strict';
import * as catalog from './catalog.js';
import {
  estimateMonthlyCost,
  estimateSizeMb,
  generateCiPipeline,
  generateCommands,
  generateDockerfile,
  generateStackBundleFiles,
  generateTerraformStack,
  normalizeConfig,
  resolveComponents,
  sanitizeAptPackages,
  sanitizeTag
} from './generator.js';
import { highlightCode } from './highlight.js';
import { validateConfig } from './validator.js';
import { createZip } from './zip.js';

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

test('generateTerraformStack outputs accurate variables for all 6 cloud/runner combinations', () => {
  for (const cloud of ['aws', 'azure']) {
    for (const runner of ['github-runner', 'gitlab-runner', 'azure-devops-agent']) {
      const stack = generateTerraformStack({
        runner,
        platforms: ['linux/arm64'],
        infra: {
          cloud,
          tier: 'production',
          useSpot: true,
          privateNetwork: true,
          distributedCache: true,
          centralizedLogging: true,
          runnerMonitoring: true
        }
      });
      assert.equal(stack.directory, `${cloud}/${runner}`);
      assert.match(stack.tfvars, /docker_image = "/);
      assert.match(stack.tfvars, /use_spot_instances = true/);
      assert.match(stack.tfvars, /enable_distributed_cache   = true/);
      assert.match(stack.tfvars, /enable_centralized_logging = true/);
      assert.match(stack.tfvars, /enable_runner_monitoring   = true/);
      if (cloud === 'aws') {
        assert.match(stack.tfvars, /aws_region/);
        assert.match(stack.tfvars, /enable_imdsv2               = true/);
        assert.match(stack.tfvars, /t4g\.large/);
      } else {
        assert.match(stack.tfvars, /location/);
        assert.match(stack.tfvars, /Standard_D2ps_v5/);
      }
      assert.match(stack.deployCmd, new RegExp(`cd ${cloud}/${runner}`));
    }
  }
});

test('estimateMonthlyCost reflects Spot and ARM64 savings', () => {
  const onDemandAmd = estimateMonthlyCost({
    platforms: ['linux/amd64'],
    infra: { cloud: 'aws', tier: 'production', useSpot: false }
  });
  const spotArm = estimateMonthlyCost({
    platforms: ['linux/arm64'],
    infra: { cloud: 'aws', tier: 'production', useSpot: true }
  });
  assert.ok(spotArm.low < onDemandAmd.low, 'Spot ARM64 must be cheaper than On-Demand AMD64');
  assert.equal(spotArm.instanceType, 't4g.large');
});

test('generateCiPipeline outputs build, Trivy scan, Syft SBOM, and Cosign signing for all runners', () => {
  const expectedFiles = {
    'github-runner': '.github/workflows/build-runner-image.yml',
    'gitlab-runner': '.gitlab-ci.yml',
    'azure-devops-agent': 'azure-pipelines.yml'
  };
  for (const [runner, expectedName] of Object.entries(expectedFiles)) {
    const ci = generateCiPipeline({
      runner,
      platforms: ['linux/amd64', 'linux/arm64'],
      imageTag: 'devsecops-v1'
    });
    assert.equal(ci.filename, expectedName);
    assert.match(ci.content, /linux\/amd64,linux\/arm64/);
    assert.match(ci.content, /trivy/i);
    assert.match(ci.content, /syft/i);
    assert.match(ci.content, /cosign sign --yes/);
  }
});

test('generateStackBundleFiles and createZip build a valid PKZIP archive with all 4 files', () => {
  const files = generateStackBundleFiles({
    runner: 'github-runner',
    infra: { cloud: 'aws', tier: 'production' }
  });
  assert.equal(files.length, 4);
  const names = files.map((f) => f.name);
  assert.deepEqual(names, [
    'Dockerfile',
    'aws/github-runner/terraform.tfvars',
    '.github/workflows/build-runner-image.yml',
    'README.md'
  ]);

  const zipBytes = createZip(files);
  assert.ok(zipBytes instanceof Uint8Array);
  // Local file header signature PK\x03\x04
  assert.equal(zipBytes[0], 0x50);
  assert.equal(zipBytes[1], 0x4b);
  assert.equal(zipBytes[2], 0x03);
  assert.equal(zipBytes[3], 0x04);
  // End of central directory signature PK\x05\x06 at tail - 22
  const eocdOffset = zipBytes.length - 22;
  assert.equal(zipBytes[eocdOffset], 0x50);
  assert.equal(zipBytes[eocdOffset + 1], 0x4b);
  assert.equal(zipBytes[eocdOffset + 2], 0x05);
  assert.equal(zipBytes[eocdOffset + 3], 0x06);

  const ascii = new TextDecoder('latin1').decode(zipBytes);
  for (const name of names) {
    assert.ok(ascii.includes(name), `ZIP archive should contain ${name}`);
  }
});

test('highlightCode escapes HTML and emits syntax tokens for all 4 languages', () => {
  const dfHtml = highlightCode('# comment\nFROM ubuntu:24.04\nRUN echo "<script>" --flag $VAR', 'dockerfile');
  assert.doesNotMatch(dfHtml, /<script>/);
  assert.match(dfHtml, /&lt;script&gt;/);
  assert.match(dfHtml, /<span class="hl-comment"># comment<\/span>/);
  assert.match(dfHtml, /<span class="hl-keyword">FROM<\/span>/);
  assert.match(dfHtml, /<span class="hl-var">\$VAR<\/span>/);

  const hclHtml = highlightCode('github_token = "<REPLACE_WITH_GITHUB_TOKEN>" # secret\nuse_spot_instances = true', 'hcl');
  assert.match(hclHtml, /<span class="hl-key">github_token<\/span>/);
  assert.match(hclHtml, /<span class="hl-placeholder">"&lt;REPLACE_WITH_GITHUB_TOKEN&gt;"<\/span>/);
  assert.match(hclHtml, /<span class="hl-bool">true<\/span>/);

  const yamlHtml = highlightCode('name: Build\nimage: ${{ env.REGISTRY }}', 'yaml');
  assert.match(yamlHtml, /<span class="hl-key">name<\/span>/);
  assert.match(yamlHtml, /<span class="hl-var">\$\{\{ env\.REGISTRY \}\}<\/span>/);

  const bashHtml = highlightCode('docker build --platform linux/amd64 -t app:v1 .', 'bash');
  assert.match(bashHtml, /<span class="hl-keyword">docker<\/span>/);
  assert.match(bashHtml, /<span class="hl-flag">--platform<\/span>/);
});

test('validateConfig reports error modes for insecure/risky options and passes hardened config', () => {
  const risky = validateConfig({
    runner: 'github-runner',
    nonRoot: false,
    ephemeral: false,
    pinVersions: false,
    imageTag: 'latest',
    extraAptPackages: 'make;rm -rf /',
    components: ['docker-cli'],
    infra: {
      cloud: 'aws',
      tier: 'production',
      useSpot: true,
      privateNetwork: false,
      centralizedLogging: false
    }
  });
  assert.equal(risky.status, 'error');
  const ids = risky.findings.map((f) => f.id);
  for (const expectedId of ['INPUT-001', 'SEC-001', 'NET-001', 'SEC-002', 'SEC-003', 'SEC-004', 'SEC-005', 'OPS-001', 'OPS-002', 'OPS-003']) {
    assert.ok(ids.includes(expectedId), `Expected finding ${expectedId}`);
  }
  for (const finding of risky.findings) {
    assert.ok(finding.errorMode && finding.errorMode.length > 20, `Finding ${finding.id} must describe errorMode`);
    assert.ok(finding.remediation && finding.remediation.length > 10, `Finding ${finding.id} must include remediation`);
    assert.match(finding.refUrl, /^https:\/\/.+/);
  }

  const hardened = validateConfig({
    runner: 'github-runner',
    nonRoot: true,
    ephemeral: true,
    pinVersions: true,
    imageTag: 'devsecops-v1',
    platforms: ['linux/amd64'],
    components: ['podman', 'trivy'],
    infra: {
      cloud: 'aws',
      tier: 'production',
      useSpot: true,
      privateNetwork: true,
      centralizedLogging: true
    }
  });
  assert.equal(hardened.status, 'pass');
  assert.equal(hardened.counts.error, 0);
  assert.equal(hardened.counts.warning, 0);
  assert.equal(hardened.findings.length, 0);
});

test('every catalog option includes a documented best-practice reference', () => {
  const groups = [
    ['RUNNERS', Object.values(catalog.RUNNERS)],
    ['BASE_IMAGES', Object.values(catalog.BASE_IMAGES)],
    ['PLATFORMS', catalog.PLATFORMS],
    ['COMPONENTS', Object.values(catalog.COMPONENTS)],
    ['PRESETS', Object.values(catalog.PRESETS)],
    ['SECURITY_OPTIONS', Object.entries(catalog.SECURITY_OPTIONS).map(([id, bestPractice]) => ({ id, bestPractice }))],
    ['CLOUD_PROVIDERS', Object.values(catalog.CLOUD_PROVIDERS)],
    ['SIZING_TIERS', Object.values(catalog.SIZING_TIERS)],
    ['INFRA_OPTIONS', Object.entries(catalog.INFRA_OPTIONS).map(([id, bestPractice]) => ({ id, bestPractice }))]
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
