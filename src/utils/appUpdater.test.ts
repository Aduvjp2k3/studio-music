import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import {
  EVERGREEN_APK_URL,
  LATEST_RELEASE_API,
  PAGES_VERSION_MANIFEST_URL,
  RAW_PACKAGE_JSON_URL,
  fetchLatestRelease,
  isNewerVersion,
} from './appUpdater.ts';

function mockJsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

describe('appUpdater', () => {
  it('compares semver versions accurately with or without v-prefix', () => {
    assert.equal(isNewerVersion('1.7.2', '1.7.1'), true);
    assert.equal(isNewerVersion('v1.8.0', '1.7.9'), true);
    assert.equal(isNewerVersion('v2.0.0', '1.9.9'), true);
    assert.equal(isNewerVersion('1.7.1', '1.7.1'), false);
    assert.equal(isNewerVersion('1.7.0', '1.7.1'), false);
  });

  it('uses GitHub Releases API when available and selects the evergreen APK asset', async () => {
    const calledUrls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url === LATEST_RELEASE_API) {
        return mockJsonResponse({
          tag_name: 'v1.7.3',
          html_url: 'https://github.com/Aduvjp2k3/studio-music/releases/tag/v1.7.3',
          body: 'New update notes',
          assets: [
            {
              name: 'YOUR-MUSIC-v1.7.3-Android.apk',
              browser_download_url: 'https://example.com/v1.7.3.apk',
            },
            {
              name: 'YOUR-MUSIC-Android.apk',
              browser_download_url: 'https://example.com/evergreen.apk',
            },
          ],
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    };

    const res = await fetchLatestRelease({
      force: true,
      currentVersion: '1.7.1',
      fetchFn: fakeFetch,
      skipStorageCache: true,
    });

    assert.equal(res.error, undefined);
    assert.equal(res.hasUpdate, true);
    assert.equal(res.latestVersion, '1.7.3');
    assert.equal(res.apkUrl, 'https://example.com/evergreen.apk');
    assert.equal(res.releaseNotes, 'New update notes');
    assert.deepEqual(calledUrls, [LATEST_RELEASE_API]);
  });

  it('falls back to GitHub Pages version.json when GitHub API returns HTTP 403 rate limit', async () => {
    const calledUrls: string[] = [];
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      calledUrls.push(url);
      if (url === LATEST_RELEASE_API) {
        return mockJsonResponse({ message: 'API rate limit exceeded' }, 403);
      }
      if (url.startsWith(PAGES_VERSION_MANIFEST_URL)) {
        return mockJsonResponse({
          version: '1.7.4',
          tag: 'v1.7.4',
          apkUrl: EVERGREEN_APK_URL,
          releaseUrl: 'https://github.com/Aduvjp2k3/studio-music/releases/tag/v1.7.4',
        });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    };

    const res = await fetchLatestRelease({
      force: true,
      currentVersion: '1.7.1',
      fetchFn: fakeFetch,
      skipStorageCache: true,
    });

    assert.equal(res.error, undefined);
    assert.equal(res.hasUpdate, true);
    assert.equal(res.latestVersion, '1.7.4');
    assert.equal(res.apkUrl, EVERGREEN_APK_URL);
    assert.equal(calledUrls.length, 2);
    assert.equal(calledUrls[0], LATEST_RELEASE_API);
    assert.ok(calledUrls[1].startsWith(PAGES_VERSION_MANIFEST_URL));
  });

  it('falls back to raw GitHub package.json when both API and Pages manifest fail', async () => {
    const fakeFetch: typeof fetch = async (input) => {
      const url = String(input);
      if (url === LATEST_RELEASE_API) {
        return mockJsonResponse({ message: 'rate limit' }, 403);
      }
      if (url.startsWith(PAGES_VERSION_MANIFEST_URL)) {
        return new Response('Not Found', { status: 404 });
      }
      if (url.startsWith(RAW_PACKAGE_JSON_URL)) {
        return mockJsonResponse({ name: 'your-music', version: '1.7.2' });
      }
      throw new Error(`Unexpected fetch: ${url}`);
    };

    const res = await fetchLatestRelease({
      force: true,
      currentVersion: '1.7.2',
      fetchFn: fakeFetch,
      skipStorageCache: true,
    });

    assert.equal(res.error, undefined);
    assert.equal(res.hasUpdate, false);
    assert.equal(res.latestVersion, '1.7.2');
    assert.equal(res.apkUrl, EVERGREEN_APK_URL);
  });

  it('returns an explicit error when all three update endpoints fail', async () => {
    const fakeFetch: typeof fetch = async () => {
      throw new TypeError('Failed to fetch');
    };

    const res = await fetchLatestRelease({
      force: true,
      currentVersion: '1.7.2',
      fetchFn: fakeFetch,
      skipStorageCache: true,
    });

    assert.equal(res.hasUpdate, false);
    assert.ok(res.error && res.error.includes('Failed to fetch'));
  });
});
