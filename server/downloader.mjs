import { spawn } from 'node:child_process';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export const SERVER_DIR = __dirname;
export const PROJECT_DIR = path.resolve(SERVER_DIR, '..');
export const DOWNLOADS_DIR = path.join(PROJECT_DIR, 'downloads');
export const LIBRARY_PATH = path.join(DOWNLOADS_DIR, 'library.json');
export const BIN_DIR = path.join(SERVER_DIR, 'bin');

const MAX_DIRECT_BYTES = 200 * 1024 * 1024; // 200 MB
export const MAX_CONCURRENT_JOBS = Math.min(
  3,
  Math.max(1, Number.parseInt(process.env.MAX_CONCURRENT_JOBS || '2', 10) || 2),
);
const TIKWM_API_BASE = 'https://www.tikwm.com';
const USER_AGENT =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/134.0.0.0 Safari/537.36';

export const AUDIO_EXT_TO_MIME = {
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
  '.m4a': 'audio/mp4',
  '.flac': 'audio/flac',
  '.aac': 'audio/aac',
  '.opus': 'audio/opus',
  '.webm': 'audio/webm',
};

export const VIDEO_EXT_TO_MIME = {
  '.mp4': 'video/mp4',
  '.m4v': 'video/mp4',
  '.mov': 'video/quicktime',
  '.webm': 'video/webm',
  '.mkv': 'video/x-matroska',
};

export const MEDIA_EXT_TO_MIME = {
  ...AUDIO_EXT_TO_MIME,
  ...VIDEO_EXT_TO_MIME,
};

export const MIME_TO_AUDIO_EXT = {
  'audio/mpeg': '.mp3',
  'audio/mp3': '.mp3',
  'audio/wav': '.wav',
  'audio/wave': '.wav',
  'audio/x-wav': '.wav',
  'audio/ogg': '.ogg',
  'application/ogg': '.ogg',
  'audio/mp4': '.m4a',
  'audio/x-m4a': '.m4a',
  'audio/m4a': '.m4a',
  'audio/flac': '.flac',
  'audio/x-flac': '.flac',
  'audio/aac': '.aac',
  'audio/x-aac': '.aac',
  'audio/opus': '.opus',
  'audio/webm': '.webm',
  'video/mp4': '.mp4',
  'video/quicktime': '.mov',
  'video/webm': '.webm',
  'video/x-matroska': '.mkv',
};

export const IMAGE_EXT_TO_MIME = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
};

const MIME_TO_IMAGE_EXT = {
  'image/jpeg': '.jpg',
  'image/jpg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
};

let cachedCapabilities = null;
let cachedCookiePath = undefined;

async function resolveYoutubeCookiesPath() {
  if (cachedCookiePath !== undefined) {
    return cachedCookiePath;
  }

  const rawB64 = typeof process.env.YOUTUBE_COOKIES_BASE64 === 'string'
    ? process.env.YOUTUBE_COOKIES_BASE64.trim()
    : '';
  if (!rawB64) {
    cachedCookiePath = null;
    return null;
  }

  try {
    const decoded = Buffer.from(rawB64, 'base64').toString('utf8');
    if (!decoded.trim()) {
      cachedCookiePath = null;
      return null;
    }
    const cookiePath = path.join(os.tmpdir(), 'your-music-yt-cookies.txt');
    await fsp.writeFile(cookiePath, decoded, { encoding: 'utf8', mode: 0o600 });
    cachedCookiePath = cookiePath;
    return cookiePath;
  } catch (err) {
    console.warn('[downloader] Failed to decode YOUTUBE_COOKIES_BASE64:', err?.message || err);
    cachedCookiePath = null;
    return null;
  }
}

// In-process semaphore/queue limiting active yt-dlp / download jobs to prevent OOM
let activeDownloadJobs = 0;
/** @type {Array<{ resolve: () => void, onQueuePosition?: (position: number) => void }>} */
const downloadWaitQueue = [];

function notifyWaitQueuePositions() {
  for (let i = 0; i < downloadWaitQueue.length; i += 1) {
    const waiter = downloadWaitQueue[i];
    try {
      waiter.onQueuePosition?.(i + 1);
    } catch {
      // ignore callback errors
    }
  }
}

export function getDownloadQueueStats() {
  return {
    maxConcurrentJobs: MAX_CONCURRENT_JOBS,
    activeJobs: activeDownloadJobs,
    queuedJobs: downloadWaitQueue.length,
  };
}

export async function runWithDownloadSlot(taskFn, { onQueuePosition } = {}) {
  if (activeDownloadJobs >= MAX_CONCURRENT_JOBS) {
    await new Promise((resolve) => {
      downloadWaitQueue.push({ resolve, onQueuePosition });
      notifyWaitQueuePositions();
    });
  }

  activeDownloadJobs += 1;
  try {
    return await taskFn();
  } finally {
    activeDownloadJobs = Math.max(0, activeDownloadJobs - 1);
    const next = downloadWaitQueue.shift();
    if (next) {
      notifyWaitQueuePositions();
      next.resolve();
    }
  }
}

