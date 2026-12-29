import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import http from 'node:http';
import path from 'node:path';
import {
  DOWNLOADS_DIR,
  IMAGE_EXT_TO_MIME,
  LIBRARY_PATH,
  MAX_CONCURRENT_JOBS,
  detectCapabilities,
  downloadAudioFromUrl,
  getDownloadQueueStats,
  getExtForMimeOrName,
  getMimeTypeForExt,
  isVideoExtOrMime,
  parseTitleAndArtistFromFilename,
  probeAudioDuration,
  sanitizeFilenameSegment,
  validateAndNormalizeUrl,
} from './downloader.mjs';

const IS_CLOUD = Boolean(
  process.env.RAILWAY_ENVIRONMENT ||
    process.env.RAILWAY_PROJECT_ID ||
    process.env.RAILWAY_SERVICE_ID ||
    process.env.ENABLE_AUTO_CLEANUP === '1',
);
const HOST = process.env.HOST || (IS_CLOUD ? '0.0.0.0' : '127.0.0.1');
const PORT = Number(process.env.PORT || 3001);
const MAX_UPLOAD_BYTES = 150 * 1024 * 1024; // 150 MB
const MAX_JSON_BYTES = 210 * 1024 * 1024; // allows base64-encoded 150 MB audio
const MAX_JOBS_RETAINED = 100;
const CLEANUP_MAX_AGE_MS =
  Math.max(1, Number(process.env.CLEANUP_MAX_AGE_MINUTES || 20) || 20) * 60 * 1000; // 20 minutes
const CLEANUP_INTERVAL_MS = 5 * 60 * 1000; // every 5 minutes

// Sliding-window per-IP rate limiting for POST /api/download and POST /api/upload
const RATE_LIMIT_SHORT_WINDOW_MS = 60 * 1000; // 60 seconds
const RATE_LIMIT_SHORT_MAX = Math.max(1, Number(process.env.RATE_LIMIT_MINUTE_MAX || 8) || 8);
const RATE_LIMIT_LONG_WINDOW_MS = 15 * 60 * 1000; // 15 minutes
const RATE_LIMIT_LONG_MAX = Math.max(1, Number(process.env.RATE_LIMIT_15M_MAX || 30) || 30);
/** @type {Map<string, number[]>} */
const ipRateLimitTimestamps = new Map();

/** @type {Array<Record<string, any>>} */
let libraryTracks = [];
let persistQueue = Promise.resolve();
/** @type {Map<string, Record<string, any>>} */
const jobs = new Map();

function setCorsHeaders(res) {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS, HEAD');
  res.setHeader(
    'Access-Control-Allow-Headers',
    'Content-Type, Range, X-File-Name, X-Track-Title, X-Track-Artist, X-Duration',
  );
  res.setHeader(
    'Access-Control-Expose-Headers',
    'Content-Range, Accept-Ranges, Content-Length, Content-Disposition',
  );
  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
}

