/**
 * Universal zero-dependency pure-TypeScript audio cover art extractor +
 * deterministic gallery-grade vinyl sleeve SVG generator.
 *
 * Supports:
 * 1) MP3: ID3v2.2 (PIC), ID3v2.3 (APIC), ID3v2.4 (APIC + unsync + magic-byte JPEG/PNG/WebP scan)
 * 2) M4A / MP4 / AAC: ISO BMFF moov -> udta -> meta -> ilst -> covr -> data
 * 3) FLAC: Metadata block type 6 (PICTURE)
 * 4) OGG / Opus: Vorbis METADATA_BLOCK_PICTURE= base64 FLAC picture block
 * 5) Deterministic unique vinyl album sleeve SVG when a file has no embedded artwork
 */

const MAX_SCAN_BYTES = 2 * 1024 * 1024; // 2 MB

function bytesToAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  const limit = Math.min(bytes.length, end);
  for (let i = start; i < limit; i++) {
    out += String.fromCharCode(bytes[i]);
  }
  return out;
}

function readSynchsafe32(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] & 0x7f) << 21) |
    ((bytes[offset + 1] & 0x7f) << 14) |
    ((bytes[offset + 2] & 0x7f) << 7) |
    (bytes[offset + 3] & 0x7f)
  );
}

function readUint32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset] << 24) >>> 0) +
    (bytes[offset + 1] << 16) +
    (bytes[offset + 2] << 8) +
    bytes[offset + 3]
  );
}

function readUint24BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2];
}

function removeUnsync(bytes: Uint8Array): Uint8Array {
  const out: number[] = [];
  for (let i = 0; i < bytes.length; i++) {
    out.push(bytes[i]);
    if (bytes[i] === 0xff && i + 1 < bytes.length && bytes[i + 1] === 0x00) {
      i += 1;
    }
  }
  return new Uint8Array(out);
}

interface ExtractedImageRaw {
  bytes: Uint8Array;
  mime: string;
}

/**
 * Scans a slice for genuine JPEG, PNG, or WebP magic headers so malformed ID3 text encodings
 * never prevent extracting valid embedded cover images.
 */
function findEmbeddedImageMagic(
  bytes: Uint8Array,
  start: number,
  end: number,
  fallbackMime = 'image/jpeg',
): ExtractedImageRaw | null {
  const limit = Math.min(bytes.length, end);
  for (let i = start; i + 8 < limit; i++) {
    // JPEG: FF D8 FF
    if (bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff) {
      return { bytes: bytes.slice(i, limit), mime: 'image/jpeg' };
    }
    // PNG: 89 50 4E 47 0D 0A 1A 0A
    if (
      bytes[i] === 0x89 &&
      bytes[i + 1] === 0x50 &&
      bytes[i + 2] === 0x4e &&
      bytes[i + 3] === 0x47 &&
      bytes[i + 4] === 0x0d &&
      bytes[i + 5] === 0x0a &&
      bytes[i + 6] === 0x1a &&
      bytes[i + 7] === 0x0a
    ) {
      return { bytes: bytes.slice(i, limit), mime: 'image/png' };
    }
    // WebP: RIFF....WEBP
    if (
      i + 12 < limit &&
      bytes[i] === 0x52 &&
      bytes[i + 1] === 0x49 &&
      bytes[i + 2] === 0x46 &&
      bytes[i + 3] === 0x46 &&
      bytes[i + 8] === 0x57 &&
      bytes[i + 9] === 0x45 &&
      bytes[i + 10] === 0x42 &&
      bytes[i + 11] === 0x50
    ) {
      return { bytes: bytes.slice(i, limit), mime: 'image/webp' };
    }
  }
  if (limit - start > 64) {
    return { bytes: bytes.slice(start, limit), mime: fallbackMime };
  }
  return null;
}