function runCommandProbe(cmd, args, timeoutMs = 6000) {
  return new Promise((resolve) => {
    let stdout = '';
    let stderr = '';
    let settled = false;

    const finish = (ok, code = null) => {
      if (settled) return;
      settled = true;
      resolve({ ok, code, stdout: stdout.trim(), stderr: stderr.trim() });
    };

    let child;
    try {
      child = spawn(cmd, args, {
        shell: false,
        windowsHide: true,
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch {
      finish(false);
      return;
    }

    const timer = setTimeout(() => {
      try {
        child.kill();
      } catch {
        // ignore
      }
      finish(false);
    }, timeoutMs);

    child.stdout?.on('data', (chunk) => {
      if (stdout.length < 16384) stdout += chunk.toString('utf8');
    });
    child.stderr?.on('data', (chunk) => {
      if (stderr.length < 16384) stderr += chunk.toString('utf8');
    });

    child.on('error', () => {
      clearTimeout(timer);
      finish(false);
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      finish(code === 0, code);
    });
  });
}

function getCandidateUserYtDlpPaths() {
  const candidates = [];
  const localBin = path.join(BIN_DIR, process.platform === 'win32' ? 'yt-dlp.exe' : 'yt-dlp');
  candidates.push(localBin);

  if (process.platform === 'win32') {
    const appData = process.env.APPDATA || path.join(os.homedir(), 'AppData', 'Roaming');
    const pythonDir = path.join(appData, 'Python');
    try {
      if (fs.existsSync(pythonDir)) {
        for (const entry of fs.readdirSync(pythonDir)) {
          const candidate = path.join(pythonDir, entry, 'Scripts', 'yt-dlp.exe');
          if (fs.existsSync(candidate)) candidates.push(candidate);
        }
      }
    } catch {
      // ignore
    }
  }
  return candidates;
}

export async function detectCapabilities(forceRefresh = false) {
  if (cachedCapabilities && !forceRefresh) {
    return cachedCapabilities;
  }

  let ytDlpRunner = null;
  let ytDlpVersion = null;

  const ytCandidates = [
    ...getCandidateUserYtDlpPaths().map((cmd) => ({ cmd, prefixArgs: [] })),
    { cmd: 'yt-dlp', prefixArgs: [] },
    { cmd: 'py', prefixArgs: ['-m', 'yt_dlp'] },
    { cmd: 'python3', prefixArgs: ['-m', 'yt_dlp'] },
    { cmd: 'python', prefixArgs: ['-m', 'yt_dlp'] },
  ];

  for (const candidate of ytCandidates) {
    if (path.isAbsolute(candidate.cmd) && !fs.existsSync(candidate.cmd)) {
      continue;
    }
    const res = await runCommandProbe(candidate.cmd, [...candidate.prefixArgs, '--version']);
    if (res.ok && res.stdout) {
      ytDlpRunner = candidate;
      ytDlpVersion = res.stdout.split(/\r?\n/)[0].trim();
      break;
    }
  }

  let ffmpegPath = null;
  let ffmpegDir = null;

  const localFfmpeg = path.join(BIN_DIR, process.platform === 'win32' ? 'ffmpeg.exe' : 'ffmpeg');
  if (fs.existsSync(localFfmpeg)) {
    const res = await runCommandProbe(localFfmpeg, ['-version']);
    if (res.ok) {
      ffmpegPath = localFfmpeg;
      ffmpegDir = BIN_DIR;
    }
  }

  if (!ffmpegPath) {
    const res = await runCommandProbe('ffmpeg', ['-version']);
    if (res.ok) {
      ffmpegPath = 'ffmpeg';
      ffmpegDir = null;
    }
  }

  if (!ffmpegPath) {
    for (const pyCmd of ['py', 'python3', 'python']) {
      const probe = await runCommandProbe(pyCmd, [
        '-c',
        'import imageio_ffmpeg; print(imageio_ffmpeg.get_ffmpeg_exe())',
      ]);
      if (probe.ok && probe.stdout) {
        const discovered = probe.stdout.split(/\r?\n/)[0].trim();
        if (discovered && fs.existsSync(discovered)) {
          try {
            await fsp.mkdir(BIN_DIR, { recursive: true });
            await fsp.copyFile(discovered, localFfmpeg);
            const verify = await runCommandProbe(localFfmpeg, ['-version']);
            if (verify.ok) {
              ffmpegPath = localFfmpeg;
              ffmpegDir = BIN_DIR;
              break;
            }
          } catch {
            const verify = await runCommandProbe(discovered, ['-version']);
            if (verify.ok) {
              ffmpegPath = discovered;
              ffmpegDir = null;
              break;
            }
          }
        }
      }
    }
  }

  cachedCapabilities = {
    ytDlp: Boolean(ytDlpRunner),
    ffmpeg: Boolean(ffmpegPath),
    directAudio: true,
    ytDlpVersion,
    ytDlpRunner,
    ffmpegPath,
    ffmpegDir,
  };

  return cachedCapabilities;
}

export function validateAndNormalizeUrl(rawUrl) {
  if (typeof rawUrl !== 'string') {
    return { ok: false, error: 'URL must be a string' };
  }
  const trimmed = rawUrl.trim();
  if (!trimmed) {
    return { ok: false, error: 'URL is required' };
  }
  if (trimmed.length > 2048) {
    return { ok: false, error: 'URL is too long' };
  }

  // Allow safe yt-dlp search queries (e.g., ytsearch1:Artist - Track official audio)
  // used when downloading full-length MP3s for online catalog tracks.
  if (/^ytsearch\d*:/i.test(trimmed)) {
    const colonIdx = trimmed.indexOf(':');
    const rawQuery = trimmed.slice(colonIdx + 1).replace(/[\x00-\x1F\x7F"'`|;<>\\]/g, ' ').replace(/\s+/g, ' ').trim();
    if (!rawQuery || rawQuery.length > 200 || rawQuery.includes('$(')) {
      return { ok: false, error: 'Search query is invalid or empty' };
    }
    return { ok: true, url: `ytsearch1:${rawQuery}`, parsed: null, isSearch: true };
  }

  if (/[\x00-\x1F\x7F\s"'`|;<>\\]/.test(trimmed) || trimmed.includes('$(')) {
    return { ok: false, error: 'URL contains invalid or unsafe characters' };
  }

  let parsed;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { ok: false, error: 'Invalid URL format' };
  }

  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http:// and https:// URLs are supported' };
  }
  if (!parsed.hostname) {
    return { ok: false, error: 'URL must include a valid hostname' };
  }

  // Normalize music.youtube.com/watch?v=<id>&list=... to canonical single-track watch URL
  if (
    parsed.hostname.toLowerCase() === 'music.youtube.com' &&
    parsed.pathname === '/watch'
  ) {
    const videoId = parsed.searchParams.get('v')?.trim();
    if (videoId) {
      parsed = new URL(`https://www.youtube.com/watch?v=${encodeURIComponent(videoId)}`);
    }
  }

  return { ok: true, url: parsed.toString(), parsed, isSearch: false };
}

export function detectSourceType(urlString) {
  if (typeof urlString === 'string' && /^ytsearch\d*:/i.test(urlString.trim())) {
    return 'online';
  }
  try {
    const { hostname } = new URL(urlString);
    const host = hostname.toLowerCase();
    if (
      host === 'youtu.be' ||
      host === 'youtube.com' ||
      host.endsWith('.youtube.com')
    ) {
      return 'youtube';
    }
    if (
      host === 'soundcloud.com' ||
      host.endsWith('.soundcloud.com') ||
      host === 'snd.sc' ||
      host === 'on.soundcloud.com'
    ) {
      return 'soundcloud';
    }
    if (
      host === 'tiktok.com' ||
      host.endsWith('.tiktok.com')
    ) {
      return 'tiktok';
    }
  } catch {
    // ignore
  }
  return 'direct';
}

export function isLikelyDirectAudioUrl(parsedUrl) {
  const ext = path.extname(parsedUrl.pathname || '').toLowerCase();
  return Boolean(MEDIA_EXT_TO_MIME[ext]);
}

export function isVideoExtOrMime(ext, mimeType) {
  const cleanExt = String(ext || '').toLowerCase();
  const cleanMime = String(mimeType || '').toLowerCase();
  if (cleanMime.startsWith('video/')) return true;
  return Boolean(VIDEO_EXT_TO_MIME[cleanExt]) && !cleanMime.startsWith('audio/');
}

export function sanitizeFilenameSegment(input, fallback = 'studio-track') {
  const cleaned = String(input || '')
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return cleaned || fallback;
}

export function parseTitleAndArtistFromFilename(rawName) {
  let base = String(rawName || '').trim();
  try {
    base = decodeURIComponent(base);
  } catch {
    // keep raw
  }
  base = path.basename(base);
  const ext = path.extname(base);
  if (ext) {
    base = base.slice(0, -ext.length);
  }
  base = base.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim();

  if (!base) {
    return { title: 'Untitled Track', artist: 'Studio Vault' };
  }

  const dashMatch = base.match(/^(.+?)\s+[-–—]\s+(.+)$/);
  if (dashMatch) {
    const artist = dashMatch[1].trim();
    const title = dashMatch[2].trim();
    if (artist && title) {
      return { title, artist };
    }
  }

  return { title: base, artist: 'Local Import' };
}

export function getMimeTypeForExt(ext, preferVideo = false) {
  const lower = String(ext || '').toLowerCase();
  if (preferVideo && VIDEO_EXT_TO_MIME[lower]) return VIDEO_EXT_TO_MIME[lower];
  if (VIDEO_EXT_TO_MIME[lower] && !AUDIO_EXT_TO_MIME[lower]) return VIDEO_EXT_TO_MIME[lower];
  return AUDIO_EXT_TO_MIME[lower] || VIDEO_EXT_TO_MIME[lower] || 'audio/mpeg';
}

export function getExtForMimeOrName(mimeType, filename) {
  const cleanMime = String(mimeType || '').split(';')[0].trim().toLowerCase();
  const fromName = path.extname(String(filename || '')).toLowerCase();
  if (fromName && MEDIA_EXT_TO_MIME[fromName]) {
    return fromName;
  }
  if (cleanMime && MIME_TO_AUDIO_EXT[cleanMime]) {
    return MIME_TO_AUDIO_EXT[cleanMime];
  }
  return cleanMime.startsWith('video/') ? '.mp4' : '.mp3';
}

export async function probeAudioDuration(filePath) {
  const caps = await detectCapabilities();
  if (!caps.ffmpeg || !caps.ffmpegPath) {
    return 0;
  }
  const res = await runCommandProbe(caps.ffmpegPath, ['-i', filePath], 5000);
  const output = `${res.stderr}\n${res.stdout}`;
  const match = output.match(/Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/);
  if (!match) return 0;
  const hours = Number(match[1]);
  const minutes = Number(match[2]);
  const seconds = Number(match[3]);
  const total = hours * 3600 + minutes * 60 + seconds;
  return Number.isFinite(total) && total > 0 ? Math.round(total * 10) / 10 : 0;
}

function parseFilenameFromContentDisposition(header) {
  if (!header) return null;
  const utf8Match = header.match(/filename\*\s*=\s*UTF-8''([^;]+)/i);
  if (utf8Match) {
    try {
      return decodeURIComponent(utf8Match[1].trim().replace(/^"|"$/g, ''));
    } catch {
      return utf8Match[1].trim();
    }
  }
  const plainMatch = header.match(/filename\s*=\s*"?([^";]+)"?/i);
  if (plainMatch) {
    return plainMatch[1].trim();
  }
  return null;
}

async function probeRemoteAudioContentType(url) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 5000);
  try {
    const res = await fetch(url, {
      method: 'HEAD',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
      },
    });
    const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    return { ok: res.ok, contentType };
  } catch {
    return { ok: false, contentType: '' };
  } finally {
    clearTimeout(timer);
  }
}

