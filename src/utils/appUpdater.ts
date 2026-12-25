import type { AppUpdateInfo } from '../types/studio';

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '1.1.0';

export const GITHUB_REPO = 'Aduvjp2k3/studio-music';
export const EVERGREEN_APK_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/YOUR-MUSIC-Android.apk`;
export const RELEASES_LATEST_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;

function parseSemver(raw: string): [number, number, number] {
  const cleaned = raw.trim().replace(/^v/i, '').split('-')[0];
  const parts = cleaned.split('.').map((n) => {
    const parsed = Number.parseInt(n, 10);
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
  });
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

export function isNewerVersion(latest: string, current: string): boolean {
  const [lMaj, lMin, lPat] = parseSemver(latest);
  const [cMaj, cMin, cPat] = parseSemver(current);
  if (lMaj !== cMaj) return lMaj > cMaj;
  if (lMin !== cMin) return lMin > cMin;
  return lPat > cPat;
}

interface GitHubReleaseAsset {
  name?: string;
  browser_download_url?: string;
}

interface GitHubLatestReleaseResponse {
  tag_name?: string;
  html_url?: string;
  body?: string;
  assets?: GitHubReleaseAsset[];
}

export async function fetchLatestRelease(): Promise<AppUpdateInfo> {
  const checkedAt = new Date().toISOString();
  try {
    const res = await fetch(LATEST_RELEASE_API, {
      headers: { Accept: 'application/vnd.github+json' },
      cache: 'no-store',
    });

    if (!res.ok) {
      throw new Error(`Release check returned HTTP ${res.status}`);
    }

    const data = (await res.json()) as GitHubLatestReleaseResponse;
    const latestVersion = (data.tag_name || APP_VERSION).trim().replace(/^v/i, '');
    const assets = Array.isArray(data.assets) ? data.assets : [];
    const evergreenAsset = assets.find((a) => a.name === 'YOUR-MUSIC-Android.apk');
    const anyApkAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));
    const apkUrl =
      evergreenAsset?.browser_download_url ||
      anyApkAsset?.browser_download_url ||
      EVERGREEN_APK_URL;

    return {
      checking: false,
      hasUpdate: isNewerVersion(latestVersion, APP_VERSION),
      currentVersion: APP_VERSION,
      latestVersion,
      apkUrl,
      releaseUrl: data.html_url || RELEASES_LATEST_URL,
      releaseNotes: (data.body || '').trim(),
      checkedAt,
    };
  } catch (err) {
    return {
      checking: false,
      hasUpdate: false,
      currentVersion: APP_VERSION,
      latestVersion: APP_VERSION,
      apkUrl: EVERGREEN_APK_URL,
      releaseUrl: RELEASES_LATEST_URL,
      releaseNotes: '',
      checkedAt,
      error: err instanceof Error ? err.message : 'Unable to reach GitHub Releases',
    };
  }
}
