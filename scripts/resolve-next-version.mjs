import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

/**
 * Parse a semantic version string (with optional leading "v") into [major, minor, patch].
 */
export function parseSemver(raw) {
  const cleaned = String(raw || '')
    .trim()
    .replace(/^v/i, '')
    .split('-')[0];
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)$/);
  if (!match) return null;
  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function compareSemver(a, b) {
  const pa = parseSemver(a) ?? [0, 0, 0];
  const pb = parseSemver(b) ?? [0, 0, 0];
  for (let i = 0; i < 3; i++) {
    if (pa[i] !== pb[i]) return pa[i] - pb[i];
  }
  return 0;
}

export function bumpPatch(version) {
  const parsed = parseSemver(version) ?? [1, 0, 0];
  return `${parsed[0]}.${parsed[1]}.${parsed[2] + 1}`;
}

/**
 * Pure release version resolver:
 * - Always guarantees a strictly newer version than every existing release/tag on a new commit.
 * - If a tag already exists pointing to the exact same commit SHA (e.g. parallel workflow run or rerun),
 *   reuses that commit's highest semver tag so PC PWA and Android APK share the exact same version.
 * - If package.json's version is already strictly higher than all existing tags, honors package.json.
 * - Otherwise bumps patch (+1) from the highest existing tag.
 */
export function resolveNextReleaseVersion({
  packageVersion,
  existingTags = [],
  currentSha = '',
}) {
  const pkgClean = parseSemver(packageVersion)
    ? String(packageVersion).trim().replace(/^v/i, '')
    : '1.0.0';

  const validTags = existingTags
    .map((entry) => {
      const tag = typeof entry === 'string' ? entry : entry?.tag || '';
      const sha = typeof entry === 'string' ? '' : entry?.sha || '';
      const parsed = parseSemver(tag);
      if (!parsed) return null;
      return {
        version: `${parsed[0]}.${parsed[1]}.${parsed[2]}`,
        sha: String(sha || '').trim(),
      };
    })
    .filter(Boolean);

  if (validTags.length === 0) {
    return pkgClean;
  }

  validTags.sort((x, y) => compareSemver(x.version, y.version));
  const highest = validTags[validTags.length - 1];

  // If this exact commit was already tagged (e.g., build-apk already tagged while deploy runs), reuse it
  if (currentSha) {
    const matchingCommitTags = validTags.filter(
      (t) => t.sha && (t.sha === currentSha || t.sha.startsWith(currentSha) || currentSha.startsWith(t.sha)),
    );
    if (matchingCommitTags.length > 0) {
      return matchingCommitTags[matchingCommitTags.length - 1].version;
    }
  }

  // If package.json was manually bumped strictly ahead of the latest release tag, use package.json
  if (compareSemver(pkgClean, highest.version) > 0) {
    return pkgClean;
  }

  // Otherwise, enforce a brand-new patch release automatically on every push
  return bumpPatch(highest.version);
}

function readGitTagsWithSha() {
  try {
    const out = execSync(
      'git for-each-ref --format="%(refname:short) %(if)%(*objectname)%(then)%(*objectname)%(else)%(objectname)%(end)" refs/tags',
      { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    );
    return out
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .map((line) => {
        const [tag, sha = ''] = line.split(/\s+/);
        return { tag, sha };
      });
  } catch {
    return [];
  }
}

function readCurrentHeadSha() {
  if (process.env.GITHUB_SHA) return process.env.GITHUB_SHA.trim();
  try {
    return execSync('git rev-parse HEAD', {
      cwd: ROOT,
      encoding: 'utf8',
      stdio: ['ignore', 'pipe', 'ignore'],
    }).trim();
  } catch {
    return '';
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));
  const existingTags = readGitTagsWithSha();
  const currentSha = readCurrentHeadSha();
  const nextVersion = resolveNextReleaseVersion({
    packageVersion: pkg.version,
    existingTags,
    currentSha,
  });
  process.stdout.write(nextVersion);
}
