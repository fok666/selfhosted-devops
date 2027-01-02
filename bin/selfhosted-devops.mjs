#!/usr/bin/env node
/**
 * Zero-dependency CLI for fok666/selfhosted-devops.
 *
 * Subcommands:
 *   init      Create a starter stack-spec.json
 *   validate  Validate a stack-spec.json against security & compatibility rules
 *   generate  Generate Dockerfile, IaC/K8s/Compose config, CI pipeline, SVG, and README
 */

import fs from 'node:fs';
import path from 'node:path';
import {
  generateStackBlueprint,
  generateStackBundleFiles,
  normalizeConfig,
  parseStackSpec
} from '../docs/js/generator.js';
import { validateConfig } from '../docs/js/validator.js';

const USAGE = `selfhosted-devops - Deterministic Self-Hosted CI/CD Runner Stack CLI

Usage:
  selfhosted-devops init [--runner <id>] [--target <id>] [--source <id>] [--profile <id>] [--out <file>]
  selfhosted-devops validate --spec <stack-spec.json> [--json]
  selfhosted-devops generate --spec <stack-spec.json> [--out <dir>]

Options:
  --runner <id>    github-runner | gitlab-runner | azure-devops-agent (default: github-runner)
  --target <id>    aws | aws-ec2 | aws-eks | azure | azure-aks | kubernetes | docker (default: kubernetes)
  --source <id>    fok666 | vendor | custom (default: fok666)
  --profile <id>   minimal | k8s | iac | iac-pwsh | full (default: k8s)
  --spec <file>    Path to stack-spec.json
  --out <path>     Output file (for init) or directory (for generate, default: ./generated-stack)
  --json           Output validation report as JSON
  -v, --version    Show CLI version
  -h, --help       Show this help message
`;

function getCliVersion() {
  const pkgPath = new URL('../package.json', import.meta.url);
  return JSON.parse(fs.readFileSync(pkgPath, 'utf8')).version;
}

function parseArgs(argv) {
  const args = { _: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token === '-h' || token === '--help') {
      args.help = true;
    } else if (token === '-v' || token === '--version') {
      args.version = true;
    } else if (token === '--json') {
      args.json = true;
    } else if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error(`Missing value for option --${key}`);
      }
      args[key] = next;
      i += 1;
    } else {
      args._.push(token);
    }
  }
  return args;
}

function cmdInit(args) {
  const cfg = normalizeConfig({
    runner: args.runner || 'github-runner',
    imageSource: args.source || 'fok666',
    fok666Profile: args.profile || 'k8s',
    ephemeral: true,
    nonRoot: true,
    infra: {
      deploymentTarget: args.target || 'kubernetes',
      scaleToZero: true
    }
  });
  const report = validateConfig(cfg);
  const blueprint = generateStackBlueprint(cfg, report);
  const outFile = path.resolve(args.out || 'stack-spec.json');
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, blueprint.json, 'utf8');
  console.log(`Wrote ${outFile} (${cfg.runner} -> ${cfg.infra.deploymentTarget}, status: ${report.status})`);
}

function loadSpecConfig(specPath) {
  if (!specPath) {
    throw new Error('Missing required option: --spec <stack-spec.json>');
  }
  const absPath = path.resolve(specPath);
  if (!fs.existsSync(absPath)) {
    throw new Error(`Spec file not found: ${absPath}`);
  }
  return parseStackSpec(fs.readFileSync(absPath, 'utf8'));
}

function cmdValidate(args) {
  const cfg = loadSpecConfig(args.spec);
  const report = validateConfig(cfg);
  if (args.json) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    console.log(`Status: ${report.status.toUpperCase()} (errors: ${report.counts.error}, warnings: ${report.counts.warning}, info: ${report.counts.info})`);
    for (const f of report.findings) {
      console.log(`  [${f.severity.toUpperCase()} ${f.id}] ${f.title}`);
      console.log(`    Fix: ${f.remediation}`);
    }
  }
  if (report.status === 'error') {
    process.exitCode = 1;
  }
}

function cmdGenerate(args) {
  const cfg = loadSpecConfig(args.spec);
  const report = validateConfig(cfg);
  const files = generateStackBundleFiles(cfg, report);
  const outDir = path.resolve(args.out || 'generated-stack');
  fs.mkdirSync(outDir, { recursive: true });

  for (const file of files) {
    const dest = path.resolve(outDir, file.name);
    if (!dest.startsWith(outDir + path.sep) && dest !== outDir) {
      throw new Error(`Refusing to write outside output directory: ${file.name}`);
    }
    fs.mkdirSync(path.dirname(dest), { recursive: true });
    fs.writeFileSync(dest, file.content, 'utf8');
    console.log(`  wrote ${path.relative(process.cwd(), dest)}`);
  }

  console.log(`Generated ${files.length} files in ${outDir} (verification: ${report.status})`);
  if (report.status === 'error') {
    console.error('Warning: stack-spec has verification errors. Run "selfhosted-devops validate --spec <file>" for details.');
    process.exitCode = 1;
  }
}

try {
  const args = parseArgs(process.argv.slice(2));
  const cmd = args._[0];
  if (args.version) {
    console.log(getCliVersion());
    process.exit(0);
  }
  if (args.help || !cmd) {
    console.log(USAGE);
    process.exit(0);
  }
  if (cmd === 'init') {
    cmdInit(args);
  } else if (cmd === 'validate') {
    cmdValidate(args);
  } else if (cmd === 'generate') {
    cmdGenerate(args);
  } else {
    throw new Error(`Unknown command: ${cmd}\n\n${USAGE}`);
  }
} catch (err) {
  console.error(`Error: ${err.message}`);
  process.exit(1);
}