function parseId3Cover(bytes: Uint8Array): ExtractedImageRaw | null {
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
    return null;
  }

  const major = bytes[3];
  if (major !== 2 && major !== 3 && major !== 4) return null;

  const tagFlags = bytes[5];
  const tagSize = readSynchsafe32(bytes, 6);
  const tagEnd = Math.min(bytes.length, 10 + tagSize);

  const tagUnsync = (tagFlags & 0x80) !== 0 && major < 4;
  const tagSlice = tagUnsync ? removeUnsync(bytes.slice(10, tagEnd)) : bytes.slice(10, tagEnd);

  let pos = 0;

  // Skip extended header if bit 6 (0x40) set on v2.3/v2.4
  if (major >= 3 && (tagFlags & 0x40) !== 0 && pos + 4 <= tagSlice.length) {
    const extSize = major === 4 ? readSynchsafe32(tagSlice, pos) : readUint32BE(tagSlice, pos);
    pos += major === 4 ? extSize : 4 + extSize;
  }

  const headerLen = major === 2 ? 6 : 10;

  while (pos + headerLen <= tagSlice.length) {
    if (tagSlice[pos] === 0 && tagSlice[pos + 1] === 0 && tagSlice[pos + 2] === 0) {
      break;
    }

    const frameId = bytesToAscii(tagSlice, pos, pos + (major === 2 ? 3 : 4));
    let frameSize = 0;
    let frameUnsync = false;

    if (major === 2) {
      frameSize = readUint24BE(tagSlice, pos + 3);
    } else if (major === 3) {
      frameSize = readUint32BE(tagSlice, pos + 4);
    } else {
      const ssSize = readSynchsafe32(tagSlice, pos + 4);
      const rawSize = readUint32BE(tagSlice, pos + 4);
      frameSize =
        ssSize > 0 && pos + 10 + ssSize <= tagSlice.length
          ? ssSize
          : rawSize > 0 && pos + 10 + rawSize <= tagSlice.length
            ? rawSize
            : ssSize;
      frameUnsync = (tagSlice[pos + 9] & 0x02) !== 0;
    }

    pos += headerLen;
    if (frameSize <= 0 || pos + frameSize > tagSlice.length) break;

    if (frameId === 'APIC' || frameId === 'PIC') {
      const rawFrame = tagSlice.slice(pos, pos + frameSize);
      const frame = frameUnsync ? removeUnsync(rawFrame) : rawFrame;
      if (frame.length < 12) return null;

      let cursor = 1; // skip text encoding
      let mime = 'image/jpeg';

      if (frameId === 'PIC') {
        const fmt = bytesToAscii(frame, cursor, cursor + 3).toUpperCase();
        mime = fmt === 'PNG' ? 'image/png' : 'image/jpeg';
        cursor += 4; // 3-byte image format + 1-byte pic type
      } else {
        let mimeEnd = cursor;
        while (mimeEnd < frame.length && frame[mimeEnd] !== 0) mimeEnd++;
        const rawMime = bytesToAscii(frame, cursor, mimeEnd).trim().toLowerCase();
        if (rawMime.includes('png')) mime = 'image/png';
        else if (rawMime.includes('webp')) mime = 'image/webp';
        else mime = 'image/jpeg';
        cursor = mimeEnd + 2; // null + picture type
      }

      // Use magic-byte scan from cursor onward (handles UTF-16/UTF-8 descriptions reliably)
      return findEmbeddedImageMagic(frame, Math.min(cursor, frame.length), frame.length, mime);
    }

    pos += frameSize;
  }

  return null;
}

function parseFlacPictureBlock(block: Uint8Array): ExtractedImageRaw | null {
  if (block.length < 32) return null;
  let pos = 4; // skip picture type
  const mimeLen = readUint32BE(block, pos);
  pos += 4;
  if (pos + mimeLen + 4 > block.length) return null;
  const rawMime = bytesToAscii(block, pos, pos + mimeLen).trim().toLowerCase();
  const mime = rawMime.includes('png')
    ? 'image/png'
    : rawMime.includes('webp')
      ? 'image/webp'
      : 'image/jpeg';
  pos += mimeLen;

  const descLen = readUint32BE(block, pos);
  pos += 4 + descLen + 16; // desc + width/height/depth/colors
  if (pos + 4 > block.length) return null;

  const dataLen = readUint32BE(block, pos);
  pos += 4;
  if (dataLen <= 32 || pos + dataLen > block.length) {
    return findEmbeddedImageMagic(block, Math.min(pos, block.length), block.length, mime);
  }
  return { bytes: block.slice(pos, pos + dataLen), mime };
}

function parseFlacCover(bytes: Uint8Array): ExtractedImageRaw | null {
  if (bytes.length < 8 || bytesToAscii(bytes, 0, 4) !== 'fLaC') return null;
  let pos = 4;
  while (pos + 4 <= bytes.length) {
    const header = bytes[pos];
    const isLast = (header & 0x80) !== 0;
    const blockType = header & 0x7f;
    const blockLen = readUint24BE(bytes, pos + 1);
    pos += 4;
    if (pos + blockLen > bytes.length) break;

    if (blockType === 6) {
      return parseFlacPictureBlock(bytes.slice(pos, pos + blockLen));
    }

    pos += blockLen;
    if (isLast) break;
  }
  return null;
}