function sendJson(res, statusCode, payload) {
  setCorsHeaders(res);
  const body = JSON.stringify(payload);
  res.writeHead(statusCode, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

function formatPublicTrack(record) {
  const hasCover =
    Boolean(record.coverFilename) &&
    fs.existsSync(path.join(DOWNLOADS_DIR, record.coverFilename));

  return {
    id: record.id,
    title: record.title,
    artist: record.artist,
    sourceUrl: record.sourceUrl || null,
    sourceType: record.sourceType || 'upload',
    filename: record.filename,
    mimeType: record.mimeType || 'audio/mpeg',
    mediaKind:
      record.mediaKind ||
      (isVideoExtOrMime(path.extname(record.filename || ''), record.mimeType) ? 'video' : 'audio'),
    sizeBytes: Number(record.sizeBytes || 0),
    duration: Number(record.duration || 0),
    coverUrl: hasCover ? `/api/tracks/${record.id}/cover` : null,
    audioUrl: `/api/tracks/${record.id}/stream`,
    downloadUrl: `/api/tracks/${record.id}/download`,
    createdAt: record.createdAt,
    favorite: Boolean(record.favorite),
  };
}

async function loadLibrary() {
  await fsp.mkdir(DOWNLOADS_DIR, { recursive: true });
  try {
    const raw = await fsp.readFile(LIBRARY_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    const list = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.tracks) ? parsed.tracks : [];
    libraryTracks = list.filter((t) => {
      if (!t || !t.id || !t.filename) return false;
      return fs.existsSync(path.join(DOWNLOADS_DIR, t.filename));
    });
    if (libraryTracks.length !== list.length) {
      await saveLibrary();
    }
  } catch {
    libraryTracks = [];
    await saveLibrary();
  }
}

function saveLibrary() {
  persistQueue = persistQueue
    .then(async () => {
      await fsp.mkdir(DOWNLOADS_DIR, { recursive: true });
      const tmpPath = `${LIBRARY_PATH}.${process.pid}.${Date.now()}.tmp`;
      const payload = JSON.stringify({ tracks: libraryTracks }, null, 2);
      await fsp.writeFile(tmpPath, payload, 'utf8');
      await fsp.rename(tmpPath, LIBRARY_PATH);
    })
    .catch((err) => {
      console.error('[server] Failed to save library.json:', err.message);
    });
  return persistQueue;
}

function getClientIp(req) {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.trim()) {
    const first = xff.split(',')[0].trim();
    if (first) return first;
  } else if (Array.isArray(xff) && xff.length > 0) {
    const first = String(xff[0]).split(',')[0].trim();
    if (first) return first;
  }
  return req.socket?.remoteAddress || 'unknown';
}

function checkRateLimit(req) {
  const ip = getClientIp(req);
  const now = Date.now();
  const longCutoff = now - RATE_LIMIT_LONG_WINDOW_MS;
  const shortCutoff = now - RATE_LIMIT_SHORT_WINDOW_MS;

  const existing = ipRateLimitTimestamps.get(ip) || [];
  const recentLong = existing.filter((ts) => ts > longCutoff);

  const recentShort = recentLong.filter((ts) => ts > shortCutoff);
  if (recentShort.length >= RATE_LIMIT_SHORT_MAX) {
    const retryAfterMs = Math.max(1000, recentShort[0] + RATE_LIMIT_SHORT_WINDOW_MS - now);
    ipRateLimitTimestamps.set(ip, recentLong);
    return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
  }

  if (recentLong.length >= RATE_LIMIT_LONG_MAX) {
    const retryAfterMs = Math.max(1000, recentLong[0] + RATE_LIMIT_LONG_WINDOW_MS - now);
    ipRateLimitTimestamps.set(ip, recentLong);
    return { allowed: false, retryAfterSeconds: Math.ceil(retryAfterMs / 1000) };
  }

  recentLong.push(now);
  ipRateLimitTimestamps.set(ip, recentLong);

  // Periodic lightweight prune of stale IP buckets
  if (ipRateLimitTimestamps.size > 500) {
    for (const [key, list] of ipRateLimitTimestamps.entries()) {
      if (list.length === 0 || list[list.length - 1] <= longCutoff) {
        ipRateLimitTimestamps.delete(key);
      }
    }
  }

  return { allowed: true, retryAfterSeconds: 0 };
}

function sendRateLimited(res, retryAfterSeconds) {
  setCorsHeaders(res);
  const payload = {
    error: `Too many requests. Please wait ${retryAfterSeconds}s before trying again.`,
    retryAfterSeconds,
  };
  const body = JSON.stringify(payload);
  res.writeHead(429, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(body),
    'Retry-After': String(retryAfterSeconds),
    'Cache-Control': 'no-store',
  });
  res.end(body);
}

