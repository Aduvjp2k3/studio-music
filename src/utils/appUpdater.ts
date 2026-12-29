import type { AppUpdateInfo } from '../types/studio';

export const APP_VERSION: string =
  typeof __APP_VERSION__ !== 'undefined' && __APP_VERSION__ ? __APP_VERSION__ : '1.1.0';

export const GITHUB_REPO = 'Aduvjp2k3/studio-music';
export const EVERGREEN_APK_URL = `https://github.com/${GITHUB_REPO}/releases/latest/download/YOUR-MUSIC-Android.apk`;
export const RELEASES_LATEST_URL = `https://github.com/${GITHUB_REPO}/releases/latest`;
export const LATEST_RELEASE_API = `https://api.github.com/repos/${GITHUB_REPO}/releases/latest`;
export const PAGES_VERSION_MANIFEST_URL = 'https://aduvjp2k3.github.io/studio-music/version.json';
export const RAW_PACKAGE_JSON_URL = `https://raw.githubusercontent.com/${GITHUB_REPO}/main/package.json`;

const UPDATE_CACHE_KEY = 'your-music-update-cache-v1';
const AUTO_CHECK_CACHE_TTL_MS = 5 * 60 * 1000; // 5 minutes
const FETCH_TIMEOUT_MS = 7000;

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

interface StaticVersionManifestResponse {
  version?: string;
  tag?: string;
  apkUrl?: string;
  releaseUrl?: string;
  notes?: string;
}

interface CachedUpdateRecord {
  savedAt: number;
  info: AppUpdateInfo;
}

export interface FetchLatestReleaseOptions {
  force?: boolean;
  currentVersion?: string;
  fetchFn?: typeof fetch;
  timeoutMs?: number;
  now?: () => number;
  skipStorageCache?: boolean;
}

function normalizeVersion(raw: string | undefined, fallback: string): string {
  const cleaned = String(raw || '').trim().replace(/^v/i, '');
  return /^\d+\.\d+\.\d+/.test(cleaned) ? cleaned : fallback;
}

