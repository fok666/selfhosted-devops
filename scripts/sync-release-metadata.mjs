#!/usr/bin/env node
/**
 * Syncs package.json version and CHANGELOG.md for a newly published semantic release.
 *
 * Usage:
 *   node scripts/sync-release-metadata.mjs --version 1.15.0 [--date YYYY-MM-DD] [--notes-file notes.md]
 */

import fs from 'node:fs';
import path from 'node:path';

function parseArgs(argv) {
  const args = {};
  for (let i = 0; i < argv.length; i += 1) {
    const token = argv[i];
    if (token.startsWith('--')) {
      const key = token.slice(2);
      const next = argv[i + 1];
      if (!next || next.startsWith('--')) {
        throw new Error(`Missing value for option --${key}`);
      }
      args[key] = next;
      i += 1;
    }
  }
  return args;
}

export function normalizeReleaseNotes(rawNotes, version) {
  const trimmed = (rawNotes || '').replace(/\r\n/g, '\n').trim();
  if (!trimmed) {
    return `- Release v${version}.`;
  }
  // Strip top-level semantic-release version heading (e.g. "## [1.15.0](...) (2027-01-02)")
  const lines = trimmed.split('\n');
  if (/^#{1,2}\s+\[?v?\d+\.\d+\.\d+/.test(lines[0])) {
    lines.shift();
  }
  const cleaned = lines.join('\n').trim();
  return cleaned || `- Release v${version}.`;
}

export function syncReleaseMetadata({
  version,
  date = new Date().toISOString().slice(0, 10),
  notes = '',
  packageJsonPath = path.resolve('package.json'),
  changelogPath = path.resolve('CHANGELOG.md')
}) {
  const cleanVersion = String(version || '').replace(/^v/, '').trim();
  if (!/^\d+\.\d+\.\d+$/.test(cleanVersion)) {
    throw new Error(`Invalid semantic version: "${version}"`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    throw new Error(`Invalid release date (expected YYYY-MM-DD): "${date}"`);
  }

  let packageUpdated = false;
  if (fs.existsSync(packageJsonPath)) {
    const pkg = JSON.parse(fs.readFileSync(packageJsonPath, 'utf8'));
    if (pkg.version !== cleanVersion) {
      pkg.version = cleanVersion;
      fs.writeFileSync(packageJsonPath, `${JSON.stringify(pkg, null, 2)}\n`, 'utf8');
      packageUpdated = true;
    }
  }

  let changelogUpdated = false;
  if (fs.existsSync(changelogPath)) {
    const existing = fs.readFileSync(changelogPath, 'utf8').replace(/\r\n/g, '\n');
    const escapedVersion = cleanVersion.replace(/\./g, '\\.');
    const alreadyPresent = new RegExp(`^## \\[${escapedVersion}\\]`, 'm').test(existing);
    if (!alreadyPresent) {
      const body = normalizeReleaseNotes(notes, cleanVersion);
      const section = `## [${cleanVersion}] - ${date}\n\n${body}`;
      const unreleasedMatch = existing.match(/^## \[Unreleased\]\s*$/m);
      let updated;
      if (unreleasedMatch) {
        const insertPos = unreleasedMatch.index + unreleasedMatch[0].length;
        const before = existing.slice(0, insertPos).trimEnd();
        const after = existing.slice(insertPos).trimStart();
        updated = `${before}\n\n${section}\n\n${after}`.trimEnd() + '\n';
      } else {
        const firstHeading = existing.match(/^## \[/m);
        if (firstHeading) {
          const before = existing.slice(0, firstHeading.index).trimEnd();
          const after = existing.slice(firstHeading.index).trimStart();
          updated = `${before}\n\n${section}\n\n${after}`.trimEnd() + '\n';
        } else {
          updated = `${existing.trimEnd()}\n\n${section}\n`;
        }
      }
      fs.writeFileSync(changelogPath, updated, 'utf8');
      changelogUpdated = true;
    }
  }

  return { version: cleanVersion, packageUpdated, changelogUpdated };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    const args = parseArgs(process.argv.slice(2));
    if (!args.version) {
      throw new Error('Missing required option: --version <X.Y.Z>');
    }
    const notes = args['notes-file'] && fs.existsSync(args['notes-file'])
      ? fs.readFileSync(args['notes-file'], 'utf8')
      : '';
    const result = syncReleaseMetadata({
      version: args.version,
      date: args.date || new Date().toISOString().slice(0, 10),
      notes,
      packageJsonPath: path.resolve(args['package-json'] || 'package.json'),
      changelogPath: path.resolve(args.changelog || 'CHANGELOG.md')
    });
    console.log(
      `Synced metadata for v${result.version} `
      + `(package.json: ${result.packageUpdated}, CHANGELOG.md: ${result.changelogUpdated})`
    );
  } catch (err) {
    console.error(`Error: ${err.message}`);
    process.exit(1);
  }
}
