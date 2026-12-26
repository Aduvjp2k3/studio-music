import { Capacitor, registerPlugin } from '@capacitor/core';
import { DEFAULT_COVER_URL, generateWaveformPeaks } from '../data/mockData';
import type { StudioTrack } from '../types/studio';

interface NativeDeviceAudioItem {
  id: string;
  title: string;
  artist?: string;
  album?: string;
  duration?: number;
  sizeBytes?: number;
  mimeType?: string;
  path?: string;
  coverPath?: string;
  contentUri?: string;
  folder?: string;
  createdAt?: string;
}

interface DeviceMusicPluginInterface {
  scanAudio(): Promise<{ tracks: NativeDeviceAudioItem[] }>;
  readTrackData(options: {
    contentUri: string;
    mimeType?: string;
  }): Promise<{ dataUrl: string }>;
}

const DeviceMusic = registerPlugin<DeviceMusicPluginInterface>('DeviceMusic');

const AUDIO_FILE_EXT_RE = /\.(mp3|wav|m4a|ogg|flac|aac|opus)$/i;
const MAX_BROWSER_SCAN_FILES = 250;

export function isNativeAndroid(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

function stableHash(str: string): number {
  let h = 0;
  for (let i = 0; i < str.length; i++) {
    h = (h * 31 + str.charCodeAt(i)) | 0;
  }
  return Math.abs(h);
}

export async function scanNativeDeviceAudio(): Promise<StudioTrack[]> {
  const response = await DeviceMusic.scanAudio();
  const rawList = Array.isArray(response?.tracks) ? response.tracks : [];

  return rawList.map((item) => {
    const cleanPath = item.path?.trim();
    const convertedUrl = cleanPath ? Capacitor.convertFileSrc(cleanPath) : undefined;
    const cleanCover = item.coverPath?.trim();
    const coverUrl = cleanCover ? Capacitor.convertFileSrc(cleanCover) : DEFAULT_COVER_URL;
    const folder = item.folder?.trim() || 'Device';

    return {
      id: item.id || `device-${stableHash(item.contentUri || item.title)}`,
      title: item.title || 'Untitled Audio',
      artist: item.artist || 'Unknown Artist',
      album: item.album || undefined,
      genre: folder,
      bpm: 96 + (stableHash(item.id || item.title) % 36),
      duration:
        typeof item.duration === 'number' && item.duration > 0 ? item.duration : 180,
      coverUrl,
      audioUrl: convertedUrl,
      downloadUrl: convertedUrl,
      sourceType: 'device',
      sizeBytes: item.sizeBytes,
      favorite: false,
      createdAt: item.createdAt || new Date().toISOString(),
      deviceContentUri: item.contentUri,
      folder,
      mimeType: item.mimeType || 'audio/mpeg',
      peaks: generateWaveformPeaks(item.id || item.title, 72),
    };
  });
}

/**
 * Scoped-Storage fallback for Android OEMs that restrict direct file:// path access:
 * reads the MediaStore content:// URI through DeviceMusicPlugin and converts to a fast Blob URL.
 */
export async function resolveDeviceTrackBlobUrl(
  contentUri: string,
  mimeType = 'audio/mpeg',
): Promise<string | null> {
  if (!contentUri || !isNativeAndroid()) return null;
  try {
    const { dataUrl } = await DeviceMusic.readTrackData({ contentUri, mimeType });
    if (!dataUrl || !dataUrl.includes(',')) return null;

    const [header, b64] = dataUrl.split(',', 2);
    const mimeMatch = header.match(/data:([^;]+);base64/i);
    const resolvedMime = mimeMatch?.[1] || mimeType || 'audio/mpeg';

    const binaryStr = window.atob(b64);
    const len = binaryStr.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
      bytes[i] = binaryStr.charCodeAt(i);
    }

    const blob = new Blob([bytes], { type: resolvedMime });
    return URL.createObjectURL(blob);
  } catch {
    return null;
  }
}

interface FsHandle {
  kind: 'file' | 'directory';
  name: string;
  getFile?: () => Promise<File>;
  values?: () => AsyncIterableIterator<FsHandle>;
}

async function walkDirectoryForAudio(
  dirHandle: FsHandle,
  out: File[],
  depth = 0,
): Promise<void> {
  if (depth > 4 || out.length >= MAX_BROWSER_SCAN_FILES || !dirHandle.values) return;

  for await (const entry of dirHandle.values()) {
    if (out.length >= MAX_BROWSER_SCAN_FILES) break;
    if (entry.kind === 'file' && entry.getFile) {
      if (AUDIO_FILE_EXT_RE.test(entry.name)) {
        try {
          const file = await entry.getFile();
          out.push(file);
        } catch {
          // Skip unreadable entry cleanly
        }
      }
    } else if (entry.kind === 'directory') {
      try {
        await walkDirectoryForAudio(entry, out, depth + 1);
      } catch {
        // Skip inaccessible subfolder cleanly
      }
    }
  }
}

function pickMultipleAudioFilesFallback(): Promise<File[]> {
  if (typeof document === 'undefined') return Promise.resolve([]);

  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.opus';
    input.multiple = true;
    input.style.position = 'fixed';
    input.style.opacity = '0';
    input.style.pointerEvents = 'none';
    input.style.width = '1px';
    input.style.height = '1px';

    let settled = false;
    const cleanup = (files: File[]) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', handleWindowFocus);
      if (input.parentNode) input.parentNode.removeChild(input);
      resolve(files);
    };

    const handleWindowFocus = () => {
      window.setTimeout(() => {
        if (!settled) cleanup(Array.from(input.files ?? []));
      }, 350);
    };

    input.addEventListener('change', () => {
      cleanup(Array.from(input.files ?? []));
    });

    input.addEventListener('cancel', () => {
      cleanup([]);
    });

    document.body.appendChild(input);
    window.addEventListener('focus', handleWindowFocus, { once: true });
    input.click();
  });
}

/**
 * Cross-platform browser scanner:
 * - Desktop Chrome/Edge: opens native folder picker (`showDirectoryPicker`) & recursively gathers MP3/audio files.
 * - Mobile web / Safari / Firefox: triggers multi-select audio picker.
 */
export async function scanBrowserFolderAudio(): Promise<File[]> {
  if (typeof window === 'undefined') return [];

  const winWithPicker = window as unknown as {
    showDirectoryPicker?: (opts?: { mode?: 'read' }) => Promise<FsHandle>;
  };

  if (typeof winWithPicker.showDirectoryPicker === 'function') {
    try {
      const rootDir = await winWithPicker.showDirectoryPicker({ mode: 'read' });
      const collected: File[] = [];
      await walkDirectoryForAudio(rootDir, collected, 0);
      return collected;
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        return [];
      }
      // Fall back to standard multi-file picker if folder API is blocked by policy/iframe
    }
  }

  return pickMultipleAudioFilesFallback();
}