function parseMp4Covr(bytes: Uint8Array, start: number, end: number): ExtractedImageRaw | null {
  let pos = start;
  const limit = Math.min(bytes.length, end);

  while (pos + 8 <= limit) {
    let boxSize = readUint32BE(bytes, pos);
    const boxType = bytesToAscii(bytes, pos + 4, pos + 8);
    let headerLen = 8;

    if (boxSize === 1 && pos + 16 <= limit) {
      // 64-bit extended size (low 32 bits sufficient for <2MB scan)
      boxSize = readUint32BE(bytes, pos + 12);
      headerLen = 16;
    } else if (boxSize === 0) {
      boxSize = limit - pos;
    }

    if (boxSize < headerLen || pos + boxSize > limit) break;

    const payloadStart = pos + headerLen;
    const boxEnd = pos + boxSize;

    if (boxType === 'moov' || boxType === 'udta' || boxType === 'ilst' || boxType === 'covr') {
      const hit = parseMp4Covr(bytes, payloadStart, boxEnd);
      if (hit) return hit;
    } else if (boxType === 'meta') {
      // FullBox: 4-byte version+flags before child atoms
      const hit = parseMp4Covr(bytes, payloadStart + 4, boxEnd);
      if (hit) return hit;
    } else if (boxType === 'data') {
      // 4B type indicator (13=JPEG, 14=PNG) + 4B locale -> image bytes
      if (payloadStart + 8 < boxEnd) {
        const typeInd = readUint32BE(bytes, payloadStart);
        const mime = typeInd === 14 ? 'image/png' : 'image/jpeg';
        return findEmbeddedImageMagic(bytes, payloadStart + 8, boxEnd, mime);
      }
    }

    pos = boxEnd;
  }
  return null;
}

function parseOggCover(bytes: Uint8Array): ExtractedImageRaw | null {
  if (bytes.length < 32 || bytesToAscii(bytes, 0, 4) !== 'OggS') return null;
  const marker = 'METADATA_BLOCK_PICTURE=';
  const markerCodes = Array.from(marker).map((c) => c.charCodeAt(0));

  for (let i = 0; i + markerCodes.length + 16 < bytes.length; i++) {
    let matched = true;
    for (let j = 0; j < markerCodes.length; j++) {
      if (bytes[i + j] !== markerCodes[j]) {
        matched = false;
        break;
      }
    }
    if (!matched) continue;

    // Vorbis comment length sits 4 bytes before field (little-endian uint32)
    let end = bytes.length;
    if (i >= 4) {
      const fieldLen =
        bytes[i - 4] |
        (bytes[i - 3] << 8) |
        (bytes[i - 2] << 16) |
        ((bytes[i - 1] << 24) >>> 0);
      if (fieldLen > markerCodes.length && i + fieldLen <= bytes.length) {
        end = i + fieldLen;
      }
    }

    const b64Start = i + markerCodes.length;
    let b64 = '';
    for (let k = b64Start; k < end; k++) {
      const ch = bytes[k];
      if (
        (ch >= 65 && ch <= 90) ||
        (ch >= 97 && ch <= 122) ||
        (ch >= 48 && ch <= 57) ||
        ch === 43 ||
        ch === 47 ||
        ch === 61
      ) {
        b64 += String.fromCharCode(ch);
      } else {
        break;
      }
    }

    if (b64.length > 48 && typeof window !== 'undefined') {
      try {
        const bin = window.atob(b64);
        const decoded = new Uint8Array(bin.length);
        for (let m = 0; m < bin.length; m++) decoded[m] = bin.charCodeAt(m);
        return parseFlacPictureBlock(decoded);
      } catch {
        return null;
      }
    }
  }
  return null;
}

