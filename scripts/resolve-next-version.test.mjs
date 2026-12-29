import test from 'node:test';
import assert from 'node:assert/strict';
import {
  bumpPatch,
  compareSemver,
  parseSemver,
  resolveNextReleaseVersion,
} from './resolve-next-version.mjs';

test('parseSemver and compareSemver handle v-prefixes and ordering', () => {
  assert.deepEqual(parseSemver('v1.7.0'), [1, 7, 0]);
  assert.deepEqual(parseSemver('2.10.3'), [2, 10, 3]);
  assert.equal(parseSemver('invalid'), null);
  assert.ok(compareSemver('1.10.0', '1.9.9') > 0);
  assert.equal(bumpPatch('1.7.0'), '1.7.1');
});

test('resolveNextReleaseVersion auto-bumps patch when package.json version already exists on older commit', () => {
  const next = resolveNextReleaseVersion({
    packageVersion: '1.7.0',
    existingTags: [
      { tag: 'v1.6.1', sha: 'aaa111' },
      { tag: 'v1.7.0', sha: 'bbb222' },
    ],
    currentSha: 'ccc333',
  });
  assert.equal(next, '1.7.1');
});

test('resolveNextReleaseVersion honors manual package.json bump when strictly newer than latest tag', () => {
  const next = resolveNextReleaseVersion({
    packageVersion: '1.8.0',
    existingTags: [{ tag: 'v1.7.2', sha: 'bbb222' }],
    currentSha: 'ccc333',
  });
  assert.equal(next, '1.8.0');
});

test('resolveNextReleaseVersion reuses version when current commit already has a release tag', () => {
  const next = resolveNextReleaseVersion({
    packageVersion: '1.7.0',
    existingTags: [
      { tag: 'v1.7.0', sha: 'bbb222' },
      { tag: 'v1.7.1', sha: 'ccc333' },
    ],
    currentSha: 'ccc333',
  });
  assert.equal(next, '1.7.1');
});

test('resolveNextReleaseVersion handles no existing tags cleanly', () => {
  const next = resolveNextReleaseVersion({
    packageVersion: '1.7.1',
    existingTags: [],
    currentSha: 'ddd444',
  });
  assert.equal(next, '1.7.1');
});
