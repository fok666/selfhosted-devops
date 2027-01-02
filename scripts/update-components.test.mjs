import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  applyComponentUpdates,
  extractMajor,
  extractMinorConstraint,
  formatSummaryMarkdown
} from './update-components.mjs';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const REPO_ROOT = path.resolve(__dirname, '..');

test('extractMajor and extractMinorConstraint parse semver tags cleanly', () => {
  assert.equal(extractMajor('v7.0.1'), '7');
  assert.equal(extractMajor('26.0.3'), '26');
  assert.equal(extractMinorConstraint('v1.18.2'), '~1.18.0');
  assert.throws(() => extractMajor('invalid'));
  assert.throws(() => extractMinorConstraint('v1'));
});

test('applyComponentUpdates matches every tracked file in the repository and updates all pins', () => {
  const targetFiles = [
    '.tflint.hcl',
    '.github/workflows/terraform-validation.yml',
    '.github/workflows/pre-commit.yml',
    '.github/workflows/release.yml',
    'docs/js/catalog.js',
    'docs/js/generator.js'
  ];

  const filesMap = {};
  for (const rel of targetFiles) {
    filesMap[rel] = fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
  }

  const nextVersions = {
    tflintAws: '9.99.0',
    tflintAzurerm: '8.88.0',
    terraform: '1.99.4',
    actionlint: '9.8.7',
    semanticRelease: '99.1.0',
    conventionalChangelog: '88.2.0',
    terragrunt: 'v9.1.0',
    kubectl: 'v1.99.0',
    gitleaks: '9.2.0',
    cosign: 'v9.3.0',
    syft: '9.4.0',
    hadolint: 'v9.5.0',
    conftest: '9.6.0',
    sops: 'v9.7.0',
    githubRunner: '9.10.0',
    azpAgent: '9.11.0',
    actionCheckoutMajor: '9',
    actionQemuMajor: '9',
    actionBuildxMajor: '9',
    actionLoginMajor: '9',
    actionBuildPushMajor: '9',
    actionTrivy: 'v9.12.0',
    actionCodeqlMajor: '9',
    actionCosignMajor: '9',
    dockerMajor: '99'
  };

  const { updatedFiles, changes } = applyComponentUpdates(filesMap, nextVersions);

  assert.ok(changes.length >= 20, `Expected at least 20 updates, got ${changes.length}`);
  assert.match(updatedFiles['.tflint.hcl'], /version = "9\.99\.0"/);
  assert.match(updatedFiles['.tflint.hcl'], /version = "8\.88\.0"/);
  assert.match(updatedFiles['.github/workflows/terraform-validation.yml'], /terraform_version: ~1\.99\.0/);
  assert.match(updatedFiles['.github/workflows/pre-commit.yml'], /\$ACTIONLINT_SCRIPT"\) 9\.8\.7 \/usr\/local\/bin/);
  assert.match(updatedFiles['.github/workflows/release.yml'], /semantic-release@\^99\.0\.0/);
  assert.match(updatedFiles['.github/workflows/release.yml'], /conventional-changelog-conventionalcommits@\^88\.0\.0/);
  assert.match(updatedFiles['docs/js/catalog.js'], /KUBECTL_VERSION', default: 'v1\.99\.0'/);
  assert.match(updatedFiles['docs/js/generator.js'], /arg: 'GITHUB_RUNNER_VERSION', default: '9\.10\.0'/);
  assert.match(updatedFiles['docs/js/generator.js'], /arg: 'AZP_AGENT_VERSION', default: '9\.11\.0'/);
  assert.match(updatedFiles['docs/js/generator.js'], /uses: aquasecurity\/trivy-action@v9\.12\.0/);
  assert.match(updatedFiles['docs/js/generator.js'], /image: docker:99-cli/);
  assert.match(updatedFiles['docs/js/generator.js'], /- docker:99-dind/);
  assert.match(updatedFiles['docs/js/generator.js'], /gcr\.io\/projectsigstore\/cosign:v9\.3\.0/);

  // Idempotency: re-applying with same versions produces zero changes
  const second = applyComponentUpdates(updatedFiles, nextVersions);
  assert.equal(second.changes.length, 0);

  const md = formatSummaryMarkdown(changes);
  assert.match(md, /\| File \| Component \| Previous \| Updated \|/);
  assert.match(formatSummaryMarkdown([]), /already up to date/);
});