async function pruneExpiredDownloads() {
  const cutoff = Date.now() - CLEANUP_MAX_AGE_MS;

  // Never delete files belonging to active or queued jobs
  const protectedTrackIds = new Set();
  for (const job of jobs.values()) {
    if (
      job.trackId &&
      (job.status === 'queued' || job.status === 'fetching' || job.status === 'converting')
    ) {
      protectedTrackIds.add(job.trackId);
    }
  }

  const kept = [];
  let removedTracks = 0;

  for (const track of libraryTracks) {
    if (protectedTrackIds.has(track.id)) {
      kept.push(track);
      continue;
    }

    const createdMs = Date.parse(track.createdAt || '');
    if (Number.isFinite(createdMs) && createdMs < cutoff) {
      removedTracks += 1;
      await fsp.unlink(path.join(DOWNLOADS_DIR, track.filename)).catch(() => {});
      if (track.coverFilename) {
        await fsp.unlink(path.join(DOWNLOADS_DIR, track.coverFilename)).catch(() => {});
      }
    } else {
      kept.push(track);
    }
  }

  if (removedTracks > 0) {
    libraryTracks = kept;
    await saveLibrary();
  }

  // Also prune orphaned/temporary files in downloads/ older than 20 minutes
  const referenced = new Set(['library.json', '.gitkeep']);
  for (const track of libraryTracks) {
    if (track.filename) referenced.add(track.filename);
    if (track.coverFilename) referenced.add(track.coverFilename);
  }

  let removedOrphans = 0;
  try {
    const entries = await fsp.readdir(DOWNLOADS_DIR);
    for (const name of entries) {
      if (referenced.has(name)) continue;

      let isProtectedTemp = false;
      for (const activeId of protectedTrackIds) {
        if (name === activeId || name.startsWith(`${activeId}.`)) {
          isProtectedTemp = true;
          break;
        }
      }
      if (isProtectedTemp) continue;

      const fullPath = path.join(DOWNLOADS_DIR, name);
      try {
        const stat = await fsp.stat(fullPath);
        if (stat.isFile() && stat.mtimeMs < cutoff) {
          await fsp.unlink(fullPath);
          removedOrphans += 1;
        }
      } catch {
        // ignore
      }
    }
  } catch {
    // ignore
  }

  if (removedTracks > 0 || removedOrphans > 0) {
    console.log(
      `[STUDIO Backend] Cleanup pruned ${removedTracks} expired tracks and ${removedOrphans} orphaned files (>20m)`,
    );
  }
}

function createId(prefix) {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

function pruneJobs() {
  while (jobs.size > MAX_JOBS_RETAINED) {
    const oldestKey = jobs.keys().next().value;
    if (!oldestKey) break;
    jobs.delete(oldestKey);
  }
}

function readRawBody(req, maxBytes) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let total = 0;
    let settled = false;

    req.on('data', (chunk) => {
      if (settled) return;
      total += chunk.length;
      if (total > maxBytes) {
        settled = true;
        reject(Object.assign(new Error('Payload too large'), { statusCode: 413 }));
        req.resume();
        return;
      }
      chunks.push(chunk);
    });

    req.on('end', () => {
      if (settled) return;
      settled = true;
      resolve(Buffer.concat(chunks));
    });

    req.on('error', (err) => {
      if (settled) return;
      settled = true;
      reject(err);
    });
  });
}

async function readJsonBody(req, maxBytes = 1024 * 1024) {
  const buf = await readRawBody(req, maxBytes);
  if (buf.length === 0) return {};
  try {
    return JSON.parse(buf.toString('utf8'));
  } catch {
    throw Object.assign(new Error('Invalid JSON request body'), { statusCode: 400 });
  }
}

function parseSingleMultipartFile(bodyBuf, contentType) {
  const boundaryMatch = contentType.match(/boundary=(?:"([^"]+)"|([^;\s]+))/i);
  if (!boundaryMatch) return null;
  const boundary = `--${boundaryMatch[1] || boundaryMatch[2]}`;
  const boundaryBuf = Buffer.from(boundary);
  const start = bodyBuf.indexOf(boundaryBuf);
  if (start === -1) return null;

  let offset = start + boundaryBuf.length;
  while (offset < bodyBuf.length) {
    if (bodyBuf[offset] === 45 && bodyBuf[offset + 1] === 45) break; // --
    if (bodyBuf[offset] === 13 && bodyBuf[offset + 1] === 10) offset += 2;

    const headerEnd = bodyBuf.indexOf(Buffer.from('\r\n\r\n'), offset);
    if (headerEnd === -1) break;
    const headerText = bodyBuf.slice(offset, headerEnd).toString('utf8');
    const dataStart = headerEnd + 4;
    const nextBoundary = bodyBuf.indexOf(boundaryBuf, dataStart);
    if (nextBoundary === -1) break;

    let dataEnd = nextBoundary;
    if (bodyBuf[dataEnd - 2] === 13 && bodyBuf[dataEnd - 1] === 10) {
      dataEnd -= 2;
    }

    const fileMatch = headerText.match(/filename="([^"]+)"/i);
    if (fileMatch) {
      const partMimeMatch = headerText.match(/content-type:\s*([^\r\n]+)/i);
      return {
        filename: fileMatch[1],
        mimeType: partMimeMatch ? partMimeMatch[1].trim() : 'audio/mpeg',
        buffer: bodyBuf.slice(dataStart, dataEnd),
      };
    }

    offset = nextBoundary + boundaryBuf.length;
  }
  return null;
}