function readCachedUpdate(currentVersion: string, nowMs: number): AppUpdateInfo | null {
  try {
    if (typeof window === 'undefined' || !window.localStorage) return null;
    const raw = window.localStorage.getItem(UPDATE_CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedUpdateRecord;
    if (!parsed || typeof parsed.savedAt !== 'number' || !parsed.info) return null;
    if (nowMs - parsed.savedAt > AUTO_CHECK_CACHE_TTL_MS) return null;
    if (parsed.info.error) return null;
    return {
      ...parsed.info,
      checking: false,
      currentVersion,
      hasUpdate: isNewerVersion(parsed.info.latestVersion, currentVersion),
    };
  } catch {
    return null;
  }
}

function writeCachedUpdate(info: AppUpdateInfo, nowMs: number): void {
  try {
    if (typeof window === 'undefined' || !window.localStorage || info.error) return;
    const payload: CachedUpdateRecord = { savedAt: nowMs, info };
    window.localStorage.setItem(UPDATE_CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

async function fetchJsonWithTimeout<T>(
  url: string,
  fetchFn: typeof fetch,
  timeoutMs: number,
): Promise<T> {
  const controller = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null;
  try {
    // Keep this a CORS-simple GET (no custom headers / no Cache-Control preflight header)
    const res = await fetchFn(url, controller ? { signal: controller.signal } : undefined);
    if (!res.ok) {
      throw new Error(`HTTP ${res.status}`);
    }
    return (await res.json()) as T;
  } finally {
    if (timer !== null) clearTimeout(timer);
  }
}

function buildInfo(
  currentVersion: string,
  latestVersion: string,
  checkedAt: string,
  overrides?: Partial<AppUpdateInfo>,
): AppUpdateInfo {
  const normalizedLatest = normalizeVersion(latestVersion, currentVersion);
  return {
    checking: false,
    hasUpdate: isNewerVersion(normalizedLatest, currentVersion),
    currentVersion,
    latestVersion: normalizedLatest,
    apkUrl: EVERGREEN_APK_URL,
    releaseUrl: RELEASES_LATEST_URL,
    releaseNotes: '',
    checkedAt,
    ...overrides,
  };
}

let inFlightAutoCheck: Promise<AppUpdateInfo> | null = null;

export async function fetchLatestRelease(
  options: FetchLatestReleaseOptions = {},
): Promise<AppUpdateInfo> {
  const force = Boolean(options.force);
  const currentVersion = options.currentVersion || APP_VERSION;
  const fetchFn = options.fetchFn || fetch;
  const timeoutMs = options.timeoutMs ?? FETCH_TIMEOUT_MS;
  const now = options.now || (() => Date.now());
  const skipStorageCache = Boolean(options.skipStorageCache);
  const nowMs = now();

  if (!force && !skipStorageCache) {
    const cached = readCachedUpdate(currentVersion, nowMs);
    if (cached) return cached;
  }

  // Deduplicate concurrent automatic startup checks (e.g., React StrictMode)
  if (!force && !options.fetchFn && inFlightAutoCheck) {
    return inFlightAutoCheck;
  }

  const runCheck = async (): Promise<AppUpdateInfo> => {
    const checkedAt = new Date(now()).toISOString();
    const cacheBust = `t=${Math.floor(now() / 1000)}`;
    const errors: string[] = [];

    // 1) Primary: GitHub Releases API (reflects the exact published APK release & notes)
    try {
      const data = await fetchJsonWithTimeout<GitHubLatestReleaseResponse>(
        LATEST_RELEASE_API,
        fetchFn,
        timeoutMs,
      );
      if (data?.tag_name) {
        const latestVersion = normalizeVersion(data.tag_name, currentVersion);
        const assets = Array.isArray(data.assets) ? data.assets : [];
        const evergreenAsset = assets.find((a) => a.name === 'YOUR-MUSIC-Android.apk');
        const anyApkAsset = assets.find((a) => a.name?.toLowerCase().endsWith('.apk'));
        const apkUrl =
          evergreenAsset?.browser_download_url ||
          anyApkAsset?.browser_download_url ||
          EVERGREEN_APK_URL;

        const info = buildInfo(currentVersion, latestVersion, checkedAt, {
          apkUrl,
          releaseUrl: data.html_url || RELEASES_LATEST_URL,
          releaseNotes: (data.body || '').trim(),
        });
        if (!skipStorageCache) writeCachedUpdate(info, now());
        return info;
      }
      errors.push('GitHub API returned empty release tag');
    } catch (err) {
      errors.push(`GitHub API: ${err instanceof Error ? err.message : String(err)}`);
    }

    // 2) Fallback 1: GitHub Pages static version.json (Fastly CDN, CORS *, zero API rate limit)
    try {
      const manifest = await fetchJsonWithTimeout<StaticVersionManifestResponse>(
        `${PAGES_VERSION_MANIFEST_URL}?${cacheBust}`,
        fetchFn,
        timeoutMs,
      );
      const rawVer = manifest?.version || manifest?.tag;
      if (rawVer) {
        const latestVersion = normalizeVersion(rawVer, currentVersion);
        const info = buildInfo(currentVersion, latestVersion, checkedAt, {
          apkUrl: manifest.apkUrl || EVERGREEN_APK_URL,
          releaseUrl:
            manifest.releaseUrl || `https://github.com/${GITHUB_REPO}/releases/tag/v${latestVersion}`,
          releaseNotes: (manifest.notes || '').trim(),
        });
        if (!skipStorageCache) writeCachedUpdate(info, now());
        return info;
      }
      errors.push('Pages manifest missing version');
    } catch (err) {
      errors.push(`Pages manifest: ${err instanceof Error ? err.message : String(err)}`);
    }

    // 3) Fallback 2: Raw GitHub package.json (CORS *, zero REST API rate limit)
    try {
      const pkg = await fetchJsonWithTimeout<{ version?: string }>(
        `${RAW_PACKAGE_JSON_URL}?${cacheBust}`,
        fetchFn,
        timeoutMs,
      );
      if (pkg?.version) {
        const latestVersion = normalizeVersion(pkg.version, currentVersion);
        const info = buildInfo(currentVersion, latestVersion, checkedAt, {
          apkUrl: EVERGREEN_APK_URL,
          releaseUrl: RELEASES_LATEST_URL,
        });
        if (!skipStorageCache) writeCachedUpdate(info, now());
        return info;
      }
      errors.push('Raw package.json missing version');
    } catch (err) {
      errors.push(`Raw package.json: ${err instanceof Error ? err.message : String(err)}`);
    }

    return {
      checking: false,
      hasUpdate: false,
      currentVersion,
      latestVersion: currentVersion,
      apkUrl: EVERGREEN_APK_URL,
      releaseUrl: RELEASES_LATEST_URL,
      releaseNotes: '',
      checkedAt,
      error: errors.join(' | ') || 'Unable to reach GitHub Releases',
    };
  };

  if (!force && !options.fetchFn) {
    inFlightAutoCheck = runCheck().finally(() => {
      inFlightAutoCheck = null;
    });
    return inFlightAutoCheck;
  }

  return runCheck();
}