function resolveTikWmMediaUrl(raw) {
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('//')) return `https:${trimmed}`;
  if (trimmed.startsWith('/')) return `${TIKWM_API_BASE}${trimmed}`;
  return null;
}

async function downloadCoverImage(coverUrl, id) {
  if (!coverUrl) return null;
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(coverUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: controller.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'image/jpeg,image/webp,image/png,image/*;q=0.8',
      },
    });
    if (!res.ok) return null;
    const ct = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
    if (!ct.startsWith('image/')) return null;

    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < 128 || buf.length > 10 * 1024 * 1024) return null;

    const ext = MIME_TO_IMAGE_EXT[ct] || '.jpg';
    const coverFilename = `${id}${ext}`;
    await fsp.writeFile(path.join(DOWNLOADS_DIR, coverFilename), buf);
    return coverFilename;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadTikTokWithTikWm({ id, url, format = 'audio', onProgress }) {
  const wantVideo = format === 'video';
  await fsp.mkdir(DOWNLOADS_DIR, { recursive: true });
  onProgress?.({
    status: 'fetching',
    progress: 8,
    stage: wantVideo ? 'Resolving TikTok HD video edit...' : 'Resolving TikTok audio...',
  });

  const metaController = new AbortController();
  const metaTimer = setTimeout(() => metaController.abort(), 12000);
  let payload;
  try {
    const apiUrl = `${TIKWM_API_BASE}/api/?url=${encodeURIComponent(url)}${wantVideo ? '&hd=1' : ''}`;
    const metaRes = await fetch(apiUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: metaController.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'application/json',
      },
    });
    if (!metaRes.ok) {
      throw new Error(`TikWM API returned HTTP ${metaRes.status}`);
    }
    payload = await metaRes.json();
  } finally {
    clearTimeout(metaTimer);
  }

  if (!payload || payload.code !== 0 || !payload.data) {
    throw new Error(payload?.msg || 'TikWM did not return TikTok media data');
  }

  const data = payload.data;
  const mediaUrl = wantVideo
    ? resolveTikWmMediaUrl(data.hdplay) || resolveTikWmMediaUrl(data.play) || resolveTikWmMediaUrl(data.wmplay)
    : resolveTikWmMediaUrl(data.music) || resolveTikWmMediaUrl(data.music_info?.play);
  if (!mediaUrl) {
    throw new Error(wantVideo ? 'TikWM response missing video stream URL' : 'TikWM response missing audio stream URL');
  }
  const audioUrl = mediaUrl;

  const coverSourceUrl =
    resolveTikWmMediaUrl(data.cover) ||
    resolveTikWmMediaUrl(data.origin_cover) ||
    resolveTikWmMediaUrl(data.music_info?.cover);

  const rawTitle =
    (typeof data.title === 'string' && data.title.trim()) ||
    (typeof data.music_info?.title === 'string' && data.music_info.title.trim()) ||
    (wantVideo ? 'TikTok Video Edit' : 'TikTok Audio');
  const title = rawTitle.replace(/\s+/g, ' ').trim().slice(0, 140);

  const rawArtist =
    (typeof data.author?.nickname === 'string' && data.author.nickname.trim()) ||
    (typeof data.music_info?.author === 'string' && data.music_info.author.trim()) ||
    (typeof data.author?.unique_id === 'string' && data.author.unique_id.trim()) ||
    'TikTok';
  const artist = rawArtist.replace(/\s+/g, ' ').trim().slice(0, 100);

  onProgress?.({
    status: 'fetching',
    progress: 22,
    stage: wantVideo ? 'Downloading TikTok MP4 video...' : 'Downloading TikTok MP3...',
    title,
    artist,
    thumbnail: coverSourceUrl || undefined,
  });

  const audioController = new AbortController();
  const audioTimer = setTimeout(() => audioController.abort(), 30000);
  let audioRes;
  try {
    audioRes = await fetch(audioUrl, {
      method: 'GET',
      redirect: 'follow',
      signal: audioController.signal,
      headers: {
        'User-Agent': USER_AGENT,
        Accept: 'audio/*,*/*;q=0.8',
      },
    });
  } catch (err) {
    clearTimeout(audioTimer);
    throw err;
  }

  if (!audioRes.ok || !audioRes.body) {
    clearTimeout(audioTimer);
    throw new Error(`TikWM audio download failed with HTTP ${audioRes.status}`);
  }

  const contentType = (audioRes.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType.startsWith('text/html') || contentType === 'application/json') {
    clearTimeout(audioTimer);
    throw new Error(`TikWM audio URL returned ${contentType} instead of audio`);
  }

  const totalBytes = Number(audioRes.headers.get('content-length') || '0');
  if (totalBytes > MAX_DIRECT_BYTES) {
    clearTimeout(audioTimer);
    throw new Error('TikTok audio file exceeds size limit');
  }

  const ext = wantVideo
    ? '.mp4'
    : getExtForMimeOrName(contentType || 'audio/mpeg', new URL(audioRes.url || audioUrl).pathname || 'audio.mp3');
  const filename = `${id}${ext}`;
  const outPath = path.join(DOWNLOADS_DIR, filename);

  let received = 0;
  let lastReported = 22;
  const nodeReadable = Readable.fromWeb(audioRes.body);

  nodeReadable.on('data', (chunk) => {
    received += chunk.length;
    if (received > MAX_DIRECT_BYTES) {
      nodeReadable.destroy(new Error('TikTok media file exceeds size limit'));
      return;
    }
    if (totalBytes > 0) {
      const pct = Math.min(86, Math.max(22, Math.round(22 + (received / totalBytes) * 64)));
      if (pct >= lastReported + 4) {
        lastReported = pct;
        onProgress?.({
          status: 'fetching',
          progress: pct,
          stage: wantVideo
            ? `Downloading TikTok MP4 (${Math.round((received / totalBytes) * 100)}%)...`
            : `Downloading TikTok MP3 (${Math.round((received / totalBytes) * 100)}%)...`,
        });
      }
    }
  });

  try {
    await pipeline(nodeReadable, fs.createWriteStream(outPath));
  } catch (err) {
    await fsp.unlink(outPath).catch(() => {});
    throw err;
  } finally {
    clearTimeout(audioTimer);
  }

  const stat = await fsp.stat(outPath);
  if (stat.size < 1024) {
    await fsp.unlink(outPath).catch(() => {});
    throw new Error('TikWM returned an empty or truncated media file');
  }

  onProgress?.({ status: 'converting', progress: 92, stage: 'Saving TikTok artwork & metadata...' });

  const coverFilename = await downloadCoverImage(coverSourceUrl, id);
  let duration = Number(wantVideo ? data.duration || data.music_info?.duration || 0 : data.music_info?.duration || data.duration || 0);
  if (!Number.isFinite(duration) || duration <= 0) {
    duration = await probeAudioDuration(outPath);
  } else {
    duration = Math.round(duration * 10) / 10;
  }

  return {
    id,
    title,
    artist,
    sourceUrl: url,
    sourceType: 'tiktok',
    filename,
    coverFilename,
    mimeType: wantVideo ? 'video/mp4' : getMimeTypeForExt(ext),
    mediaKind: wantVideo ? 'video' : 'audio',
    sizeBytes: stat.size,
    duration,
    createdAt: new Date().toISOString(),
    favorite: false,
  };
}

