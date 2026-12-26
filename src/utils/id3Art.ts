/**
 * Zero-dependency pure-TypeScript ID3v2.3 / ID3v2.4 APIC embedded cover art extractor.
 * Parses the first 512 KB of an MP3 File and returns a compact <= 360px JPEG/PNG data URL,
 * or null if no embedded artwork exists.
 */

function bytesToAscii(bytes: Uint8Array, start: number, end: number): string {
  let out = '';
  for (let i = start; i < end; i++) {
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
        const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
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

export async function extractEmbeddedMp3Cover(file: File): Promise<string | null> {
  try {
    if (!file || file.size < 32) return null;
    const isLikelyMp3 =
      file.type === 'audio/mpeg' ||
      file.type === 'audio/mp3' ||
      /\.mp3$/i.test(file.name);
    if (!isLikelyMp3) return null;

    const sliceSize = Math.min(file.size, 512 * 1024);
    const buffer = await file.slice(0, sliceSize).arrayBuffer();
    const bytes = new Uint8Array(buffer);

    // Check "ID3" magic header
    if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) {
      return null;
    }

    const majorVersion = bytes[3];
    if (majorVersion !== 3 && majorVersion !== 4) return null;

    const flags = bytes[5];
    const tagSize = readSynchsafe32(bytes, 6);
    const tagEnd = Math.min(bytes.length, 10 + tagSize);

    let pos = 10;

    // Skip extended header if present (bit 6 = 0x40)
    if ((flags & 0x40) !== 0 && pos + 4 <= tagEnd) {
      const extSize =
        majorVersion === 4 ? readSynchsafe32(bytes, pos) : readUint32BE(bytes, pos);
      pos += majorVersion === 4 ? extSize : 4 + extSize;
    }

    while (pos + 10 <= tagEnd) {
      // Padding reached
      if (bytes[pos] === 0 && bytes[pos + 1] === 0 && bytes[pos + 2] === 0 && bytes[pos + 3] === 0) {
        break;
      }

      const frameId = bytesToAscii(bytes, pos, pos + 4);
      const frameSize =
        majorVersion === 4 ? readSynchsafe32(bytes, pos + 4) : readUint32BE(bytes, pos + 4);

      pos += 10;
      if (frameSize <= 0 || pos + frameSize > tagEnd) break;

      if (frameId === 'APIC') {
        const frameEnd = pos + frameSize;
        const encoding = bytes[pos];
        let cursor = pos + 1;

        // Read null-terminated MIME type
        let mimeEnd = cursor;
        while (mimeEnd < frameEnd && bytes[mimeEnd] !== 0) {
          mimeEnd++;
        }
        let mime = bytesToAscii(bytes, cursor, mimeEnd).trim().toLowerCase();
        if (!mime || mime === 'jpg' || mime === 'jpeg') mime = 'image/jpeg';
        else if (mime === 'png') mime = 'image/png';
        else if (!mime.startsWith('image/')) mime = 'image/jpeg';

        cursor = mimeEnd + 1; // skip null
        if (cursor >= frameEnd) break;

        cursor += 1; // skip picture type byte
        if (cursor >= frameEnd) break;

        // Skip null-terminated description string (UTF-16 uses 0x00 0x00)
        if (encoding === 1 || encoding === 2) {
          while (cursor + 1 < frameEnd) {
            if (bytes[cursor] === 0 && bytes[cursor + 1] === 0) {
              cursor += 2;
              break;
            }
            cursor += 2;
          }
        } else {
          while (cursor < frameEnd && bytes[cursor] !== 0) {
            cursor++;
          }
          cursor += 1;
        }

        if (cursor < frameEnd && frameEnd - cursor > 128) {
          const imgBytes = bytes.slice(cursor, frameEnd);
          const blob = new Blob([imgBytes], { type: mime });
          return await resizeBlobToDataUrl(blob, 360);
        }
        break;
      }

      pos += frameSize;
    }

    return null;
  } catch {
    return null;
  }
}
