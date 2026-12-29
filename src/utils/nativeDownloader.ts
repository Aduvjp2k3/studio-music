import { Capacitor, registerPlugin } from '@capacitor/core';
import { DEFAULT_COVER_URL, generateWaveformPeaks } from '../data/mockData';
import type { DownloadFormat, MediaKind, StudioTrack, TrackSourceType } from '../types/studio';

export interface NativeEngineStatus {
  ok: boolean;
  ytDlp: boolean;
  ffmpeg: boolean;
  ytDlpVersion?: string | null;
  error?: string;
}

export interface NativeDownloadProgressEvent {
  jobId: string;
  status: 'fetching' | 'converting';
  progress: number;
  stage: string;
}

interface NativeDownloadedTrackRaw {
  id: string;
  title: string;
  artist?: string;
  sourceType?: string;
  sourceUrl?: string;
  duration?: number;
  sizeBytes?: number;
  path?: string;
  coverPath?: string;
  mimeType?: string;
  mediaKind?: MediaKind;
  createdAt?: string;
}

interface NativeDownloaderPluginInterface {
  getEngineStatus(): Promise<NativeEngineStatus>;
  updateExtractor(): Promise<{ status: string; version?: string | null }>;
  downloadAudio(options: {
    url: string;
    jobId: string;
    quality: string;
    format?: DownloadFormat;
  }): Promise<{ track: NativeDownloadedTrackRaw }>;
  deleteDownloadedFile(options: { id: string }): Promise<{ ok: boolean }>;
  readClipboard(): Promise<{ text: string }>;
  consumeSharedText(): Promise<{ text: string }>;
  addListener(
    eventName: 'downloadProgress',
    listenerFunc: (event: NativeDownloadProgressEvent) => void,
  ): Promise<{ remove: () => Promise<void> }>;
  addListener(
    eventName: 'sharedText',
    listenerFunc: (event: { text: string }) => void,
  ): Promise<{ remove: () => Promise<void> }>;
}

const NativeDownloader =
  registerPlugin<NativeDownloaderPluginInterface>('NativeDownloader');

function isNative(): boolean {
  if (typeof window === 'undefined') return false;
  try {
    return Capacitor.isNativePlatform();
  } catch {
    return false;
  }
}

export async function getNativeEngineStatus(): Promise<NativeEngineStatus> {
  if (!isNative()) {
    return { ok: false, ytDlp: false, ffmpeg: false, ytDlpVersion: null };
  }
  try {
    return await NativeDownloader.getEngineStatus();
  } catch (err) {
    return {
      ok: false,
      ytDlp: false,
      ffmpeg: false,
      ytDlpVersion: null,
      error: err instanceof Error ? err.message : 'On-device engine initialization failed',
    };
  }
}

export async function updateNativeYtDlp(): Promise<{
  status: string;
  version?: string | null;
}> {
  if (!isNative()) {
    throw new Error('On-device yt-dlp updates are available in the Android APK');
  }
  return await NativeDownloader.updateExtractor();
}

function parseQualityCode(downloadQuality: string): string {
  if (downloadQuality.includes('192')) return '192';
  if (downloadQuality.includes('256')) return '256';
  return '320';
}

function normalizeSourceType(raw?: string, url?: string): TrackSourceType {
  const probe = `${raw || ''} ${url || ''}`.toLowerCase();
  if (probe.includes('ytsearch') || probe.includes('online')) return 'online';
  if (probe.includes('tiktok')) return 'tiktok';
  if (probe.includes('youtube') || probe.includes('youtu.be')) return 'youtube';
  if (probe.includes('soundcloud')) return 'soundcloud';
  return 'direct';
}

export async function downloadNativeAudio(options: {
  url: string;
  jobId: string;
  downloadQuality: string;
  format?: DownloadFormat;
}): Promise<StudioTrack> {
  const requestedFormat: DownloadFormat = options.format ?? 'audio';
  const { track: raw } = await NativeDownloader.downloadAudio({
    url: options.url,
    jobId: options.jobId,
    quality: parseQualityCode(options.downloadQuality),
    format: requestedFormat,
  });

  const sourceType = normalizeSourceType(raw.sourceType, raw.sourceUrl || options.url);
  const audioUrl = raw.path ? Capacitor.convertFileSrc(raw.path) : undefined;
  const coverUrl =
    raw.coverPath && raw.coverPath.trim().length > 0
      ? Capacitor.convertFileSrc(raw.coverPath)
      : DEFAULT_COVER_URL;

  const isVideo =
    raw.mediaKind === 'video' ||
    requestedFormat === 'video' ||
    Boolean(raw.mimeType?.toLowerCase().startsWith('video/')) ||
    Boolean(raw.path && /\.(mp4|webm|mov|m4v|mkv)$/i.test(raw.path));

  const genreLabel: Record<string, string> = isVideo
    ? {
        youtube: 'YouTube Video',
        tiktok: 'TikTok Edit',
        soundcloud: 'Video Edit',
        direct: 'Direct MP4',
      }
    : {
        youtube: 'YouTube MP3',
        tiktok: 'TikTok MP3',
        soundcloud: 'SoundCloud MP3',
        online: 'Online Music',
        direct: 'Direct MP3',
      };

  return {
    id: raw.id,
    title: raw.title || (isVideo ? 'Downloaded Video Edit' : 'Downloaded Track'),
    artist: raw.artist || (isVideo ? 'On-Device Video' : 'On-Device MP3'),
    genre: genreLabel[sourceType] ?? (isVideo ? 'Video Edit' : 'MP3 Audio'),
    bpm: 112 + ((raw.id.charCodeAt(0) || 0) % 24),
    duration: typeof raw.duration === 'number' && raw.duration > 0 ? raw.duration : 180,
    coverUrl,
    audioUrl,
    downloadUrl: audioUrl,
    sourceType,
    sourceUrl: raw.sourceUrl || options.url,
    sizeBytes: raw.sizeBytes,
    favorite: false,
    createdAt: raw.createdAt || new Date().toISOString(),
    folder: 'YOUR MUSIC',
    mimeType: raw.mimeType || (isVideo ? 'video/mp4' : 'audio/mpeg'),
    mediaKind: isVideo ? 'video' : 'audio',
    peaks: generateWaveformPeaks(raw.id || raw.title, 72),
  };
}

export async function deleteNativeDownloadedFile(id: string): Promise<void> {
  if (!isNative()) return;
  try {
    await NativeDownloader.deleteDownloadedFile({ id });
  } catch {
    // Ignore cleanup errors
  }
}

export async function subscribeNativeDownloadProgress(
  handler: (event: NativeDownloadProgressEvent) => void,
): Promise<() => void> {
  if (!isNative()) return () => {};
  try {
    const handle = await NativeDownloader.addListener('downloadProgress', handler);
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}

export async function readNativeClipboard(): Promise<string> {
  if (!isNative()) return '';
  try {
    const res = await NativeDownloader.readClipboard();
    return typeof res?.text === 'string' ? res.text : '';
  } catch {
    return '';
  }
}

export async function consumeNativeSharedText(): Promise<string> {
  if (!isNative()) return '';
  try {
    const res = await NativeDownloader.consumeSharedText();
    return typeof res?.text === 'string' ? res.text : '';
  } catch {
    return '';
  }
}

export async function addNativeShareListener(
  handler: (text: string) => void,
): Promise<() => void> {
  if (!isNative()) return () => {};
  try {
    const handle = await NativeDownloader.addListener('sharedText', (evt) => {
      if (evt?.text) handler(evt.text);
    });
    return () => {
      void handle.remove();
    };
  } catch {
    return () => {};
  }
}
