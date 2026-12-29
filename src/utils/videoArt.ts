import type { MediaKind } from '../types/studio';

export const VIDEO_FILE_EXT_RE = /\.(mp4|webm|mov|m4v|ogv|mkv)$/i;
export const AUDIO_FILE_EXT_RE = /\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i;
export const DIRECT_AUDIO_URL_RE = /\.(mp3|wav|ogg|m4a|flac|aac|opus)(\?|#|$)/i;
export const DIRECT_VIDEO_URL_RE = /\.(mp4|webm|mov|m4v|ogv)(\?|#|$)/i;

export function isVideoMimeOrName(mimeType?: string | null, nameOrUrl?: string | null): boolean {
  const mime = (mimeType || '').trim().toLowerCase();
  if (mime.startsWith('video/')) return true;
  const target = (nameOrUrl || '').trim();
  if (!target) return false;
  return DIRECT_VIDEO_URL_RE.test(target) || VIDEO_FILE_EXT_RE.test(target);
}

export function detectMediaKind(
  explicit?: MediaKind,
  mimeType?: string | null,
  nameOrUrl?: string | null,
): MediaKind {
  if (explicit === 'video' || explicit === 'audio') return explicit;
  return isVideoMimeOrName(mimeType, nameOrUrl) ? 'video' : 'audio';
}

export function isSupportedMediaFile(file: File): boolean {
  const type = (file.type || '').toLowerCase();
  if (type.startsWith('audio/') || type.startsWith('video/')) return true;
  return AUDIO_FILE_EXT_RE.test(file.name) || VIDEO_FILE_EXT_RE.test(file.name);
}

/**
 * Captures a crisp 16:9 or square frame thumbnail from a local video Blob/File
 * so uploaded video music edits display a real visual preview in the Vault.
 */
export function extractVideoThumbnail(fileOrBlob: Blob): Promise<string | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }

  return new Promise((resolve) => {
    const video = document.createElement('video');
    const objectUrl = URL.createObjectURL(fileOrBlob);
    let settled = false;

    const cleanup = (result: string | null) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      video.onloadeddata = null;
      video.onseeked = null;
      video.onerror = null;
      try {
        video.pause();
        video.removeAttribute('src');
        video.load();
      } catch {
        // ignore cleanup errors
      }
      URL.revokeObjectURL(objectUrl);
      resolve(result);
    };

    const timeoutId = window.setTimeout(() => cleanup(null), 4500);

    const captureFrame = () => {
      try {
        const vw = video.videoWidth;
        const vh = video.videoHeight;
        if (!vw || !vh) {
          cleanup(null);
          return;
        }
        const maxSide = 480;
        const scale = Math.min(1, maxSide / Math.max(vw, vh));
        const cw = Math.max(120, Math.round(vw * scale));
        const ch = Math.max(120, Math.round(vh * scale));

        const canvas = document.createElement('canvas');
        canvas.width = cw;
        canvas.height = ch;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          cleanup(null);
          return;
        }
        ctx.drawImage(video, 0, 0, cw, ch);
        const dataUrl = canvas.toDataURL('image/jpeg', 0.84);
        cleanup(dataUrl && dataUrl.length > 100 ? dataUrl : null);
      } catch {
        cleanup(null);
      }
    };

    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';
    video.crossOrigin = 'anonymous';

    video.onloadeddata = () => {
      try {
        const targetTime =
          Number.isFinite(video.duration) && video.duration > 1.2
            ? Math.min(1.2, video.duration * 0.18)
            : 0.05;
        if (targetTime > 0.02) {
          video.currentTime = targetTime;
        } else {
          captureFrame();
        }
      } catch {
        captureFrame();
      }
    };

    video.onseeked = () => {
      captureFrame();
    };

    video.onerror = () => cleanup(null);
    video.src = objectUrl;
  });
}

/**
 * Probes media duration for both audio and video URLs.
 */
export function probeMediaDuration(url: string, mediaKind: MediaKind = 'audio'): Promise<number | null> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    const el = mediaKind === 'video' ? document.createElement('video') : new Audio();
    let settled = false;
    const finish = (val: number | null) => {
      if (settled) return;
      settled = true;
      el.src = '';
      resolve(val);
    };
    const timer = window.setTimeout(() => finish(null), 4500);
    el.preload = 'metadata';
    el.onloadedmetadata = () => {
      window.clearTimeout(timer);
      finish(
        Number.isFinite(el.duration) && el.duration > 0 ? Math.round(el.duration) : null,
      );
    };
    el.onerror = () => {
      window.clearTimeout(timer);
      finish(null);
    };
    el.src = url;
  });
}