export async function downloadDirectAudio({ id, url, onProgress }) {
  await fsp.mkdir(DOWNLOADS_DIR, { recursive: true });
  onProgress?.({ status: 'fetching', progress: 5, stage: 'Connecting to audio source...' });

  const controller = new AbortController();
  const res = await fetch(url, {
    method: 'GET',
    redirect: 'follow',
    signal: controller.signal,
    headers: {
      'User-Agent': USER_AGENT,
      Accept: 'audio/*,*/*;q=0.8',
    },
  });

  if (!res.ok || !res.body) {
    throw new Error(`Direct audio request failed with HTTP ${res.status}`);
  }

  const contentType = (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase();
  if (contentType.startsWith('text/html') || contentType === 'application/json') {
    throw new Error(`URL returned ${contentType} instead of an audio file`);
  }

  const totalBytes = Number(res.headers.get('content-length') || '0');
  if (totalBytes > MAX_DIRECT_BYTES) {
    throw new Error('Remote audio file exceeds the 200 MB limit');
  }

  const cdFilename = parseFilenameFromContentDisposition(res.headers.get('content-disposition'));
  const finalUrl = new URL(res.url || url);
  const rawName = cdFilename || path.basename(finalUrl.pathname) || `${id}.mp3`;
  const ext = getExtForMimeOrName(contentType, rawName);
  const filename = `${id}${ext}`;
  const outPath = path.join(DOWNLOADS_DIR, filename);

  const parsedMeta = parseTitleAndArtistFromFilename(rawName);
  const title = parsedMeta.title;
  const artist = parsedMeta.artist === 'Local Import' ? finalUrl.hostname.replace(/^www\./, '') : parsedMeta.artist;

  onProgress?.({
    status: 'fetching',
    progress: 10,
    stage: 'Downloading audio stream...',
    title,
    artist,
  });

  let received = 0;
  let lastReported = 10;
  const webStream = res.body;
  const nodeReadable = Readable.fromWeb(webStream);

  nodeReadable.on('data', (chunk) => {
    received += chunk.length;
    if (received > MAX_DIRECT_BYTES) {
      nodeReadable.destroy(new Error('Remote audio file exceeds the 200 MB limit'));
      return;
    }
    if (totalBytes > 0) {
      const pct = Math.min(92, Math.max(10, Math.round(10 + (received / totalBytes) * 82)));
      if (pct >= lastReported + 2) {
        lastReported = pct;
        onProgress?.({
          status: 'fetching',
          progress: pct,
          stage: `Downloading audio (${Math.round((received / totalBytes) * 100)}%)...`,
        });
      }
    }
  });

  try {
    await pipeline(nodeReadable, fs.createWriteStream(outPath));
  } catch (err) {
    await fsp.unlink(outPath).catch(() => {});
    throw err;
  }

  onProgress?.({ status: 'converting', progress: 95, stage: 'Analyzing audio metadata...' });

  const stat = await fsp.stat(outPath);
  if (stat.size === 0) {
    await fsp.unlink(outPath).catch(() => {});
    throw new Error('Downloaded audio file is empty');
  }

  const duration = await probeAudioDuration(outPath);
  const isVid = isVideoExtOrMime(ext, contentType);

  return {
    id,
    title,
    artist,
    sourceUrl: url,
    sourceType: 'direct',
    filename,
    coverFilename: null,
    mimeType: getMimeTypeForExt(ext, isVid),
    mediaKind: isVid ? 'video' : 'audio',
    sizeBytes: stat.size,
    duration,
    createdAt: new Date().toISOString(),
    favorite: false,
  };
}

async function cleanupPrefixFiles(prefix, keepNames = new Set()) {
  try {
    const files = await fsp.readdir(DOWNLOADS_DIR);
    for (const file of files) {
      if (file.startsWith(`${prefix}.`) && !keepNames.has(file)) {
        await fsp.unlink(path.join(DOWNLOADS_DIR, file)).catch(() => {});
      }
    }
  } catch {
    // ignore
  }
}

function buildYtDlpArgs({ caps, outputTemplate, url, extractMp3, downloadVideo = false, cookiePath }) {
  const args = [
    ...caps.ytDlpRunner.prefixArgs,
    '--no-playlist',
    '--no-update',
    '--no-mtime',
    '--newline',
    '--progress',
    '--write-info-json',
    '--write-thumbnail',
    '--js-runtimes',
    `node:${process.execPath}`,
    '-o',
    outputTemplate,
  ];

  if (cookiePath) {
    args.push('--cookies', cookiePath);
  }

  if (downloadVideo) {
    if (caps.ffmpeg) {
      if (caps.ffmpegDir) {
        args.push('--ffmpeg-location', caps.ffmpegDir);
      } else if (caps.ffmpegPath && caps.ffmpegPath !== 'ffmpeg') {
        args.push('--ffmpeg-location', caps.ffmpegPath);
      }
      args.push(
        '-f',
        'bestvideo[ext=mp4][height<=1080]+bestaudio[ext=m4a]/best[ext=mp4][height<=1080]/best[ext=mp4]/best',
        '--merge-output-format',
        'mp4',
      );
    } else {
      args.push('-f', 'best[ext=mp4]/best');
    }
  } else if (extractMp3 && caps.ffmpeg) {
    if (caps.ffmpegDir) {
      args.push('--ffmpeg-location', caps.ffmpegDir);
    } else if (caps.ffmpegPath && caps.ffmpegPath !== 'ffmpeg') {
      args.push('--ffmpeg-location', caps.ffmpegPath);
    }
    args.push(
      '--extract-audio',
      '--audio-format',
      'mp3',
      '--audio-quality',
      '0',
      '--add-metadata',
      '--embed-thumbnail',
      '--convert-thumbnails',
      'jpg',
    );
  } else {
    args.push('-f', 'bestaudio[ext=m4a]/bestaudio/best');
  }

  args.push('--', url);
  return args;
}

function executeYtDlpSpawn({ runner, args, onProgress }) {
  let stderrTail = '';
  let lastProgress = 6;

  return new Promise((resolve, reject) => {
    const child = spawn(runner.cmd, args, {
      shell: false,
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    });

    const handleLine = (line) => {
      const trimmed = line.trim();
      if (!trimmed) return;

      const dlMatch = trimmed.match(/\[download\]\s+(\d+(?:\.\d+)?)%/i);
      if (dlMatch) {
        const rawPct = Math.min(100, Math.max(0, parseFloat(dlMatch[1])));
        const mapped = Math.min(82, Math.max(lastProgress, Math.round(10 + rawPct * 0.72)));
        lastProgress = mapped;
        onProgress?.({
          status: 'fetching',
          progress: mapped,
          stage: `Downloading audio (${Math.round(rawPct)}%)...`,
        });
        return;
      }

      if (/\[ExtractAudio\]/i.test(trimmed)) {
        lastProgress = Math.max(lastProgress, 86);
        onProgress?.({
          status: 'converting',
          progress: lastProgress,
          stage: 'Converting to 320kbps MP3...',
        });
        return;
      }

      if (/\[Metadata\]|\[EmbedThumbnail\]|\[ThumbnailsConvertor\]/i.test(trimmed)) {
        lastProgress = Math.max(lastProgress, 93);
        onProgress?.({
          status: 'converting',
          progress: lastProgress,
          stage: 'Embedding artwork & metadata...',
        });
        return;
      }

      if (/Downloading webpage|Extracting URL|Downloading (?:tv|ios|android|web|player)/i.test(trimmed)) {
        lastProgress = Math.max(lastProgress, 8);
        onProgress?.({
          status: 'fetching',
          progress: lastProgress,
          stage: 'Fetching media metadata...',
        });
      }
    };

    let stdoutBuf = '';
    child.stdout.on('data', (chunk) => {
      stdoutBuf += chunk.toString('utf8');
      const lines = stdoutBuf.split(/\r?\n/);
      stdoutBuf = lines.pop() || '';
      for (const line of lines) handleLine(line);
    });

    let stderrBuf = '';
    child.stderr.on('data', (chunk) => {
      const text = chunk.toString('utf8');
      stderrTail = (stderrTail + text).slice(-4000);
      stderrBuf += text;
      const lines = stderrBuf.split(/\r?\n/);
      stderrBuf = lines.pop() || '';
      for (const line of lines) handleLine(line);
    });

    child.on('error', (err) => {
      reject(new Error(`Failed to execute yt-dlp: ${err.message}`));
    });

    child.on('close', (code) => {
      if (stdoutBuf) handleLine(stdoutBuf);
      if (stderrBuf) handleLine(stderrBuf);
      if (code === 0) {
        resolve();
      } else {
        const errorLine = stderrTail
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter((l) => /^ERROR:/i.test(l))
          .pop();
        const combinedErr = `${errorLine || ''}\n${stderrTail}`;
        if (/Sign in to confirm you['’]?re not a bot/i.test(combinedErr)) {
          reject(
            new Error(
              'YouTube blocked this cloud server IP with a sign-in check. Use the Android APK (on-device downloader), run npm run server locally, or set YOUTUBE_COOKIES_BASE64 in Railway Variables.',
            ),
          );
          return;
        }
        reject(new Error(errorLine || `yt-dlp exited with code ${code}`));
      }
    });
  });
}

function isUnrecoverableSourceError(message) {
  return /Video unavailable|Private video|This video is unavailable|Unsupported URL|HTTP Error 404|Sign in to confirm|YouTube blocked this cloud server IP/i.test(
    String(message || ''),
  );
}

export async function downloadWithYtDlp({ id, url, format = 'audio', onProgress }) {
  const wantVideo = format === 'video';
  const caps = await detectCapabilities();
  if (!caps.ytDlp || !caps.ytDlpRunner) {
    throw new Error('yt-dlp is not available on this machine. Install yt-dlp to download media platform links.');
  }

  await fsp.mkdir(DOWNLOADS_DIR, { recursive: true });
  onProgress?.({
    status: 'fetching',
    progress: 6,
    stage: wantVideo ? 'Resolving video stream with yt-dlp...' : 'Resolving media stream with yt-dlp...',
  });

  const cookiePath = await resolveYoutubeCookiesPath();
  const outputTemplate = path.join(DOWNLOADS_DIR, `${id}.%(ext)s`);
  const primaryArgs = buildYtDlpArgs({
    caps,
    outputTemplate,
    url,
    extractMp3: !wantVideo && caps.ffmpeg,
    downloadVideo: wantVideo,
    cookiePath,
  });

  try {
    await executeYtDlpSpawn({
      runner: caps.ytDlpRunner,
      args: primaryArgs,
      onProgress,
    });
  } catch (primaryErr) {
    await cleanupPrefixFiles(id);
    if ((!wantVideo && !caps.ffmpeg) || isUnrecoverableSourceError(primaryErr?.message)) {
      throw primaryErr;
    }

    onProgress?.({
      status: 'fetching',
      progress: 12,
      stage: wantVideo ? 'Retrying with direct MP4 video stream...' : 'Retrying with direct best-audio stream...',
    });

    const fallbackArgs = buildYtDlpArgs({
      caps,
      outputTemplate,
      url,
      extractMp3: false,
      downloadVideo: wantVideo,
      cookiePath,
    });

    try {
      await executeYtDlpSpawn({
        runner: caps.ytDlpRunner,
        args: fallbackArgs,
        onProgress,
      });
    } catch (fallbackErr) {
      await cleanupPrefixFiles(id);
      throw fallbackErr;
    }
  }

  const files = await fsp.readdir(DOWNLOADS_DIR);
  const matching = files.filter((f) => f.startsWith(`${id}.`));

  const infoFile = matching.find((f) => f.endsWith('.info.json'));
  let info = null;
  if (infoFile) {
    try {
      const raw = await fsp.readFile(path.join(DOWNLOADS_DIR, infoFile), 'utf8');
      info = JSON.parse(raw);
    } catch {
      info = null;
    }
  }

  let mediaFile = wantVideo
    ? matching.find((f) => f === `${id}.mp4`) ||
      matching.find((f) => Boolean(VIDEO_EXT_TO_MIME[path.extname(f).toLowerCase()]))
    : matching.find((f) => f === `${id}.mp3`);

  if (!mediaFile) {
    mediaFile = matching.find((f) => {
      const ext = path.extname(f).toLowerCase();
      return Boolean(MEDIA_EXT_TO_MIME[ext]);
    });
  }

  if (!mediaFile) {
    await cleanupPrefixFiles(id);
    throw new Error(wantVideo ? 'Download finished but no video file was produced' : 'Download finished but no audio file was produced');
  }

  const coverFile =
    matching.find((f) => f === `${id}.jpg`) ||
    matching.find((f) => {
      const ext = path.extname(f).toLowerCase();
      return Boolean(IMAGE_EXT_TO_MIME[ext]);
    }) ||
    null;

  const keep = new Set([mediaFile]);
  if (coverFile) keep.add(coverFile);
  await cleanupPrefixFiles(id, keep);

  const audioPath = path.join(DOWNLOADS_DIR, mediaFile);
  const stat = await fsp.stat(audioPath);
  const ext = path.extname(mediaFile).toLowerCase();

  let title = info?.track || info?.title || (wantVideo ? 'Downloaded Video Edit' : 'Downloaded Track');
  let artist = info?.artist || info?.creator || info?.uploader || info?.channel || 'Unknown Artist';
  if (typeof title === 'string' && !info?.artist && /\s+[-–—]\s+/.test(title)) {
    const split = parseTitleAndArtistFromFilename(title);
    if (split.artist !== 'Local Import') {
      artist = split.artist;
      title = split.title;
    }
  }

  let duration = Number(info?.duration || 0);
  if (!Number.isFinite(duration) || duration <= 0) {
    duration = await probeAudioDuration(audioPath);
  } else {
    duration = Math.round(duration * 10) / 10;
  }

  if (info?.thumbnail || coverFile) {
    onProgress?.({
      title,
      artist,
      thumbnail: coverFile ? `/api/tracks/${id}/cover` : info?.thumbnail || undefined,
    });
  }

  const isVid = wantVideo || Boolean(VIDEO_EXT_TO_MIME[ext]);

  return {
    id,
    title: String(title).trim(),
    artist: String(artist).trim(),
    sourceUrl: url,
    sourceType: detectSourceType(url),
    filename: mediaFile,
    coverFilename: coverFile,
    mimeType: getMimeTypeForExt(ext, isVid),
    mediaKind: isVid ? 'video' : 'audio',
    sizeBytes: stat.size,
    duration,
    createdAt: new Date().toISOString(),
    favorite: false,
  };
}

export async function downloadAudioFromUrl({ id, url, format = 'audio', onProgress }) {
  const validation = validateAndNormalizeUrl(url);
  if (!validation.ok) {
    throw new Error(validation.error);
  }

  const { url: safeUrl, parsed, isSearch } = validation;
  const sourceType = detectSourceType(safeUrl);
  const safeFormat = format === 'video' ? 'video' : 'audio';

  return runWithDownloadSlot(
    async () => {
      if (!isSearch && parsed && isLikelyDirectAudioUrl(parsed)) {
        return downloadDirectAudio({ id, url: safeUrl, onProgress });
      }

      if (sourceType === 'tiktok') {
        try {
          return await downloadTikTokWithTikWm({ id, url: safeUrl, format: safeFormat, onProgress });
        } catch (err) {
          console.warn(`[downloader] TikWM failed (${err?.message || err}), falling back to yt-dlp`);
          await cleanupPrefixFiles(id);
          onProgress?.({
            status: 'fetching',
            progress: 10,
            stage: 'Switching to yt-dlp extractor...',
          });
          return downloadWithYtDlp({ id, url: safeUrl, format: safeFormat, onProgress });
        }
      }

      if (!isSearch && sourceType === 'direct') {
        const probe = await probeRemoteAudioContentType(safeUrl);
        if (
          probe.ok &&
          (probe.contentType.startsWith('audio/') || probe.contentType.startsWith('video/')) &&
          !probe.contentType.includes('mpegurl') &&
          !probe.contentType.includes('scpls')
        ) {
          return downloadDirectAudio({ id, url: safeUrl, onProgress });
        }
      }

      return downloadWithYtDlp({ id, url: safeUrl, format: safeFormat, onProgress });
    },
    {
      onQueuePosition: (position) => {
        onProgress?.({
          status: 'queued',
          progress: 0,
          stage: `Queued (#${position} in line)...`,
        });
      },
    },
  );
}