function resizeBlobToDataUrl(blob: Blob, maxPx = 360): Promise<string | null> {
  return new Promise((resolve) => {
    const fallbackFileReader = () => {
      try {
        const reader = new FileReader();
        reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : null);
        reader.onerror = () => resolve(null);
        reader.readAsDataURL(blob);
      } catch {
        resolve(null);
      }
    };

    if (typeof document === 'undefined' || typeof URL === 'undefined') {
      fallbackFileReader();
      return;
    }

    const objUrl = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width;
        const h = img.naturalHeight || img.height;
        if (!w || !h) {
          URL.revokeObjectURL(objUrl);
          fallbackFileReader();
          return;
        }
        const scale = Math.min(1, maxPx / Math.max(w, h));
        const targetW = Math.max(1, Math.round(w * scale));
        const targetH = Math.max(1, Math.round(h * scale));
        const canvas = document.createElement('canvas');
        canvas.width = targetW;
        canvas.height = targetH;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          URL.revokeObjectURL(objUrl);
          fallbackFileReader();
          return;
        }
        ctx.drawImage(img, 0, 0, targetW, targetH);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.86);
        URL.revokeObjectURL(objUrl);
        resolve(dataUrl);
      } catch {
        URL.revokeObjectURL(objUrl);
        fallbackFileReader();
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objUrl);
      fallbackFileReader();
    };
    img.src = objUrl;
  });
}

/**
 * Extracts embedded album cover artwork from MP3 (ID3v2.2/2.3/2.4), M4A/MP4, FLAC, or OGG/Opus.
 */
export async function extractEmbeddedAudioCover(
  fileOrBlob: Blob,
  _filename?: string,
): Promise<string | null> {
  try {
    if (!fileOrBlob || fileOrBlob.size < 32) return null;

    const sliceSize = Math.min(fileOrBlob.size, MAX_SCAN_BYTES);
    const buffer = await fileOrBlob.slice(0, sliceSize).arrayBuffer();
    const bytes = new Uint8Array(buffer);

    let extracted: ExtractedImageRaw | null = null;

    // 1) MP3 / ID3v2
    if (bytes[0] === 0x49 && bytes[1] === 0x44 && bytes[2] === 0x33) {
      extracted = parseId3Cover(bytes);
    }

    // 2) M4A / MP4 / AAC (ISO BMFF)
    if (!extracted && bytes.length >= 12 && bytesToAscii(bytes, 4, 8) === 'ftyp') {
      extracted = parseMp4Covr(bytes, 0, bytes.length);
    }

    // 3) FLAC
    if (!extracted && bytesToAscii(bytes, 0, 4) === 'fLaC') {
      extracted = parseFlacCover(bytes);
    }

    // 4) OGG / Opus
    if (!extracted && bytesToAscii(bytes, 0, 4) === 'OggS') {
      extracted = parseOggCover(bytes);
    }

    if (!extracted || extracted.bytes.length < 64) {
      return null;
    }

    const blob = new Blob([extracted.bytes.buffer as ArrayBuffer], { type: extracted.mime });
    return await resizeBlobToDataUrl(blob, 360);
  } catch {
    return null;
  }
}

export const extractEmbeddedMp3Cover = extractEmbeddedAudioCover;

/**
 * Converts a remote cover image URL (e.g. Railway /api/tracks/:id/cover) into a persistent
 * data URL so browser-vault tracks keep their real YouTube/TikTok artwork even offline.
 */
export async function fetchCoverAsDataUrl(url: string): Promise<string | null> {
  try {
    if (!url || url.startsWith('data:') || url.startsWith('./assets/')) return null;
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const blob = await res.blob();
    if (!blob.type.startsWith('image/') || blob.size < 128) return null;
    return await resizeBlobToDataUrl(blob, 360);
  } catch {
    return null;
  }
}

// 12 Curated Music-Label Vinyl Sleeve Colorways
const VINYL_PALETTES: readonly [string, string, string, string][] = [
  ['#1E1B4B', '#FF5D0A', '#FDBA74', '#0B0B0D'], // Solar Ember
  ['#0F172A', '#2563EB', '#38BDF8', '#09090B'], // Cobalt Pulse
  ['#2A0A1E', '#E11D48', '#FDA4AF', '#0B0B0D'], // Velvet Rose
  ['#052E16', '#10B981', '#6EE7B7', '#09090B'], // Emerald Dub
  ['#1E1038', '#8B5CF6', '#DDD6FE', '#0B0B0D'], // Ultraviolet
  ['#291509', '#F59E0B', '#FDE68A', '#0B0B0D'], // Amber Vinyl
  ['#2D0A0A', '#DC2626', '#FCA5A5', '#0B0B0D'], // Crimson Tape
  ['#082F49', '#06B6D4', '#A5F3FC', '#09090B'], // Cyan Horizon
  ['#17153B', '#6366F1', '#C7D2FE', '#0B0B0D'], // Indigo Mist
  ['#271710', '#EA580C', '#FED7AA', '#0B0B0D'], // Copper Soul
  ['#1A2E05', '#84CC16', '#D9F99D', '#09090B'], // Neon Lime
  ['#18181B', '#EAB308', '#FEF08A', '#09090B'], // Obsidian Gold
];