async function runDownloadJob(job) {
  const trackId = job.trackId || createId('trk');
  job.trackId = trackId;

  try {
    const record = await downloadAudioFromUrl({
      id: trackId,
      url: job.url,
      format: job.format === 'video' ? 'video' : 'audio',
      onProgress: (patch) => {
        if (patch.status) job.status = patch.status;
        if (typeof patch.progress === 'number') job.progress = patch.progress;
        if (patch.stage) job.stage = patch.stage;
        if (patch.title) job.title = patch.title;
        if (patch.artist) job.artist = patch.artist;
        if (patch.thumbnail) job.thumbnail = patch.thumbnail;
      },
    });

    libraryTracks.unshift(record);
    await saveLibrary();

    const publicTrack = formatPublicTrack(record);
    job.status = 'done';
    job.progress = 100;
    job.stage = 'Ready in Vault';
    job.title = publicTrack.title;
    job.artist = publicTrack.artist;
    if (publicTrack.coverUrl) job.thumbnail = publicTrack.coverUrl;
    job.track = publicTrack;
  } catch (err) {
    job.status = 'error';
    job.stage = 'Download failed';
    job.error = err?.message || 'Unexpected download error';
  }
}

async function handleStreamTrack(req, res, track, isHead) {
  const filePath = path.join(DOWNLOADS_DIR, track.filename);
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    sendJson(res, 404, { error: 'Audio file not found on disk' });
    return;
  }

  const total = stat.size;
  const mimeType = track.mimeType || getMimeTypeForExt(path.extname(track.filename));
  const rangeHeader = req.headers.range;

  setCorsHeaders(res);

  if (rangeHeader) {
    const match = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
    if (!match) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }

    let start;
    let end;

    if (match[1] === '' && match[2] !== '') {
      const suffixLength = Number.parseInt(match[2], 10);
      if (!Number.isFinite(suffixLength) || suffixLength <= 0) {
        res.writeHead(416, { 'Content-Range': `bytes */${total}` });
        res.end();
        return;
      }
      start = Math.max(0, total - suffixLength);
      end = total - 1;
    } else {
      start = Number.parseInt(match[1], 10);
      end = match[2] === '' ? total - 1 : Number.parseInt(match[2], 10);
    }

    if (
      !Number.isFinite(start) ||
      !Number.isFinite(end) ||
      start < 0 ||
      start >= total ||
      end < start
    ) {
      res.writeHead(416, { 'Content-Range': `bytes */${total}` });
      res.end();
      return;
    }

    end = Math.min(end, total - 1);
    const chunkSize = end - start + 1;

    res.writeHead(206, {
      'Content-Type': mimeType,
      'Content-Range': `bytes ${start}-${end}/${total}`,
      'Accept-Ranges': 'bytes',
      'Content-Length': chunkSize,
      'Cache-Control': 'no-cache',
    });

    if (isHead) {
      res.end();
      return;
    }

    const stream = fs.createReadStream(filePath, { start, end });
    stream.on('error', () => {
      if (!res.headersSent) res.writeHead(500);
      res.end();
    });
    stream.pipe(res);
    return;
  }

  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': total,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'no-cache',
  });

  if (isHead) {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

async function handleCoverTrack(req, res, track, isHead) {
  if (!track.coverFilename) {
    sendJson(res, 404, { error: 'Track has no cover artwork' });
    return;
  }
  const coverPath = path.join(DOWNLOADS_DIR, track.coverFilename);
  let stat;
  try {
    stat = await fsp.stat(coverPath);
  } catch {
    sendJson(res, 404, { error: 'Cover file not found on disk' });
    return;
  }

  const ext = path.extname(track.coverFilename).toLowerCase();
  const mime = IMAGE_EXT_TO_MIME[ext] || 'image/jpeg';

  setCorsHeaders(res);
  res.writeHead(200, {
    'Content-Type': mime,
    'Content-Length': stat.size,
    'Cache-Control': 'public, max-age=86400',
  });

  if (isHead) {
    res.end();
    return;
  }

  const stream = fs.createReadStream(coverPath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

async function handleDownloadFile(req, res, track, isHead) {
  const filePath = path.join(DOWNLOADS_DIR, track.filename);
  let stat;
  try {
    stat = await fsp.stat(filePath);
  } catch {
    sendJson(res, 404, { error: 'Audio file not found on disk' });
    return;
  }

  const ext = path.extname(track.filename) || '.mp3';
  const safeBase = sanitizeFilenameSegment(track.title, track.id);
  const asciiName = safeBase.replace(/[^\x20-\x7E]/g, '_') + ext;
  const utf8Name = encodeURIComponent(`${safeBase}${ext}`);
  const mimeType = track.mimeType || getMimeTypeForExt(ext);

  setCorsHeaders(res);
  res.writeHead(200, {
    'Content-Type': mimeType,
    'Content-Length': stat.size,
    'Content-Disposition': `attachment; filename="${asciiName}"; filename*=UTF-8''${utf8Name}`,
    'Cache-Control': 'no-cache',
  });

  if (isHead) {
    res.end();
    return;
  }

  const stream = fs.createReadStream(filePath);
  stream.on('error', () => {
    if (!res.headersSent) res.writeHead(500);
    res.end();
  });
  stream.pipe(res);
}

async function handleUpload(req, res) {
  const contentType = String(req.headers['content-type'] || '').toLowerCase();
  let fileBuffer;
  let rawFilename = '';
  let mimeType = 'audio/mpeg';
  let explicitTitle = '';
  let explicitArtist = '';
  let explicitDuration = 0;

  if (contentType.includes('application/json')) {
    const body = await readJsonBody(req, MAX_JSON_BYTES);
    if (!body || typeof body.dataBase64 !== 'string' || !body.dataBase64.trim()) {
      sendJson(res, 400, { error: 'Missing dataBase64 in JSON upload body' });
      return;
    }

    let b64 = body.dataBase64.trim();
    const dataUrlMatch = b64.match(/^data:([^;]+);base64,(.+)$/i);
    if (dataUrlMatch) {
      if (!body.mimeType) mimeType = dataUrlMatch[1];
      b64 = dataUrlMatch[2];
    }

    fileBuffer = Buffer.from(b64, 'base64');
    if (fileBuffer.length > MAX_UPLOAD_BYTES) {
      sendJson(res, 413, { error: 'Uploaded file exceeds 150 MB limit' });
      return;
    }
    rawFilename = String(body.filename || 'upload.mp3');
    mimeType = String(body.mimeType || mimeType || 'audio/mpeg');
    explicitTitle = typeof body.title === 'string' ? body.title.trim() : '';
    explicitArtist = typeof body.artist === 'string' ? body.artist.trim() : '';
    explicitDuration = Number(body.duration || 0);
  } else if (contentType.includes('multipart/form-data')) {
    const rawBuf = await readRawBody(req, MAX_UPLOAD_BYTES + 1024 * 1024);
    const part = parseSingleMultipartFile(rawBuf, String(req.headers['content-type'] || ''));
    if (!part) {
      sendJson(res, 400, { error: 'No file field found in multipart upload' });
      return;
    }
    fileBuffer = part.buffer;
    rawFilename = part.filename;
    mimeType = part.mimeType;
  } else {
    fileBuffer = await readRawBody(req, MAX_UPLOAD_BYTES);
    const headerName = String(req.headers['x-file-name'] || 'upload.mp3');
    try {
      rawFilename = decodeURIComponent(headerName);
    } catch {
      rawFilename = headerName;
    }
    mimeType = contentType.split(';')[0].trim() || 'audio/mpeg';
    if (req.headers['x-track-title']) {
      try {
        explicitTitle = decodeURIComponent(String(req.headers['x-track-title'])).trim();
      } catch {
        explicitTitle = String(req.headers['x-track-title']).trim();
      }
    }
    if (req.headers['x-track-artist']) {
      try {
        explicitArtist = decodeURIComponent(String(req.headers['x-track-artist'])).trim();
      } catch {
        explicitArtist = String(req.headers['x-track-artist']).trim();
      }
    }
    explicitDuration = Number(req.headers['x-duration'] || 0);
  }

  if (!fileBuffer || fileBuffer.length === 0) {
    sendJson(res, 400, { error: 'Uploaded audio file is empty' });
    return;
  }

  const id = createId('trk');
  const ext = getExtForMimeOrName(mimeType, rawFilename);
  const isVid = isVideoExtOrMime(ext, mimeType);
  const resolvedMime = getMimeTypeForExt(ext, isVid);
  const filename = `${id}${ext}`;
  const outPath = path.join(DOWNLOADS_DIR, filename);

  await fsp.mkdir(DOWNLOADS_DIR, { recursive: true });
  await fsp.writeFile(outPath, fileBuffer);

  const parsedMeta = parseTitleAndArtistFromFilename(rawFilename);
  const duration =
    Number.isFinite(explicitDuration) && explicitDuration > 0
      ? Math.round(explicitDuration * 10) / 10
      : await probeAudioDuration(outPath);

  const record = {
    id,
    title: explicitTitle || parsedMeta.title,
    artist: explicitArtist || parsedMeta.artist,
    sourceUrl: null,
    sourceType: 'upload',
    filename,
    coverFilename: null,
    mimeType: resolvedMime,
    mediaKind: isVid ? 'video' : 'audio',
    sizeBytes: fileBuffer.length,
    duration,
    createdAt: new Date().toISOString(),
    favorite: false,
  };

  libraryTracks.unshift(record);
  await saveLibrary();

  sendJson(res, 201, { track: formatPublicTrack(record) });
}

async function handleRequest(req, res) {
  const method = (req.method || 'GET').toUpperCase();
  const isHead = method === 'HEAD';

  if (method === 'OPTIONS') {
    setCorsHeaders(res);
    res.writeHead(204);
    res.end();
    return;
  }

  let parsedUrl;
  try {
    parsedUrl = new URL(req.url || '/', `http://${req.headers.host || `${HOST}:${PORT}`}`);
  } catch {
    sendJson(res, 400, { error: 'Malformed request URL' });
    return;
  }

  const pathname = parsedUrl.pathname.replace(/\/+$/, '') || '/';

  // GET /
  if ((method === 'GET' || isHead) && pathname === '/') {
    sendJson(res, 200, {
      ok: true,
      service: 'studio-mp3-backend',
      health: '/api/health',
    });
    return;
  }

  // GET /api/health
  if ((method === 'GET' || isHead) && pathname === '/api/health') {
    const caps = await detectCapabilities();
    sendJson(res, 200, {
      ok: true,
      capabilities: {
        ytDlp: caps.ytDlp,
        ffmpeg: caps.ffmpeg,
        directAudio: caps.directAudio,
      },
      ytDlpVersion: caps.ytDlpVersion,
      trackCount: libraryTracks.length,
      queue: getDownloadQueueStats(),
    });
    return;
  }

  // GET /api/tracks
  if ((method === 'GET' || isHead) && pathname === '/api/tracks') {
    sendJson(res, 200, {
      tracks: libraryTracks.map(formatPublicTrack),
    });
    return;
  }

  // POST /api/download
  if (method === 'POST' && pathname === '/api/download') {
    const rl = checkRateLimit(req);
    if (!rl.allowed) {
      sendRateLimited(res, rl.retryAfterSeconds);
      return;
    }

    const body = await readJsonBody(req);
    const validation = validateAndNormalizeUrl(body?.url);
    if (!validation.ok) {
      sendJson(res, 400, { error: validation.error });
      return;
    }

    const format = body?.format === 'video' ? 'video' : 'audio';
    const jobId = createId('job');
    const trackId = createId('trk');
    const job = {
      id: jobId,
      trackId,
      url: validation.url,
      format,
      status: 'queued',
      progress: 0,
      stage: 'Queued',
    };
    jobs.set(jobId, job);
    pruneJobs();

    // Start download job asynchronously (concurrency-limited in downloader.mjs)
    void runDownloadJob(job);

    sendJson(res, 202, { jobId, url: validation.url, format });
    return;
  }

  // GET /api/jobs
  if (method === 'GET' && pathname === '/api/jobs') {
    sendJson(res, 200, { jobs: Array.from(jobs.values()).reverse() });
    return;
  }

  // GET /api/jobs/:jobId
  const jobMatch = pathname.match(/^\/api\/jobs\/([^/]+)$/);
  if (method === 'GET' && jobMatch) {
    const jobId = decodeURIComponent(jobMatch[1]);
    const job = jobs.get(jobId);
    if (!job) {
      sendJson(res, 404, { error: 'Job not found' });
      return;
    }
    sendJson(res, 200, job);
    return;
  }

  // POST /api/upload
  if (method === 'POST' && pathname === '/api/upload') {
    const rl = checkRateLimit(req);
    if (!rl.allowed) {
      sendRateLimited(res, rl.retryAfterSeconds);
      return;
    }

    await handleUpload(req, res);
    return;
  }

  // Track-specific routes: /api/tracks/:id[/stream|/cover|/download]
  const trackSubMatch = pathname.match(/^\/api\/tracks\/([^/]+)(?:\/(stream|cover|download))?$/);
  if (trackSubMatch) {
    const trackId = decodeURIComponent(trackSubMatch[1]);
    const action = trackSubMatch[2] || null;
    const trackIndex = libraryTracks.findIndex((t) => t.id === trackId);

    if (trackIndex === -1) {
      sendJson(res, 404, { error: 'Track not found' });
      return;
    }

    const track = libraryTracks[trackIndex];

    if (!action && method === 'GET') {
      sendJson(res, 200, { track: formatPublicTrack(track) });
      return;
    }

    if (!action && method === 'PATCH') {
      const body = await readJsonBody(req);
      if (typeof body.title === 'string' && body.title.trim()) {
        track.title = body.title.trim().slice(0, 200);
      }
      if (typeof body.artist === 'string' && body.artist.trim()) {
        track.artist = body.artist.trim().slice(0, 200);
      }
      if (typeof body.favorite === 'boolean') {
        track.favorite = body.favorite;
      }
      if (typeof body.duration === 'number' && Number.isFinite(body.duration) && body.duration > 0) {
        track.duration = Math.round(body.duration * 10) / 10;
      }
      await saveLibrary();
      sendJson(res, 200, { track: formatPublicTrack(track) });
      return;
    }

    if (!action && method === 'DELETE') {
      libraryTracks.splice(trackIndex, 1);
      await saveLibrary();

      await fsp.unlink(path.join(DOWNLOADS_DIR, track.filename)).catch(() => {});
      if (track.coverFilename) {
        await fsp.unlink(path.join(DOWNLOADS_DIR, track.coverFilename)).catch(() => {});
      }

      sendJson(res, 200, { ok: true, id: trackId });
      return;
    }

    if (action === 'stream' && (method === 'GET' || isHead)) {
      await handleStreamTrack(req, res, track, isHead);
      return;
    }

    if (action === 'cover' && (method === 'GET' || isHead)) {
      await handleCoverTrack(req, res, track, isHead);
      return;
    }

    if (action === 'download' && (method === 'GET' || isHead)) {
      await handleDownloadFile(req, res, track, isHead);
      return;
    }
  }

  sendJson(res, 404, { error: 'Endpoint not found' });
}

async function main() {
  await loadLibrary();
  const caps = await detectCapabilities(true);

  // Automatic 20-minute cleanup every 5 minutes (skips active/queued job IDs)
  void pruneExpiredDownloads();
  const cleanupTimer = setInterval(() => {
    void pruneExpiredDownloads();
  }, CLEANUP_INTERVAL_MS);
  cleanupTimer.unref();

  const server = http.createServer((req, res) => {
    handleRequest(req, res).catch((err) => {
      const status = Number(err?.statusCode || 500);
      if (!res.headersSent) {
        sendJson(res, status, { error: err?.message || 'Internal server error' });
      } else {
        res.end();
      }
    });
  });

  server.listen(PORT, HOST, () => {
    console.log(
      `[STUDIO Backend] Listening on http://${HOST}:${PORT} | cloud: ${IS_CLOUD} | maxConcurrent: ${MAX_CONCURRENT_JOBS} | cleanup: 20m/5m | yt-dlp: ${
        caps.ytDlp ? `ready (${caps.ytDlpVersion})` : 'unavailable'
      } | ffmpeg: ${caps.ffmpeg ? 'ready' : 'unavailable'} | tracks: ${libraryTracks.length}`,
    );
  });

  const shutdown = () => {
    server.close(() => process.exit(0));
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('[STUDIO Backend] Fatal startup error:', err);
  process.exit(1);
});