function hashString(str: string): number {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function getMonogram(title: string, artist?: string): string {
  const words = (title || '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean);

  if (words.length >= 2) {
    return `${words[0][0]}${words[1][0]}`.toUpperCase();
  }
  if (words.length === 1 && words[0].length >= 2) {
    return words[0].slice(0, 2).toUpperCase();
  }
  if (artist && artist.trim().length >= 2) {
    return artist.trim().slice(0, 2).toUpperCase();
  }
  return 'YM';
}

function escapeXml(str: string): string {
  return str.replace(/[<>&'"]/g, (ch) => {
    switch (ch) {
      case '<':
        return '&lt;';
      case '>':
        return '&gt;';
      case '&':
        return '&amp;';
      case "'":
        return '&apos;';
      case '"':
        return '&quot;';
      default:
        return ch;
    }
  });
}

/**
 * Generates a unique, deterministic 320x320 vinyl album sleeve SVG data URL
 * so tracks with zero embedded artwork still get their own distinct, recognizable cover icon.
 */
export function generateUniqueTrackCover(title: string, artist = ''): string {
  const seed = hashString(`${title.trim().toLowerCase()}::${artist.trim().toLowerCase()}`);
  const [bgDark, accent, highlight, discCore] = VINYL_PALETTES[seed % VINYL_PALETTES.length];
  const angle = 25 + (seed % 130);
  const orbX = 28 + ((seed >> 4) % 44);
  const orbY = 24 + ((seed >> 8) % 36);
  const monogram = escapeXml(getMonogram(title, artist));

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 320 320" width="320" height="320">
  <defs>
    <linearGradient id="bg" x1="0%" y1="0%" x2="100%" y2="100%" gradientTransform="rotate(${angle} 0.5 0.5)">
      <stop offset="0%" stop-color="${bgDark}"/>
      <stop offset="62%" stop-color="${discCore}"/>
      <stop offset="100%" stop-color="${accent}" stop-opacity="0.88"/>
    </linearGradient>
    <radialGradient id="glow" cx="${orbX}%" cy="${orbY}%" r="62%">
      <stop offset="0%" stop-color="${highlight}" stop-opacity="0.52"/>
      <stop offset="48%" stop-color="${accent}" stop-opacity="0.24"/>
      <stop offset="100%" stop-color="${bgDark}" stop-opacity="0"/>
    </radialGradient>
    <radialGradient id="label" cx="35%" cy="30%" r="70%">
      <stop offset="0%" stop-color="${highlight}"/>
      <stop offset="55%" stop-color="${accent}"/>
      <stop offset="100%" stop-color="${bgDark}"/>
    </radialGradient>
  </defs>
  <rect width="320" height="320" fill="url(#bg)"/>
  <rect width="320" height="320" fill="url(#glow)"/>
  <circle cx="160" cy="160" r="122" fill="${discCore}" fill-opacity="0.72" stroke="${highlight}" stroke-opacity="0.16" stroke-width="1.5"/>
  <circle cx="160" cy="160" r="106" fill="none" stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="1"/>
  <circle cx="160" cy="160" r="90" fill="none" stroke="#FFFFFF" stroke-opacity="0.07" stroke-width="1"/>
  <circle cx="160" cy="160" r="74" fill="none" stroke="#FFFFFF" stroke-opacity="0.09" stroke-width="1"/>
  <path d="M 74 74 A 122 122 0 0 1 246 74" fill="none" stroke="${highlight}" stroke-opacity="0.28" stroke-width="3" stroke-linecap="round"/>
  <circle cx="160" cy="160" r="52" fill="url(#label)" stroke="#FFFFFF" stroke-opacity="0.24" stroke-width="1.5"/>
  <text x="160" y="172" text-anchor="middle" font-family="system-ui,-apple-system,sans-serif" font-weight="800" font-size="34" letter-spacing="-1" fill="#FFFFFF">${monogram}</text>
  <circle cx="160" cy="160" r="7" fill="${discCore}" fill-opacity="0.85" stroke="#FFFFFF" stroke-opacity="0.35" stroke-width="1"/>
</svg>`;

  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
