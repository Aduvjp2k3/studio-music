import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  DEFAULT_COVER_URL,
  DEFAULT_SETTINGS,
  DSP_PRESETS,
  INITIAL_NOTIFICATIONS,
  generateWaveformPeaks,
} from '../data/mockData';
import type {
  AppLanguage,
  AppUpdateInfo,
  BackendHealth,
  BackendTrackPayload,
  DownloadFormat,
  DownloadJob,
  DspPresetName,
  DspSettings,
  ListeningStats,
  MediaKind,
  NavTab,
  NotificationItem,
  OnlineTrackResult,
  PlaybackContextSource,
  QueueEntry,
  RepeatMode,
  SmartMixId,
  StudioSettings,
  StudioTrack,
  ToastMessage,
  TrackContextMenuState,
  UserPlaylist,
  VaultFilter,
  VaultMode,
  VisualizerMode,
} from '../types/studio';
import {
  EMPTY_LISTENING_STATS,
  addTrackToPlaylistRecord,
  buildUpcomingContextTrackIds,
  createPlaylistRecord,
  deletePlaylistRecord,
  enqueueAddToQueue,
  enqueueBatchToQueue,
  enqueuePlayNext,
  getActiveSourceTrackIds,
  pruneTrackFromLibraryState,
  recordTrackPlay,
  removeQueueEntry,
  removeTrackFromPlaylistRecord,
  renamePlaylistRecord,
  reorderPlaylistTrack,
  reorderQueueEntry,
  resolveNextTrack,
  resolveSmartMixTracks,
  toggleTrackInPlaylistRecord,
} from '../utils/libraryEngine';
import { audioEngine, type StudioDspAudioEngine } from '../utils/audioEngine';
import { shouldSyncNativeMediaState } from '../utils/backgroundPlaybackGuard';
import {
  deleteLocalVaultTrack,
  getAllLocalVaultTracks,
  putLocalVaultTrack,
  updateLocalTrackCover,
  updateLocalVaultTrack,
  type StoredLocalTrack,
} from '../utils/localVaultDb';
import {
  isNativeAndroid,
  resolveDeviceTrackBlobUrl,
  scanBrowserFolderAudio,
  scanNativeDeviceAudio,
} from '../utils/deviceScanner';
import {
  APP_VERSION,
  EVERGREEN_APK_URL,
  RELEASES_LATEST_URL,
  fetchLatestRelease,
} from '../utils/appUpdater';
import {
  setNativeStatusBarTheme,
  stopNativeMediaService,
  subscribeNativeMediaActions,
  updateNativeMediaState,
} from '../utils/nativeMediaSession';
import {
  addNativeShareListener,
  consumeNativeSharedText,
  deleteNativeDownloadedFile,
  downloadNativeAudio,
  getNativeEngineStatus,
  readNativeClipboard,
  subscribeNativeDownloadProgress,
  updateNativeYtDlp,
} from '../utils/nativeDownloader';
import {
  extractEmbeddedAudioCover,
  fetchCoverAsDataUrl,
  generateUniqueTrackCover,
} from '../utils/id3Art';
import {
  DIRECT_AUDIO_URL_RE,
  DIRECT_VIDEO_URL_RE,
  detectMediaKind,
  extractVideoThumbnail,
  isSupportedMediaFile,
  isVideoMimeOrName,
  probeMediaDuration,
} from '../utils/videoArt';
import { translate, type TranslationKey } from '../i18n/translations';
import { PlaybackProgressProvider } from './PlaybackProgressContext';

const SETTINGS_STORAGE_KEY = 'studio.settings.v1';
const DEVICE_TRACKS_STORAGE_KEY = 'studio.deviceTracks.v1';
const NATIVE_DOWNLOADS_STORAGE_KEY = 'studio.nativeDownloads.v1';
const PLAYLISTS_STORAGE_KEY = 'studio.playlists.v1';
const UP_NEXT_QUEUE_STORAGE_KEY = 'studio.upNextQueue.v1';
const LISTENING_STATS_STORAGE_KEY = 'studio.listeningStats.v1';
export const DEFAULT_CLOUD_API_BASE = 'https://mp3-backend-production.up.railway.app';

function loadStoredPlaylists(): UserPlaylist[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(PLAYLISTS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((p): p is UserPlaylist => Boolean(p && typeof p.id === 'string' && typeof p.name === 'string'))
      .map((p) => ({
        ...p,
        trackIds: Array.isArray(p.trackIds) ? p.trackIds.filter((id) => typeof id === 'string') : [],
      }));
  } catch {
    return [];
  }
}

function saveStoredPlaylists(playlists: UserPlaylist[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(PLAYLISTS_STORAGE_KEY, JSON.stringify(playlists));
  } catch {
    // Ignore storage write errors
  }
}

function loadStoredUpNextQueue(): QueueEntry[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(UP_NEXT_QUEUE_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(
      (q): q is QueueEntry => Boolean(q && typeof q.uid === 'string' && typeof q.trackId === 'string'),
    );
  } catch {
    return [];
  }
}

function saveStoredUpNextQueue(queue: QueueEntry[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(UP_NEXT_QUEUE_STORAGE_KEY, JSON.stringify(queue));
  } catch {
    // Ignore storage write errors
  }
}

function loadStoredListeningStats(): ListeningStats {
  if (typeof window === 'undefined') return EMPTY_LISTENING_STATS;
  try {
    const raw = window.localStorage.getItem(LISTENING_STATS_STORAGE_KEY);
    if (!raw) return EMPTY_LISTENING_STATS;
    const parsed = JSON.parse(raw) as Partial<ListeningStats>;
    return {
      playCounts:
        parsed.playCounts && typeof parsed.playCounts === 'object' ? parsed.playCounts : {},
      lastPlayedAt:
        parsed.lastPlayedAt && typeof parsed.lastPlayedAt === 'object' ? parsed.lastPlayedAt : {},
      recentHistory: Array.isArray(parsed.recentHistory)
        ? parsed.recentHistory.filter(
            (e) => Boolean(e && typeof e.trackId === 'string' && typeof e.playedAt === 'string'),
          )
        : [],
    };
  } catch {
    return EMPTY_LISTENING_STATS;
  }
}

function saveStoredListeningStats(stats: ListeningStats): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(LISTENING_STATS_STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage write errors
  }
}

function isLocalWebHost(): boolean {
  if (typeof window === 'undefined') return true;
  const host = window.location.hostname;
  return host === 'localhost' || host === '127.0.0.1' || host === '::1';
}

function normalizeStaticAssetCover(coverUrl?: string | null): string {
  if (!coverUrl || !coverUrl.trim()) return DEFAULT_COVER_URL;
  return coverUrl
    .trim()
    .replace(/^\/assets\//, './assets/')
    .replace(/^(\.\/assets\/[^/?#]+)\.png$/i, '$1.webp');
}

function isGenericPlaceholderCover(coverUrl?: string | null): boolean {
  if (!coverUrl || !coverUrl.trim()) return true;
  const cleaned = coverUrl.trim();
  return cleaned === DEFAULT_COVER_URL || /\/assets\/artwork-cover\.(png|webp)$/i.test(cleaned);
}

function loadStoredNativeDownloads(): StudioTrack[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(NATIVE_DOWNLOADS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is StudioTrack => Boolean(t && typeof t.id === 'string'))
      .map((t) => ({
        ...t,
        coverUrl: normalizeStaticAssetCover(t.coverUrl),
        peaks:
          Array.isArray(t.peaks) && t.peaks.length > 0
            ? t.peaks
            : generateWaveformPeaks(t.id || t.title, 72),
      }));
  } catch {
    return [];
  }
}

function saveStoredNativeDownloads(allTracks: StudioTrack[], ids: Set<string>): void {
  if (typeof window === 'undefined') return;
  try {
    const nativeOnly = allTracks.filter((t) => ids.has(t.id));
    if (nativeOnly.length === 0) {
      window.localStorage.removeItem(NATIVE_DOWNLOADS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(NATIVE_DOWNLOADS_STORAGE_KEY, JSON.stringify(nativeOnly));
    }
  } catch {
    // Ignore storage write errors
  }
}

function loadStoredDeviceTracks(): StudioTrack[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(DEVICE_TRACKS_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((t): t is StudioTrack => Boolean(t && typeof t.id === 'string'))
      .map((t) => ({
        ...t,
        sourceType: 'device' as const,
        coverUrl: normalizeStaticAssetCover(t.coverUrl),
        // Drop any stale blob: URLs from a prior app launch so ContentResolver refreshes cleanly if needed
        audioUrl: t.audioUrl?.startsWith('blob:') ? undefined : t.audioUrl,
        downloadUrl: t.downloadUrl?.startsWith('blob:') ? undefined : t.downloadUrl,
        peaks:
          Array.isArray(t.peaks) && t.peaks.length > 0
            ? t.peaks
            : generateWaveformPeaks(t.id || t.title, 72),
      }));
  } catch {
    return [];
  }
}

function saveStoredDeviceTracks(allTracks: StudioTrack[]): void {
  if (typeof window === 'undefined') return;
  try {
    const deviceOnly = allTracks
      .filter((t) => t.sourceType === 'device')
      .map((t) => ({
        ...t,
        audioUrl: t.audioUrl?.startsWith('blob:') ? undefined : t.audioUrl,
        downloadUrl: t.downloadUrl?.startsWith('blob:') ? undefined : t.downloadUrl,
      }));
    if (deviceOnly.length === 0) {
      window.localStorage.removeItem(DEVICE_TRACKS_STORAGE_KEY);
    } else {
      window.localStorage.setItem(DEVICE_TRACKS_STORAGE_KEY, JSON.stringify(deviceOnly));
    }
  } catch {
    // Ignore storage write errors
  }
}

interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
  prompt: () => Promise<void>;
}

function detectDefaultLanguage(): AppLanguage {
  if (typeof navigator !== 'undefined' && navigator.language?.toLowerCase().startsWith('vi')) {
    return 'vi';
  }
  return 'en';
}

function loadStoredSettings(): StudioSettings {
  const defaultLang = detectDefaultLanguage();
  if (typeof window === 'undefined') {
    return { ...DEFAULT_SETTINGS, language: defaultLang };
  }
  try {
    const raw = window.localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) {
      return { ...DEFAULT_SETTINGS, language: defaultLang };
    }
    const parsed = JSON.parse(raw) as Partial<StudioSettings>;
    return {
      ...DEFAULT_SETTINGS,
      ...parsed,
      userAvatar: DEFAULT_SETTINGS.userAvatar,
      apiBaseUrl: typeof parsed.apiBaseUrl === 'string' ? parsed.apiBaseUrl : '',
      theme: parsed.theme === 'black' ? 'black' : 'light',
      liquidGlass: Boolean(parsed.liquidGlass),
      language:
        parsed.language === 'vi' || parsed.language === 'en' ? parsed.language : defaultLang,
    };
  } catch {
    return { ...DEFAULT_SETTINGS, language: defaultLang };
  }
}

function saveStoredSettings(next: StudioSettings): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // Ignore storage errors
  }
}

function detectStandalonePwa(): boolean {
  if (typeof window === 'undefined') return false;
  const standaloneMedia = window.matchMedia?.('(display-mode: standalone)').matches ?? false;
  const iosStandalone =
    (window.navigator as Navigator & { standalone?: boolean }).standalone === true;
  const capacitorNative = Boolean(
    (window as unknown as { Capacitor?: { isNativePlatform?: () => boolean } }).Capacitor
      ?.isNativePlatform?.(),
  );
  return standaloneMedia || iosStandalone || capacitorNative;
}

export type TrackContextMenuTrigger =
  | React.MouseEvent
  | {
      clientX: number;
      clientY: number;
      preventDefault?: () => void;
      stopPropagation?: () => void;
    };

export interface StudioContextValue {
  // Navigation
  activeTab: NavTab;
  setActiveTab: (tab: NavTab) => void;

  // Track Vault
  tracks: StudioTrack[];
  filteredTracks: StudioTrack[];
  currentTrack: StudioTrack | null;
  currentTrackId: string | null;
  selectTrack: (
    trackId: string,
    autoPlay?: boolean,
    sourceOverride?: PlaybackContextSource,
  ) => void;
  playNext: () => void;
  playPrev: () => void;
  deleteTrack: (trackId: string) => Promise<void>;
  toggleFavorite: (trackId: string) => Promise<void>;
  uploadLocalFiles: (files: FileList | File[]) => Promise<void>;

  // Vault Switcher, Playlists, Up Next Queue & Smart Mixes
  vaultMode: VaultMode;
  setVaultMode: (mode: VaultMode) => void;
  playlists: UserPlaylist[];
  selectedPlaylistId: string | null;
  setSelectedPlaylistId: (id: string | null) => void;
  createPlaylist: (name: string, initialTrackIds?: string[]) => UserPlaylist | null;
  renamePlaylist: (playlistId: string, nextName: string) => void;
  deletePlaylist: (playlistId: string) => void;
  addTrackToPlaylist: (playlistId: string, trackId: string) => void;
  removeTrackFromPlaylist: (playlistId: string, trackId: string) => void;
  toggleTrackInPlaylist: (playlistId: string, trackId: string) => void;
  movePlaylistTrack: (playlistId: string, index: number, direction: 'up' | 'down') => void;
  playPlaylist: (playlistId: string, options?: { startTrackId?: string; shuffle?: boolean }) => void;
  queuePlaylist: (playlistId: string) => void;
  playlistPickerTrackId: string | null;
  openPlaylistPicker: (trackId: string) => void;
  closePlaylistPicker: () => void;

  // Editable Up Next Queue & Active Playback Source
  upNextQueue: QueueEntry[];
  upcomingContextTrackIds: string[];
  activePlaybackSource: PlaybackContextSource;
  queueDrawerOpen: boolean;
  setQueueDrawerOpen: (open: boolean) => void;
  playTrackNext: (trackId: string) => void;
  addTrackToQueue: (trackId: string) => void;
  removeQueueItem: (uid: string) => void;
  moveQueueItem: (index: number, direction: 'up' | 'down') => void;
  clearUpNextQueue: () => void;
  playQueueItemNow: (uid: string) => void;
  saveQueueAsPlaylist: (name?: string) => UserPlaylist | null;

  // Listening History & Smart Mixes
  listeningStats: ListeningStats;
  getSmartMixTracks: (mixId: SmartMixId) => StudioTrack[];
  playSmartMix: (mixId: SmartMixId, options?: { startTrackId?: string; shuffle?: boolean }) => void;
  queueSmartMix: (mixId: SmartMixId) => void;
  clearListeningHistory: () => void;

  // Device MP3 Scanner (Native Android MediaStore / Browser Folder Picker)
  isScanningDevice: boolean;
  scanDeviceMusic: () => Promise<void>;

  // Global Track Right-Click / Touch Context Menu
  trackContextMenu: TrackContextMenuState | null;
  openTrackContextMenu: (trackId: string, e: TrackContextMenuTrigger) => void;
  closeTrackContextMenu: () => void;

  // Clipboard MP3 & Video MP4 Downloader & Backend Status
  downloadFormat: DownloadFormat;
  setDownloadFormat: (format: DownloadFormat) => void;
  downloadJobs: DownloadJob[];
  startClipboardDownload: (url: string, formatOverride?: DownloadFormat) => Promise<void>;
  pasteFromClipboard: () => Promise<void>;
  backendHealth: BackendHealth;
  refreshBackend: (baseOverride?: string) => Promise<BackendHealth>;
  isUpdatingExtractor: boolean;
  updateNativeExtractor: () => Promise<void>;

  // Online Music Search, Live Streaming & Direct-to-App Download
  onlineSearchQuery: string;
  setOnlineSearchQuery: (q: string) => void;
  activeOnlineResult: OnlineTrackResult | null;
  downloadingOnlineIds: Record<string, number>;
  playOnlineTrack: (result: OnlineTrackResult) => void;
  downloadOnlineTrack: (result: OnlineTrackResult) => Promise<StudioTrack | null>;
  isOnlineTrackSaved: (result: OnlineTrackResult) => StudioTrack | undefined;
  openOnlineSearch: (initialQuery?: string) => void;

  // Mobile PWA Install Support
  canInstallPwa: boolean;
  isStandalonePwa: boolean;
  installModalOpen: boolean;
  setInstallModalOpen: (open: boolean) => void;
  triggerInstallPwa: () => Promise<void>;

  // App Version & In-Place Update Checker
  appVersion: string;
  updateInfo: AppUpdateInfo;
  checkForUpdates: (notify?: boolean) => Promise<AppUpdateInfo>;

  // Transport & Looping (high-frequency currentTime/duration live in PlaybackProgressContext)
  isPlaying: boolean;
  volume: number;
  setVolume: (v: number) => void;
  muted: boolean;
  toggleMute: () => void;
  shuffle: boolean;
  toggleShuffle: () => void;
  repeatMode: RepeatMode;
  cycleRepeat: () => void;
  togglePlay: () => void;
  seekTo: (seconds: number) => void;
  nudgeScratch: (deltaSec: number) => void;
  loopA: number | null;
  loopB: number | null;
  setLoopA: (sec?: number | null) => void;
  setLoopB: (sec?: number | null) => void;
  clearLoop: () => void;

  // Visualizers, Video Stage & Cinema Stage Mode
  visualizerMode: VisualizerMode;
  setVisualizerMode: (mode: VisualizerMode) => void;
  deckVideoMode: boolean;
  setDeckVideoMode: (showVideo: boolean) => void;
  stageModeOpen: boolean;
  setStageModeOpen: (open: boolean) => void;

  // Hardware DSP Rack
  dsp: DspSettings;
  updateDsp: (patch: Partial<DspSettings>) => void;
  applyDspPreset: (preset: Exclude<DspPresetName, 'Custom'>) => void;
  audioEngine: StudioDspAudioEngine;

  // Vault Search & Filter
  vaultSearch: string;
  setVaultSearch: (q: string) => void;
  vaultFilter: VaultFilter;
  setVaultFilter: (f: VaultFilter) => void;
  vaultSearchInputRef: React.RefObject<HTMLInputElement | null>;

  // Notifications, Settings & Toasts
  notifications: NotificationItem[];
  unreadNotificationsCount: number;
  markAllNotificationsRead: () => void;
  markNotificationRead: (id: string) => void;
  settings: StudioSettings;
  updateSettings: (patch: Partial<StudioSettings>) => void;
  toggleTheme: () => void;
  toggleLiquidGlass: () => void;
  language: AppLanguage;
  setLanguage: (lang: AppLanguage) => void;
  toggleLanguage: () => void;
  t: (key: TranslationKey) => string;
  toasts: ToastMessage[];
  pushToast: (text: string, type?: ToastMessage['type']) => void;
  dismissToast: (id: string) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

function extractUrlFromText(raw: string): string | null {
  const match = raw.match(/https?:\/\/[^\s<>"{}|\\^`[\]]+/i);
  if (!match) return null;
  return match[0].replace(/[.,)!?;:'"]+$/, '');
}

const extractHttpUrl = extractUrlFromText;

function normalizeApiBase(rawBase: string): string {
  return rawBase.trim().replace(/\/+$/, '');
}

function resolveApiUrl(path: string, apiBase: string): string {
  const base = normalizeApiBase(apiBase);
  if (!base) return path;
  if (/^https?:\/\//i.test(path)) return path;
  return `${base}${path.startsWith('/') ? path : `/${path}`}`;
}

function resolveApiAssetUrl(url: string | undefined | null, apiBase: string): string | undefined {
  if (!url || !url.trim()) return undefined;
  const trimmed = url.trim();
  if (/^(https?:|blob:|data:)/i.test(trimmed)) return trimmed;
  if (trimmed.startsWith('/api/')) {
    return resolveApiUrl(trimmed, apiBase);
  }
  return trimmed;
}

function resolveEffectiveApi(baseOverride?: string, settingsBase = ''): {
  apiBase: string;
  isCloudDefault: boolean;
} {
  const override = normalizeApiBase(baseOverride || '');
  if (override) {
    return { apiBase: override, isCloudDefault: false };
  }
  const configured = normalizeApiBase(settingsBase || '');
  if (configured) {
    return { apiBase: configured, isCloudDefault: false };
  }
  if (isNativeAndroid()) {
    return { apiBase: '', isCloudDefault: false };
  }
  if (isLocalWebHost()) {
    return { apiBase: '', isCloudDefault: false };
  }
  return { apiBase: DEFAULT_CLOUD_API_BASE, isCloudDefault: true };
}

function titleFromDirectUrl(url: string): string {
  try {
    const parsed = new URL(url);
    const lastSeg = parsed.pathname.split('/').filter(Boolean).pop() || 'Direct Audio';
    const decoded = decodeURIComponent(lastSeg);
    const cleaned = decoded.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
    return cleaned || 'Direct Audio';
  } catch {
    return 'Direct Audio';
  }
}

function mapBackendTrack(raw: BackendTrackPayload, apiBase: string): StudioTrack {
  const sourceType = raw.sourceType ?? 'direct';
  const title = raw.title || 'Untitled Track';
  const artist = raw.artist || 'Imported Audio';
  const resolvedCover = resolveApiAssetUrl(raw.coverUrl, apiBase);
  const coverUrl = resolvedCover || generateUniqueTrackCover(title, artist);

  const mediaKind: MediaKind = detectMediaKind(raw.mediaKind, raw.mimeType, raw.filename || raw.sourceUrl);
  const genreMap: Record<string, string> = {
    youtube: mediaKind === 'video' ? 'YouTube Video' : 'YouTube MP3',
    tiktok: mediaKind === 'video' ? 'TikTok Edit' : 'TikTok MP3',
    soundcloud: 'SoundCloud',
    direct: mediaKind === 'video' ? 'Direct Video' : 'Direct Audio',
    upload: mediaKind === 'video' ? 'Video Edit' : 'Local Master',
  };

  return {
    id: raw.id,
    title,
    artist,
    genre: genreMap[sourceType] ?? (mediaKind === 'video' ? 'Video Edit' : 'Imported'),
    bpm: typeof raw.bpm === 'number' && raw.bpm > 0 ? raw.bpm : null,
    duration: typeof raw.duration === 'number' && raw.duration > 0 ? raw.duration : 185,
    coverUrl,
    audioUrl: resolveApiAssetUrl(raw.audioUrl, apiBase),
    downloadUrl: resolveApiAssetUrl(raw.downloadUrl, apiBase),
    sourceType,
    sourceUrl: raw.sourceUrl,
    sizeBytes: raw.sizeBytes,
    favorite: Boolean(raw.favorite),
    createdAt: raw.createdAt || new Date().toISOString(),
    mimeType: raw.mimeType,
    mediaKind,
    peaks: generateWaveformPeaks(raw.id || title, 72),
  };
}

function hydrateStoredLocalTrack(rec: StoredLocalTrack): StudioTrack {
  let audioUrl = rec.sourceUrl;
  let downloadUrl = rec.sourceUrl;
  if (rec.fileBlob) {
    const blobUrl = URL.createObjectURL(rec.fileBlob);
    audioUrl = blobUrl;
    downloadUrl = blobUrl;
  }

  const mediaKind = detectMediaKind(rec.mediaKind, rec.mimeType || rec.fileBlob?.type, rec.fileName || rec.sourceUrl);

  return {
    id: rec.id,
    title: rec.title,
    artist: rec.artist,
    genre: rec.genre,
    bpm: typeof rec.bpm === 'number' && rec.bpm > 0 ? rec.bpm : null,
    duration: rec.duration,
    coverUrl: rec.coverUrl
      ? normalizeStaticAssetCover(rec.coverUrl)
      : generateUniqueTrackCover(rec.title, rec.artist),
    audioUrl,
    downloadUrl,
    sourceType: rec.sourceType,
    sourceUrl: rec.sourceUrl,
    sizeBytes: rec.sizeBytes,
    favorite: rec.favorite,
    createdAt: rec.createdAt,
    mimeType: rec.mimeType,
    mediaKind,
    peaks: rec.peaks?.length ? rec.peaks : generateWaveformPeaks(rec.id, 72),
  };
}

export const StudioProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  // IndexedDB track IDs, native on-device download IDs & Scoped Storage fallback tracking
  const localVaultIdsRef = useRef<Set<string>>(new Set());
  const nativeDownloadIdsRef = useRef<Set<string>>(
    new Set(loadStoredNativeDownloads().map((t) => t.id)),
  );
  const resolvedDeviceBlobsRef = useRef<Set<string>>(new Set());

  // Navigation
  const [activeTab, setActiveTab] = useState<NavTab>('deck');

  // Vault tracks — starts 100% clean (plus any persisted on-device downloads / scanned device tracks)
  const [tracks, setTracks] = useState<StudioTrack[]>(() => {
    const nativeDls = loadStoredNativeDownloads();
    const deviceTracks = loadStoredDeviceTracks();
    const seen = new Set<string>();
    const combined: StudioTrack[] = [];
    for (const t of [...nativeDls, ...deviceTracks]) {
      if (!seen.has(t.id)) {
        seen.add(t.id);
        combined.push(t);
      }
    }
    return combined;
  });
  const [currentTrackId, setCurrentTrackId] = useState<string | null>(() => {
    const first = loadStoredNativeDownloads()[0] ?? loadStoredDeviceTracks()[0];
    return first?.id ?? null;
  });
  const [vaultSearch, setVaultSearch] = useState('');
  const [vaultFilter, setVaultFilter] = useState<VaultFilter>('All');
  const [vaultMode, setVaultMode] = useState<VaultMode>('tracks');
  const [playlists, setPlaylists] = useState<UserPlaylist[]>(() => loadStoredPlaylists());
  const [selectedPlaylistId, setSelectedPlaylistId] = useState<string | null>(null);
  const [playlistPickerTrackId, setPlaylistPickerTrackId] = useState<string | null>(null);
  const [upNextQueue, setUpNextQueue] = useState<QueueEntry[]>(() => loadStoredUpNextQueue());
  const [queueDrawerOpen, setQueueDrawerOpen] = useState(false);
  const [listeningStats, setListeningStats] = useState<ListeningStats>(() =>
    loadStoredListeningStats(),
  );
  const [activePlaybackSource, setActivePlaybackSource] = useState<PlaybackContextSource>({
    type: 'vault',
    label: 'Vault',
  });
  const backHistoryRef = useRef<string[]>([]);
  const lastRecordedTrackSessionRef = useRef<string | null>(null);
  const vaultSearchInputRef = useRef<HTMLInputElement | null>(null);
  const [isScanningDevice, setIsScanningDevice] = useState(false);
  const [isUpdatingExtractor, setIsUpdatingExtractor] = useState(false);

  // Online Music Search & Live Stream Preview state
  const [onlineSearchQuery, setOnlineSearchQuery] = useState('');
  const [onlinePreviewTrack, setOnlinePreviewTrack] = useState<StudioTrack | null>(null);
  const [activeOnlineResult, setActiveOnlineResult] = useState<OnlineTrackResult | null>(null);
  const [downloadingOnlineIds, setDownloadingOnlineIds] = useState<Record<string, number>>({});
  const onlinePreviewTrackRef = useRef<StudioTrack | null>(null);
  onlinePreviewTrackRef.current = onlinePreviewTrack;

  // Global Track Right-Click / Touch Context Menu
  const [trackContextMenu, setTrackContextMenu] = useState<TrackContextMenuState | null>(null);

  // Downloader & Backend status
  const [downloadFormat, setDownloadFormat] = useState<DownloadFormat>('audio');
  const downloadFormatRef = useRef<DownloadFormat>(downloadFormat);
  downloadFormatRef.current = downloadFormat;
  const [downloadJobs, setDownloadJobs] = useState<DownloadJob[]>([]);
  const [backendHealth, setBackendHealth] = useState<BackendHealth>({
    ok: false,
    checking: true,
    capabilities: { ytDlp: false, ffmpeg: false, directAudio: true },
    ytDlpVersion: null,
    trackCount: 0,
  });

  // Mobile PWA install state
  const deferredInstallPromptRef = useRef<BeforeInstallPromptEvent | null>(null);
  const [canInstallPwa, setCanInstallPwa] = useState(false);
  const [isStandalonePwa, setIsStandalonePwa] = useState<boolean>(() => detectStandalonePwa());
  const [installModalOpen, setInstallModalOpen] = useState(false);

  // App Version & Update Checker state
  const [updateInfo, setUpdateInfo] = useState<AppUpdateInfo>({
    checking: false,
    hasUpdate: false,
    currentVersion: APP_VERSION,
    latestVersion: APP_VERSION,
    apkUrl: EVERGREEN_APK_URL,
    releaseUrl: RELEASES_LATEST_URL,
    releaseNotes: '',
    checkedAt: null,
  });

  // Transport & Looping (currentTime & duration isolated in PlaybackProgressContext)
  const [isPlaying, setIsPlaying] = useState(false);
  const [volume, setVolumeState] = useState(0.85);
  const [muted, setMuted] = useState(false);
  const [shuffle, setShuffle] = useState(false);
  const [repeatMode, setRepeatMode] = useState<RepeatMode>('all');
  const [loopA, setLoopAState] = useState<number | null>(null);
  const [loopB, setLoopBState] = useState<number | null>(null);

  // Visualizers, Video Stage & Stage Mode
  const [visualizerMode, setVisualizerMode] = useState<VisualizerMode>('vinyl');
  const [deckVideoMode, setDeckVideoMode] = useState<boolean>(true);
  const [stageModeOpen, setStageModeOpen] = useState(false);

  // Hardware DSP Rack
  const [dsp, setDsp] = useState<DspSettings>(DSP_PRESETS.Original);

  // Notifications, Settings & Toasts
  const [notifications, setNotifications] = useState<NotificationItem[]>(INITIAL_NOTIFICATIONS);
  const [settings, setSettings] = useState<StudioSettings>(() => loadStoredSettings());
  const [toasts, setToasts] = useState<ToastMessage[]>([]);

  // Refs for clean async callbacks / polling cleanup
  const pollTimersRef = useRef<Map<string, number>>(new Map());
  const lastMediaPosSyncRef = useRef<number>(0);
  const lastNativeMediaSyncRef = useRef<number>(0);
  const lastNativePlayingRef = useRef<boolean | null>(null);
  const lastNativeTrackIdRef = useRef<string | null>(null);
  const lastNativeSpeedRef = useRef<number | null>(null);
  const tracksRef = useRef<StudioTrack[]>(tracks);
  const currentTrackIdRef = useRef<string | null>(currentTrackId);
  const currentTrackRef = useRef<StudioTrack | null>(null);
  const repeatModeRef = useRef<RepeatMode>(repeatMode);
  const shuffleRef = useRef<boolean>(shuffle);
  const settingsRef = useRef<StudioSettings>(settings);
  const backendHealthRef = useRef<BackendHealth>(backendHealth);
  const dspSpeedRef = useRef<number>(dsp.speed);
  const playlistsRef = useRef<UserPlaylist[]>(playlists);
  const upNextQueueRef = useRef<QueueEntry[]>(upNextQueue);
  const listeningStatsRef = useRef<ListeningStats>(listeningStats);
  const activePlaybackSourceRef = useRef<PlaybackContextSource>(activePlaybackSource);

  tracksRef.current = tracks;
  currentTrackIdRef.current = currentTrackId;
  repeatModeRef.current = repeatMode;
  shuffleRef.current = shuffle;
  settingsRef.current = settings;
  backendHealthRef.current = backendHealth;
  dspSpeedRef.current = dsp.speed;
  playlistsRef.current = playlists;
  upNextQueueRef.current = upNextQueue;
  listeningStatsRef.current = listeningStats;
  activePlaybackSourceRef.current = activePlaybackSource;

  const currentTrack = useMemo<StudioTrack | null>(() => {
    if (onlinePreviewTrack && currentTrackId === onlinePreviewTrack.id) {
      return onlinePreviewTrack;
    }
    if (tracks.length === 0) return onlinePreviewTrack;
    if (!currentTrackId) return tracks[0];
    return tracks.find((t) => t.id === currentTrackId) ?? tracks[0];
  }, [tracks, currentTrackId, onlinePreviewTrack]);
  currentTrackRef.current = currentTrack;

  const pushToast = useCallback((text: string, type: ToastMessage['type'] = 'info') => {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    setToasts((prev) => [...prev.slice(-2), { id, text, type }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3400);
  }, []);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const addNotification = useCallback(
    (item: Omit<NotificationItem, 'id' | 'time' | 'unread'>) => {
      setNotifications((prev) => [
        {
          ...item,
          id: `notif-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
          time: 'Just now',
          unread: true,
        },
        ...prev.slice(0, 14),
      ]);
    },
    [],
  );

  // PWA beforeinstallprompt & appinstalled listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const handleBeforeInstall = (e: Event) => {
      e.preventDefault();
      deferredInstallPromptRef.current = e as BeforeInstallPromptEvent;
      setCanInstallPwa(true);
    };

    const handleInstalled = () => {
      deferredInstallPromptRef.current = null;
      setCanInstallPwa(false);
      setIsStandalonePwa(true);
      setInstallModalOpen(false);
      pushToast('YOUR MUSIC installed on your device!', 'success');
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleInstalled);
    };
  }, [pushToast]);

  const triggerInstallPwa = useCallback(async () => {
    const promptEvt = deferredInstallPromptRef.current;
    if (promptEvt) {
      try {
        await promptEvt.prompt();
        const choice = await promptEvt.userChoice;
        if (choice.outcome === 'accepted') {
          deferredInstallPromptRef.current = null;
          setCanInstallPwa(false);
        } else {
          setInstallModalOpen(true);
        }
        return;
      } catch {
        // Fall through to clean mobile install guide modal
      }
    }
    setInstallModalOpen(true);
  }, []);

  const didAutoCheckUpdateRef = useRef(false);

  // Check GitHub Releases (with zero-rate-limit CDN fallback) for a newer YOUR MUSIC version
  const checkForUpdates = useCallback(
    async (notify = false): Promise<AppUpdateInfo> => {
      setUpdateInfo((prev) => ({ ...prev, checking: true, error: undefined }));
      const latest = await fetchLatestRelease({ force: notify });
      setUpdateInfo(latest);
      const lang = settingsRef.current.language;

      if (latest.hasUpdate) {
        addNotification({
          title: `YOUR MUSIC v${latest.latestVersion} Available`,
          description: 'Download the new Android .APK in Settings to update in place without losing your music.',
          type: 'system',
        });
        if (notify) {
          pushToast(
            `v${latest.latestVersion} ${translate(lang, 'settings.updateAvailableToast')}`,
            'success',
          );
        }
      } else if (notify) {
        if (latest.error) {
          pushToast(translate(lang, 'settings.updateFailedToast'), 'warning');
        } else {
          pushToast(
            `${translate(lang, 'settings.upToDateToast')} (v${APP_VERSION})!`,
            'success',
          );
        }
      }

      return latest;
    },
    [addNotification, pushToast],
  );

  // Quiet single update check on launch (deduplicated across React StrictMode)
  useEffect(() => {
    if (didAutoCheckUpdateRef.current) return;
    didAutoCheckUpdateRef.current = true;
    void checkForUpdates(false);
  }, [checkForUpdates]);

  // Hydrate persistent browser IndexedDB vault on mount + auto-upgrade generic covers per song
  useEffect(() => {
    let active = true;
    void getAllLocalVaultTracks().then((stored) => {
      if (!active || stored.length === 0) return;
      const hydrated = stored.map((rec) => {
        localVaultIdsRef.current.add(rec.id);
        return hydrateStoredLocalTrack(rec);
      });

      let autoLoadTrack: StudioTrack | null = null;
      setTracks((prev) => {
        const seen = new Set<string>();
        const merged: StudioTrack[] = [];
        for (const t of [...hydrated, ...prev]) {
          if (!seen.has(t.id)) {
            seen.add(t.id);
            merged.push(t);
          }
        }
        if (!currentTrackIdRef.current && merged.length > 0) {
          autoLoadTrack = merged[0];
        }
        return merged;
      });
      if (!currentTrackIdRef.current && hydrated.length > 0) {
        const target = autoLoadTrack ?? hydrated[0];
        setCurrentTrackId(target.id);
        audioEngine.loadTrack(target, false);
      }

      // Automatically extract real embedded art (or unique vinyl sleeve) for older tracks with generic cover
      void (async () => {
        for (const rec of stored) {
          if (!active) break;
          if (!isGenericPlaceholderCover(rec.coverUrl)) continue;
          let upgradedCover: string | null = null;
          if (rec.fileBlob) {
            upgradedCover = await extractEmbeddedAudioCover(rec.fileBlob, rec.fileName);
          }
          const finalCover = upgradedCover || generateUniqueTrackCover(rec.title, rec.artist);
          if (!active) break;
          await updateLocalTrackCover(rec.id, finalCover);
          setTracks((prev) =>
            prev.map((t) => (t.id === rec.id ? { ...t, coverUrl: finalCover } : t)),
          );
        }
      })();
    });

    return () => {
      active = false;
    };
  }, []);

  // Track right-click / touch context menu controls
  const openTrackContextMenu = useCallback(
    (trackId: string, e: TrackContextMenuTrigger) => {
      e.preventDefault?.();
      e.stopPropagation?.();
      setTrackContextMenu({
        trackId,
        x: e.clientX,
        y: e.clientY,
      });
    },
    [],
  );

  const closeTrackContextMenu = useCallback(() => {
    setTrackContextMenu(null);
  }, []);

  // Auto-close context menu on window resize or blur
  useEffect(() => {
    if (!trackContextMenu) return;
    const handleClose = () => setTrackContextMenu(null);
    window.addEventListener('resize', handleClose);
    window.addEventListener('blur', handleClose);
    return () => {
      window.removeEventListener('resize', handleClose);
      window.removeEventListener('blur', handleClose);
    };
  }, [trackContextMenu]);

  // Subscribe to audioEngine playback state (only flips isPlaying state; throttled position sync via refs)
  useEffect(() => {
    const initialTrack = tracksRef.current[0];
    if (initialTrack) {
      audioEngine.loadTrack(initialTrack, false);
    }
    const unsubState = audioEngine.subscribe((snap) => {
      setIsPlaying((prev) => (prev === snap.isPlaying ? prev : snap.isPlaying));

      const activeTrack = currentTrackRef.current;
      if (!activeTrack) return;

      const now = performance.now();
      const playbackRate = Math.max(0.55, Math.min(1.45, dspSpeedRef.current));

      if (
        typeof navigator !== 'undefined' &&
        'mediaSession' in navigator &&
        typeof navigator.mediaSession.setPositionState === 'function' &&
        Number.isFinite(snap.duration) &&
        snap.duration > 0 &&
        (!snap.isPlaying || now - lastMediaPosSyncRef.current >= 950)
      ) {
        lastMediaPosSyncRef.current = now;
        try {
          navigator.mediaSession.setPositionState({
            duration: snap.duration,
            playbackRate,
            position: Math.max(0, Math.min(snap.duration, snap.currentTime)),
          });
        } catch {
          // Ignore transient position state errors
        }
      }

      if (
        shouldSyncNativeMediaState({
          trackId: activeTrack.id,
          lastTrackId: lastNativeTrackIdRef.current,
          isPlaying: snap.isPlaying,
          lastIsPlaying: lastNativePlayingRef.current,
          playbackRate,
          lastPlaybackRate: lastNativeSpeedRef.current,
          nowMs: now,
          lastSyncMs: lastNativeMediaSyncRef.current,
        })
      ) {
        lastNativeTrackIdRef.current = activeTrack.id;
        lastNativePlayingRef.current = snap.isPlaying;
        lastNativeSpeedRef.current = playbackRate;
        lastNativeMediaSyncRef.current = now;
        void updateNativeMediaState({
          title: activeTrack.title,
          artist: activeTrack.artist,
          album: activeTrack.album || 'YOUR MUSIC',
          coverUrl: activeTrack.coverUrl,
          durationSec: Math.max(
            1,
            Number.isFinite(snap.duration) && snap.duration > 0
              ? snap.duration
              : activeTrack.duration || 180,
          ),
          positionSec: Math.max(0, Number.isFinite(snap.currentTime) ? snap.currentTime : 0),
          isPlaying: snap.isPlaying,
          playbackRate,
        });
      }
    });
    return () => {
      unsubState();
      audioEngine.stop();
      pollTimersRef.current.forEach((timerId) => window.clearInterval(timerId));
      pollTimersRef.current.clear();
    };
  }, []);

  // Scoped-Storage Android playback resilience: fallback to ContentResolver Blob URL if file path fails
  const hydrateAndPlayDeviceTrack = useCallback(async (track: StudioTrack, autoPlay: boolean) => {
    if (
      track.sourceType !== 'device' ||
      !track.deviceContentUri ||
      resolvedDeviceBlobsRef.current.has(track.id)
    ) {
      return false;
    }
    resolvedDeviceBlobsRef.current.add(track.id);
    const blobUrl = await resolveDeviceTrackBlobUrl(track.deviceContentUri, track.mimeType);
    if (!blobUrl) return false;

    const updated: StudioTrack = {
      ...track,
      audioUrl: blobUrl,
      downloadUrl: blobUrl,
    };
    setTracks((prev) => prev.map((t) => (t.id === track.id ? updated : t)));
    if (currentTrackIdRef.current === track.id) {
      audioEngine.loadTrack(updated, autoPlay);
    }
    return true;
  }, []);

  useEffect(() => {
    return audioEngine.onMediaError((failedTrackId) => {
      const target = tracksRef.current.find((t) => t.id === failedTrackId);
      if (target && target.sourceType === 'device' && target.deviceContentUri) {
        void hydrateAndPlayDeviceTrack(target, true);
      }
    });
  }, [hydrateAndPlayDeviceTrack]);

  // Sync DSP, volume, mute, loop pins to audioEngine
  useEffect(() => {
    audioEngine.setDsp(dsp);
  }, [dsp]);

  useEffect(() => {
    audioEngine.setVolume(volume);
  }, [volume]);

  useEffect(() => {
    audioEngine.setMuted(muted);
  }, [muted]);

  useEffect(() => {
    audioEngine.setLoop(loopA, loopB);
  }, [loopA, loopB]);

  const commitListeningPlay = useCallback((trackId: string) => {
    setListeningStats((prev) => {
      const next = recordTrackPlay(prev, trackId);
      saveStoredListeningStats(next);
      return next;
    });
  }, []);

  // Record a play once per track playback start (handles clicking Play on a loaded track too)
  useEffect(() => {
    if (isPlaying && currentTrackId) {
      if (lastRecordedTrackSessionRef.current !== currentTrackId) {
        lastRecordedTrackSessionRef.current = currentTrackId;
        commitListeningPlay(currentTrackId);
      }
    }
  }, [isPlaying, currentTrackId, commitListeningPlay]);

  const selectTrack = useCallback(
    (trackId: string, autoPlay = true, sourceOverride?: PlaybackContextSource) => {
      const found = tracksRef.current.find((t) => t.id === trackId);
      if (!found) return;

      const prevId = currentTrackIdRef.current;
      if (prevId && prevId !== found.id) {
        backHistoryRef.current = [...backHistoryRef.current.slice(-29), prevId];
      }

      if (sourceOverride) {
        setActivePlaybackSource(sourceOverride);
      }

      setOnlinePreviewTrack(null);
      setActiveOnlineResult(null);
      setCurrentTrackId(found.id);
      if (found.mediaKind === 'video') {
        setDeckVideoMode(true);
      }
      setLoopAState(null);
      setLoopBState(null);

      // Reset session marker so selecting a track (even re-selecting the same track) records cleanly when playing
      lastRecordedTrackSessionRef.current = null;
      if (autoPlay) {
        lastRecordedTrackSessionRef.current = found.id;
        commitListeningPlay(found.id);
      }

      if (found.sourceType === 'device' && !found.audioUrl && found.deviceContentUri) {
        void hydrateAndPlayDeviceTrack(found, autoPlay);
        return;
      }

      audioEngine.loadTrack(found, autoPlay);
    },
    [commitListeningPlay, hydrateAndPlayDeviceTrack],
  );

  const advanceTrack = useCallback(
    (isAutoAdvance: boolean) => {
      const list = tracksRef.current;
      if (list.length === 0) return;

      const validIds = new Set(list.map((t) => t.id));
      const cleanQueue = upNextQueueRef.current.filter((entry) => validIds.has(entry.trackId));
      const contextTrackIds = getActiveSourceTrackIds(
        list,
        playlistsRef.current,
        listeningStatsRef.current,
        activePlaybackSourceRef.current,
      );

      const resolution = resolveNextTrack({
        queue: cleanQueue,
        contextTrackIds,
        currentTrackId: currentTrackIdRef.current,
        shuffle: shuffleRef.current,
        repeatMode: repeatModeRef.current,
        isAutoAdvance,
      });

      if (resolution.consumedFromQueue) {
        setUpNextQueue(resolution.nextQueue);
        saveStoredUpNextQueue(resolution.nextQueue);
      }

      if (resolution.nextTrackId) {
        selectTrack(resolution.nextTrackId, true);
      }
    },
    [selectTrack],
  );

  const playNext = useCallback(() => {
    advanceTrack(false);
  }, [advanceTrack]);

  const playPrev = useCallback(() => {
    const list = tracksRef.current;
    if (list.length === 0) return;
    if (audioEngine.getSnapshot().currentTime > 3.2) {
      audioEngine.seek(0);
      return;
    }

    // Walk back-history stack first so Previous returns to what actually played before
    const validIds = new Set(list.map((t) => t.id));
    while (backHistoryRef.current.length > 0) {
      const prevId = backHistoryRef.current.pop();
      if (prevId && prevId !== currentTrackIdRef.current && validIds.has(prevId)) {
        // Navigate without re-pushing current track to backHistory twice
        const found = list.find((t) => t.id === prevId);
        if (found) {
          setCurrentTrackId(found.id);
          setLoopAState(null);
          setLoopBState(null);
          lastRecordedTrackSessionRef.current = found.id;
          commitListeningPlay(found.id);
          if (found.sourceType === 'device' && !found.audioUrl && found.deviceContentUri) {
            void hydrateAndPlayDeviceTrack(found, true);
          } else {
            audioEngine.loadTrack(found, true);
          }
          return;
        }
      }
    }

    const contextTrackIds = getActiveSourceTrackIds(
      list,
      playlistsRef.current,
      listeningStatsRef.current,
      activePlaybackSourceRef.current,
    );
    if (contextTrackIds.length === 0) return;
    const idx = currentTrackIdRef.current
      ? contextTrackIds.indexOf(currentTrackIdRef.current)
      : -1;
    const safeIdx = idx < 0 ? 0 : idx;
    const prevIdx = (safeIdx - 1 + contextTrackIds.length) % contextTrackIds.length;
    selectTrack(contextTrackIds[prevIdx], true);
  }, [commitListeningPlay, hydrateAndPlayDeviceTrack, selectTrack]);

  // Handle track completion according to Up Next queue, repeatMode, and shuffle
  useEffect(() => {
    const unsubEnded = audioEngine.onEnded(() => {
      if (tracksRef.current.length === 0) return;
      const mode = repeatModeRef.current;
      if (mode === 'one') {
        if (currentTrackIdRef.current) {
          commitListeningPlay(currentTrackIdRef.current);
        }
        audioEngine.seek(0);
        audioEngine.play();
        return;
      }
      advanceTrack(true);
    });
    return unsubEnded;
  }, [advanceTrack, commitListeningPlay]);

  // Native Hardware Dynamic Island & Lock-Screen Media Session API integration
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    if (!currentTrack) {
      ms.metadata = null;
      ms.playbackState = 'none';
      return;
    }

    if (typeof MediaMetadata !== 'undefined') {
      let artworkSrc = currentTrack.coverUrl;
      try {
        artworkSrc = new URL(currentTrack.coverUrl, window.location.href).href;
      } catch {
        // Keep raw URL if relative resolution fails
      }

      const artType = artworkSrc.toLowerCase().endsWith('.webp') ? 'image/webp' : 'image/png';
      ms.metadata = new MediaMetadata({
        title: currentTrack.title,
        artist: currentTrack.artist,
        album: currentTrack.album || 'YOUR MUSIC',
        artwork: [
          { src: artworkSrc, sizes: '512x512', type: artType },
          { src: artworkSrc, sizes: '192x192', type: artType },
        ],
      });
    }

    ms.playbackState = isPlaying ? 'playing' : 'paused';
  }, [currentTrack, isPlaying]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;

    const safeSetHandler = (
      action: MediaSessionAction,
      handler: MediaSessionActionHandler | null,
    ) => {
      try {
        ms.setActionHandler(action, handler);
      } catch {
        // Ignore unsupported media session actions
      }
    };

    safeSetHandler('play', () => {
      if (currentTrackRef.current || tracksRef.current.length > 0) audioEngine.play();
    });
    safeSetHandler('pause', () => {
      audioEngine.pause();
    });
    safeSetHandler('stop', () => {
      audioEngine.stop();
    });
    safeSetHandler('previoustrack', () => {
      playPrev();
    });
    safeSetHandler('nexttrack', () => {
      playNext();
    });
    safeSetHandler('seekto', (details) => {
      if (typeof details.seekTime === 'number' && Number.isFinite(details.seekTime)) {
        audioEngine.seek(details.seekTime);
      }
    });

    return () => {
      safeSetHandler('play', null);
      safeSetHandler('pause', null);
      safeSetHandler('stop', null);
      safeSetHandler('previoustrack', null);
      safeSetHandler('nexttrack', null);
      safeSetHandler('seekto', null);
    };
  }, [playNext, playPrev]);

  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const ms = navigator.mediaSession;
    if (typeof ms.setPositionState !== 'function') return;

    const snap = audioEngine.getSnapshot();
    const effectiveDuration = snap.duration > 0 ? snap.duration : currentTrack?.duration ?? 0;

    if (!currentTrack || !Number.isFinite(effectiveDuration) || effectiveDuration <= 0) {
      try {
        ms.setPositionState();
      } catch {
        // Ignore unsupported clear
      }
      return;
    }

    lastMediaPosSyncRef.current = performance.now();
    try {
      ms.setPositionState({
        duration: effectiveDuration,
        playbackRate: Math.max(0.55, Math.min(1.45, dsp.speed)),
        position: Math.max(0, Math.min(effectiveDuration, snap.currentTime)),
      });
    } catch {
      // Ignore transient position state errors
    }
  }, [currentTrack, isPlaying, dsp.speed]);

  // Sync UI language to <html lang="...">
  useEffect(() => {
    if (typeof document === 'undefined') return;
    document.documentElement.lang = settings.language;
  }, [settings.language]);

  // Sync Obsidian Black / Light Studio theme & Liquid Glass button mode to document root
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const isBlack = settings.theme === 'black';
    document.documentElement.classList.toggle('theme-black', isBlack);
    document.body.classList.toggle('theme-black', isBlack);
    document.documentElement.classList.toggle('theme-liquid-glass', Boolean(settings.liquidGlass));
    document.body.classList.toggle('theme-liquid-glass', Boolean(settings.liquidGlass));
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', isBlack ? '#060608' : '#F7F7F8');
    }
    void setNativeStatusBarTheme(settings.theme);
  }, [settings.theme, settings.liquidGlass]);

  // Native Android ForegroundService + System Dynamic Island / Lock Screen MediaSession sync
  useEffect(() => {
    if (!currentTrack) {
      lastNativeTrackIdRef.current = null;
      lastNativePlayingRef.current = null;
      lastNativeSpeedRef.current = null;
      void stopNativeMediaService();
      return;
    }

    const snap = audioEngine.getSnapshot();
    const playbackRate = Math.max(0.55, Math.min(1.45, dsp.speed));
    lastNativeTrackIdRef.current = currentTrack.id;
    lastNativePlayingRef.current = isPlaying;
    lastNativeSpeedRef.current = playbackRate;
    lastNativeMediaSyncRef.current = performance.now();

    void updateNativeMediaState({
      title: currentTrack.title,
      artist: currentTrack.artist,
      album: currentTrack.album || 'YOUR MUSIC',
      coverUrl: currentTrack.coverUrl,
      durationSec: Math.max(
        1,
        Number.isFinite(snap.duration) && snap.duration > 0
          ? snap.duration
          : currentTrack.duration || 180,
      ),
      positionSec: Math.max(0, Number.isFinite(snap.currentTime) ? snap.currentTime : 0),
      isPlaying,
      playbackRate,
    });
  }, [currentTrack, isPlaying, dsp.speed]);

  // Two-way Native Android notification / System Dynamic Island button actions -> JS audioEngine
  useEffect(() => {
    let cleanup = () => {};
    void subscribeNativeMediaActions((evt) => {
      switch (evt.action) {
        case 'play':
          if (currentTrackRef.current || tracksRef.current.length > 0) audioEngine.play();
          break;
        case 'pause':
          audioEngine.pause();
          break;
        case 'toggle':
          if (currentTrackRef.current || tracksRef.current.length > 0) audioEngine.togglePlay();
          break;
        case 'next':
          playNext();
          break;
        case 'prev':
          playPrev();
          break;
        case 'seek':
          if (typeof evt.positionSec === 'number' && Number.isFinite(evt.positionSec)) {
            audioEngine.seek(evt.positionSec);
          }
          break;
        case 'stop':
          audioEngine.stop();
          break;
      }
    }).then((unsub) => {
      cleanup = unsub;
    });
    return () => cleanup();
  }, [playNext, playPrev]);

  // Subscribe to live on-device Android yt-dlp download progress events
  useEffect(() => {
    let unsub = () => {};
    void subscribeNativeDownloadProgress((evt) => {
      setDownloadJobs((prev) =>
        prev.map((j) =>
          j.id === evt.jobId
            ? {
                ...j,
                status: evt.status,
                progress: Math.max(j.progress, Math.min(98, evt.progress)),
                stage: evt.stage || j.stage,
              }
            : j,
        ),
      );
    }).then((fn) => {
      unsub = fn;
    });
    return () => unsub();
  }, []);

  // Fetch backend health & persisted MP3 tracks (uses on-device yt-dlp on Android APK, Vite proxy on localhost, Railway Cloud on public web)
  const refreshBackend = useCallback(async (baseOverride?: string): Promise<BackendHealth> => {
    const { apiBase, isCloudDefault } = resolveEffectiveApi(
      baseOverride,
      settingsRef.current.apiBaseUrl,
    );

    if (isNativeAndroid() && !apiBase) {
      const nativeStatus = await getNativeEngineStatus();
      const nativeHealth: BackendHealth = {
        ok: nativeStatus.ok,
        checking: false,
        capabilities: {
          ytDlp: nativeStatus.ytDlp,
          ffmpeg: nativeStatus.ffmpeg,
          directAudio: true,
        },
        ytDlpVersion: nativeStatus.ytDlpVersion ?? 'on-device',
        trackCount: nativeDownloadIdsRef.current.size,
        isOnDeviceNative: true,
      };
      setBackendHealth(nativeHealth);
      return nativeHealth;
    }

    try {
      const healthRes = await fetch(resolveApiUrl('/api/health', apiBase), { cache: 'no-store' });
      const contentType = healthRes.headers.get('content-type') || '';
      if (!healthRes.ok || !contentType.includes('application/json')) {
        throw new Error(`Health ${healthRes.status}`);
      }

      const healthJson = (await healthRes.json()) as {
        ok?: boolean;
        capabilities?: { ytDlp?: boolean; ffmpeg?: boolean; directAudio?: boolean };
        ytDlpVersion?: string | null;
        trackCount?: number;
      };

      const nextHealth: BackendHealth = {
        ok: Boolean(healthJson.ok),
        checking: false,
        capabilities: {
          ytDlp: Boolean(healthJson.capabilities?.ytDlp),
          ffmpeg: Boolean(healthJson.capabilities?.ffmpeg),
          directAudio: healthJson.capabilities?.directAudio ?? true,
        },
        ytDlpVersion: healthJson.ytDlpVersion ?? null,
        trackCount: isCloudDefault ? localVaultIdsRef.current.size : (healthJson.trackCount ?? 0),
        isOnDeviceNative: false,
      };
      setBackendHealth(nextHealth);

      // Per-browser privacy on shared Railway cloud backend: do NOT import other visitors' /api/tracks!
      if (nextHealth.ok && !isCloudDefault) {
        const tracksRes = await fetch(resolveApiUrl('/api/tracks', apiBase), { cache: 'no-store' });
        if (tracksRes.ok) {
          const tracksJson = (await tracksRes.json()) as { tracks?: BackendTrackPayload[] };
          const persisted = (tracksJson.tracks ?? []).map((item) =>
            mapBackendTrack(item, apiBase),
          );
          setTracks((prev) => {
            const browserAndDeviceVault = prev.filter(
              (t) =>
                t.sourceType === 'device' ||
                nativeDownloadIdsRef.current.has(t.id) ||
                localVaultIdsRef.current.has(t.id) ||
                (t.sourceType === 'upload' && t.audioUrl?.startsWith('blob:')),
            );
            const seen = new Set<string>();
            const merged: StudioTrack[] = [];
            for (const t of [...persisted, ...browserAndDeviceVault]) {
              if (!seen.has(t.id)) {
                seen.add(t.id);
                merged.push(t);
              }
            }
            return merged;
          });
          if (!currentTrackIdRef.current && persisted.length > 0) {
            setCurrentTrackId(persisted[0].id);
            audioEngine.loadTrack(persisted[0], false);
          }
        }
      }

      return nextHealth;
    } catch {
      const offlineHealth: BackendHealth = {
        ok: false,
        checking: false,
        capabilities: { ytDlp: false, ffmpeg: false, directAudio: true },
        ytDlpVersion: null,
        trackCount: 0,
        isOnDeviceNative: false,
      };
      setBackendHealth(offlineHealth);
      return offlineHealth;
    }
  }, []);

  const updateNativeExtractor = useCallback(async () => {
    if (isUpdatingExtractor) return;
    if (!isNativeAndroid()) {
      pushToast('On-device yt-dlp updates run inside the Android APK.', 'info');
      return;
    }
    setIsUpdatingExtractor(true);
    pushToast('Updating on-device yt-dlp extractor...', 'info');
    try {
      const res = await updateNativeYtDlp();
      setBackendHealth((prev) => ({
        ...prev,
        ok: true,
        isOnDeviceNative: true,
        ytDlpVersion: res.version || prev.ytDlpVersion,
      }));
      pushToast(
        res.status === 'DONE'
          ? `Updated on-device yt-dlp to ${res.version || 'latest'}!`
          : `On-device yt-dlp (${res.version || 'latest'}) is already up to date!`,
        'success',
      );
    } catch (err) {
      pushToast(
        err instanceof Error ? err.message : 'Could not update yt-dlp right now.',
        'warning',
      );
    } finally {
      setIsUpdatingExtractor(false);
    }
  }, [isUpdatingExtractor, pushToast]);

  useEffect(() => {
    void refreshBackend();
  }, [refreshBackend]);

  // Start real MP3 or MP4 Video download via on-device Android yt-dlp, companion server, OR browser mode
  const startClipboardDownload = useCallback(
    async (rawUrl: string, formatOverride?: DownloadFormat) => {
      const trimmedRaw = rawUrl.trim();
      const isYtSearch = /^ytsearch1:.+/i.test(trimmedRaw);
      const cleanUrl = isYtSearch ? trimmedRaw.slice(0, 220) : extractHttpUrl(rawUrl);
      if (!cleanUrl) {
        pushToast('Paste a valid http(s) link (YouTube, TikTok, SoundCloud, .mp3, or .mp4)', 'warning');
        return;
      }

      const isDirectAudio = !isYtSearch && DIRECT_AUDIO_URL_RE.test(cleanUrl);
      const isDirectVideo = !isYtSearch && DIRECT_VIDEO_URL_RE.test(cleanUrl);
      const requestedFormat: DownloadFormat =
        formatOverride ?? (isDirectVideo ? 'video' : downloadFormatRef.current);

      const { apiBase, isCloudDefault } = resolveEffectiveApi(
        undefined,
        settingsRef.current.apiBaseUrl,
      );

      // Standalone Android APK: run embedded on-device yt-dlp + ffmpeg directly on the phone!
      if (isNativeAndroid() && !apiBase) {
        const jobId = `native-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const createdAt = new Date().toISOString();
        setDownloadJobs((prev) => [
          {
            id: jobId,
            url: cleanUrl,
            status: 'fetching',
            progress: 8,
            stage:
              requestedFormat === 'video'
                ? 'Resolving MP4 video edit on device...'
                : 'Resolving YouTube / TikTok stream on device...',
            format: requestedFormat,
            createdAt,
          },
          ...prev.slice(0, 11),
        ]);

        try {
          const downloadedTrack = await downloadNativeAudio({
            url: cleanUrl,
            jobId,
            downloadQuality: settingsRef.current.downloadQuality,
            format: requestedFormat,
          });

          nativeDownloadIdsRef.current.add(downloadedTrack.id);
          const nextTracks = [
            downloadedTrack,
            ...tracksRef.current.filter((t) => t.id !== downloadedTrack.id),
          ];
          setTracks(nextTracks);
          saveStoredNativeDownloads(nextTracks, nativeDownloadIdsRef.current);

          const isVideoEdit = downloadedTrack.mediaKind === 'video';
          setDownloadJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? {
                    ...j,
                    status: 'done',
                    progress: 100,
                    stage: isVideoEdit ? 'Saved MP4 video edit to phone' : 'Saved 320kbps MP3 to phone',
                    title: downloadedTrack.title,
                    artist: downloadedTrack.artist,
                    thumbnail: downloadedTrack.coverUrl,
                    track: downloadedTrack,
                  }
                : j,
            ),
          );

          setBackendHealth((prev) => ({
            ...prev,
            ok: true,
            isOnDeviceNative: true,
            trackCount: nativeDownloadIdsRef.current.size,
          }));

          addNotification({
            title: `Downloaded ${downloadedTrack.title}`,
            description: isVideoEdit
              ? `${downloadedTrack.artist} · Video edit saved to Movies/YOUR MUSIC`
              : `${downloadedTrack.artist} · Extracted on-device & saved to Music/YOUR MUSIC`,
            type: 'download',
            trackId: downloadedTrack.id,
          });
          pushToast(`Ready in Vault: "${downloadedTrack.title}"`, 'success');

          if (settingsRef.current.autoPlayDownloaded || !currentTrackIdRef.current) {
            setCurrentTrackId(downloadedTrack.id);
            setDeckVideoMode(isVideoEdit);
            setLoopAState(null);
            setLoopBState(null);
            audioEngine.loadTrack(downloadedTrack, settingsRef.current.autoPlayDownloaded);
          }
        } catch (err) {
          const msg =
            err instanceof Error && err.message
              ? err.message
              : 'On-device extraction failed — tap Update yt-dlp in Settings and retry.';
          setDownloadJobs((prev) =>
            prev.map((j) =>
              j.id === jobId
                ? { ...j, status: 'error', progress: 0, stage: 'Extraction failed', error: msg }
                : j,
            ),
          );
          pushToast(msg, 'warning');
        }
        return;
      }

      if (!backendHealthRef.current.ok) {
        if (isDirectAudio || isDirectVideo) {
          const mediaKind: MediaKind = isDirectVideo ? 'video' : 'audio';
          const id = `direct-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
          const title = titleFromDirectUrl(cleanUrl);
          const createdAt = new Date().toISOString();
          const peaks = generateWaveformPeaks(cleanUrl, 72);

          const storedRecord: StoredLocalTrack = {
            id,
            title,
            artist: mediaKind === 'video' ? 'Direct Video Edit' : 'Direct Audio Stream',
            genre: mediaKind === 'video' ? 'Video Edit' : 'Direct Audio',
            bpm: 0,
            duration: 185,
            coverUrl: generateUniqueTrackCover(title, mediaKind === 'video' ? 'Video Edit' : 'Direct Audio Stream'),
            sourceType: 'direct',
            sourceUrl: cleanUrl,
            favorite: false,
            createdAt,
            peaks,
            mimeType: mediaKind === 'video' ? 'video/mp4' : 'audio/mpeg',
            mediaKind,
          };

          localVaultIdsRef.current.add(id);
          await putLocalVaultTrack(storedRecord);

          const newTrack = hydrateStoredLocalTrack(storedRecord);
          setTracks((prev) => [newTrack, ...prev]);

          setDownloadJobs((prev) => [
            {
              id: `direct-job-${Date.now()}`,
              url: cleanUrl,
              format: requestedFormat,
              status: 'done',
              progress: 100,
              stage: mediaKind === 'video' ? 'Loaded direct video edit' : 'Loaded direct audio stream',
              title: newTrack.title,
              artist: newTrack.artist,
              thumbnail: newTrack.coverUrl,
              track: newTrack,
              createdAt,
            },
            ...prev.slice(0, 11),
          ]);

          addNotification({
            title: `Added ${newTrack.title}`,
            description:
              mediaKind === 'video'
                ? 'Direct video music edit saved to your Browser Vault.'
                : 'Direct audio stream saved to your Browser Vault.',
            type: 'download',
            trackId: newTrack.id,
          });
          pushToast(`Loaded "${newTrack.title}" into Browser Vault`, 'success');

          if (settingsRef.current.autoPlayDownloaded || !currentTrackIdRef.current) {
            setCurrentTrackId(newTrack.id);
            if (mediaKind === 'video') setDeckVideoMode(true);
            setLoopAState(null);
            setLoopBState(null);
            audioEngine.loadTrack(newTrack, settingsRef.current.autoPlayDownloaded);
          }

          void probeMediaDuration(cleanUrl, mediaKind).then((realDur) => {
            if (!realDur) return;
            void updateLocalVaultTrack(id, { duration: realDur });
            setTracks((prev) =>
              prev.map((t) => (t.id === id ? { ...t, duration: realDur } : t)),
            );
          });
          return;
        }

        const companionHint =
          'YouTube/TikTok/SoundCloud extraction needs the companion YOUR MUSIC server (run "npm run server" locally or set a Backend URL in Settings). You can also upload local MP3/WAV/MP4 video edits or paste direct .mp3/.mp4 links right now!';
        setDownloadJobs((prev) => [
          {
            id: `hint-job-${Date.now()}`,
            url: cleanUrl,
            format: requestedFormat,
            status: 'error',
            progress: 0,
            stage: 'Companion server required',
            error: companionHint,
            createdAt: new Date().toISOString(),
          },
          ...prev.slice(0, 11),
        ]);
        pushToast(
          'YouTube/TikTok needs the companion server — upload MP3/WAV/MP4 or paste direct .mp3/.mp4 links!',
          'warning',
        );
        return;
      }

      const tempId = `local-job-${Date.now()}`;
      const optimisticJob: DownloadJob = {
        id: tempId,
        url: cleanUrl,
        format: requestedFormat,
        status: 'queued',
        progress: 4,
        stage:
          requestedFormat === 'video'
            ? 'Connecting to YOUR MUSIC video downloader...'
            : 'Connecting to YOUR MUSIC downloader...',
        createdAt: new Date().toISOString(),
      };
      setDownloadJobs((prev) => [optimisticJob, ...prev.slice(0, 11)]);

      try {
        const res = await fetch(resolveApiUrl('/api/download', apiBase), {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ url: cleanUrl, format: requestedFormat }),
        });

        if (!res.ok) {
          const errPayload = (await res.json().catch(() => ({}))) as { error?: string };
          throw new Error(errPayload.error || `Server error (${res.status})`);
        }

        const data = (await res.json()) as { jobId: string; url: string };
        const jobId = data.jobId;

        setDownloadJobs((prev) =>
          prev.map((j) =>
            j.id === tempId
              ? { ...j, id: jobId, status: 'fetching', progress: 10, stage: 'Resolving media stream...' }
              : j,
          ),
        );

        const pollJob = async () => {
          try {
            const jobRes = await fetch(
              resolveApiUrl(`/api/jobs/${encodeURIComponent(jobId)}`, apiBase),
              { cache: 'no-store' },
            );
            if (!jobRes.ok) return;

            const payload = (await jobRes.json()) as {
              id: string;
              url: string;
              status: DownloadJob['status'];
              progress?: number;
              stage?: string;
              title?: string;
              artist?: string;
              thumbnail?: string;
              track?: BackendTrackPayload;
              error?: string;
            };

            const mappedTrack = payload.track ? mapBackendTrack(payload.track, apiBase) : undefined;

            setDownloadJobs((prev) =>
              prev.map((j) =>
                j.id === jobId
                  ? {
                      ...j,
                      status: payload.status,
                      progress: payload.progress ?? j.progress,
                      stage: payload.stage ?? j.stage,
                      title: payload.title ?? mappedTrack?.title ?? j.title,
                      artist: payload.artist ?? mappedTrack?.artist ?? j.artist,
                      thumbnail: payload.thumbnail ?? mappedTrack?.coverUrl ?? j.thumbnail,
                      track: mappedTrack ?? j.track,
                      error: payload.error,
                    }
                  : j,
              ),
            );

            if (payload.status === 'done' || payload.status === 'error') {
              const tId = pollTimersRef.current.get(jobId);
              if (tId !== undefined) {
                window.clearInterval(tId);
                pollTimersRef.current.delete(jobId);
              }

              if (payload.status === 'done' && mappedTrack) {
                let finalTrack: StudioTrack = mappedTrack;

                // On public Railway cloud backend, save the MP3 + cover privately into this browser's IndexedDB Vault!
                if (isCloudDefault && mappedTrack.audioUrl) {
                  try {
                    const [audioRes, coverDataUrl] = await Promise.all([
                      fetch(mappedTrack.audioUrl, { mode: 'cors' }),
                      mappedTrack.coverUrl && !mappedTrack.coverUrl.startsWith('data:')
                        ? fetchCoverAsDataUrl(mappedTrack.coverUrl)
                        : Promise.resolve(null),
                    ]);
                    if (audioRes.ok) {
                      const audioBlob = await audioRes.blob();
                      const isVid = mappedTrack.mediaKind === 'video' || audioBlob.type.startsWith('video/');
                      const embeddedCover =
                        coverDataUrl ||
                        (isVid
                          ? await extractVideoThumbnail(audioBlob)
                          : await extractEmbeddedAudioCover(audioBlob, `${mappedTrack.title}.mp3`)) ||
                        generateUniqueTrackCover(mappedTrack.title, mappedTrack.artist);

                      const storedRec: StoredLocalTrack = {
                        id: mappedTrack.id,
                        title: mappedTrack.title,
                        artist: mappedTrack.artist,
                        genre: mappedTrack.genre,
                        bpm: mappedTrack.bpm ?? 0,
                        duration: mappedTrack.duration,
                        coverUrl: embeddedCover,
                        sourceType: mappedTrack.sourceType,
                        sourceUrl: mappedTrack.sourceUrl,
                        sizeBytes: audioBlob.size || mappedTrack.sizeBytes,
                        favorite: false,
                        createdAt: mappedTrack.createdAt,
                        peaks: mappedTrack.peaks,
                        fileBlob: audioBlob,
                        fileName: isVid ? `${mappedTrack.title}.mp4` : `${mappedTrack.title}.mp3`,
                        mimeType: audioBlob.type || (isVid ? 'video/mp4' : 'audio/mpeg'),
                        mediaKind: isVid ? 'video' : 'audio',
                      };
                      localVaultIdsRef.current.add(storedRec.id);
                      await putLocalVaultTrack(storedRec);
                      finalTrack = hydrateStoredLocalTrack(storedRec);
                    }
                  } catch {
                    // Graceful fallback: stream directly from Railway URLs if blob save fails
                  }
                }

                setDownloadJobs((prev) =>
                  prev.map((j) =>
                    j.id === jobId
                      ? { ...j, thumbnail: finalTrack.coverUrl, track: finalTrack }
                      : j,
                  ),
                );
                setTracks((prev) => [
                  finalTrack,
                  ...prev.filter((t) => t.id !== finalTrack.id),
                ]);
                setBackendHealth((prev) => ({
                  ...prev,
                  ok: true,
                  trackCount: (prev.trackCount ?? 0) + 1,
                }));
                addNotification({
                  title: `Downloaded ${finalTrack.title}`,
                  description: `${finalTrack.artist} · Ready to spin or export ${finalTrack.mediaKind === 'video' ? '.mp4' : '.mp3'}`,
                  type: 'download',
                  trackId: finalTrack.id,
                });
                pushToast(`Ready in Vault: "${finalTrack.title}"`, 'success');
                if (settingsRef.current.autoPlayDownloaded || !currentTrackIdRef.current) {
                  setCurrentTrackId(finalTrack.id);
                  if (finalTrack.mediaKind === 'video') setDeckVideoMode(true);
                  setLoopAState(null);
                  setLoopBState(null);
                  audioEngine.loadTrack(finalTrack, settingsRef.current.autoPlayDownloaded);
                }
              } else if (payload.status === 'error') {
                pushToast(payload.error || 'Download failed — verify link and try again', 'warning');
              }
            }
          } catch {
            // Keep polling briefly on transient hiccup
          }
        };

        const timerId = window.setInterval(() => void pollJob(), 700);
        pollTimersRef.current.set(jobId, timerId);
        void pollJob();
      } catch (err) {
        const message =
          err instanceof Error && !err.message.includes('Failed to fetch')
            ? err.message
            : 'Companion MP3 server unreachable — check Backend URL in Settings or upload local MP3s.';
        setDownloadJobs((prev) =>
          prev.map((j) =>
            j.id === tempId
              ? { ...j, status: 'error', progress: 0, stage: 'Server unavailable', error: message }
              : j,
          ),
        );
        pushToast(message, 'warning');
      }
    },
    [addNotification, pushToast],
  );

  // 1-click read clipboard & download (uses native Android ClipboardManager inside APK!)
  const pasteFromClipboard = useCallback(async () => {
    try {
      let clipText = '';
      if (isNativeAndroid()) {
        clipText = await readNativeClipboard();
      } else if (navigator.clipboard && navigator.clipboard.readText) {
        clipText = await navigator.clipboard.readText();
      } else {
        pushToast('Tap and hold the URL box, then tap Paste', 'info');
        return;
      }

      const url = extractUrlFromText(clipText || '');
      if (!url) {
        pushToast('Clipboard does not contain a YouTube, TikTok, or audio link', 'warning');
        return;
      }
      pushToast('Clipboard link captured — downloading...', 'info');
      await startClipboardDownload(url);
    } catch {
      pushToast('Tap and hold the URL box, then tap Paste', 'warning');
    }
  }, [pushToast, startClipboardDownload]);

  // Match an online search result against tracks already saved in the user's Vault
  const isOnlineTrackSaved = useCallback(
    (result: OnlineTrackResult): StudioTrack | undefined => {
      const localId = `local-online-${result.id}`;
      const normTitle = result.title.trim().toLowerCase();
      const normArtist = result.artist.trim().toLowerCase();
      return tracks.find(
        (t) =>
          t.id === localId ||
          (result.streamUrl && t.sourceUrl === result.streamUrl) ||
          (result.externalUrl && t.sourceUrl === result.externalUrl) ||
          (t.title.trim().toLowerCase() === normTitle &&
            t.artist.trim().toLowerCase() === normArtist),
      );
    },
    [tracks],
  );

  // Stream an online track immediately on the Studio Deck (with full Web Audio DSP FX)
  const playOnlineTrack = useCallback(
    (result: OnlineTrackResult) => {
      const existing = isOnlineTrackSaved(result);
      if (existing) {
        selectTrack(existing.id, true);
        return;
      }

      const streamTrackId = `online-${result.id}`;
      if (currentTrackIdRef.current === streamTrackId && onlinePreviewTrackRef.current) {
        if (audioEngine.getSnapshot().isPlaying) {
          audioEngine.pause();
        } else {
          audioEngine.play();
        }
        return;
      }

      const streamTrack: StudioTrack = {
        id: streamTrackId,
        title: result.title,
        artist: result.artist,
        album: result.album,
        genre: result.genre || 'Online',
        bpm: null,
        duration: result.duration || 180,
        coverUrl: result.coverUrl || DEFAULT_COVER_URL,
        audioUrl: result.streamUrl,
        sourceType: 'online',
        sourceUrl: result.externalUrl || result.streamUrl,
        favorite: false,
        createdAt: new Date().toISOString(),
        mimeType: result.provider === 'audius' ? 'audio/mpeg' : 'audio/mp4',
        mediaKind: 'audio',
        peaks: generateWaveformPeaks(`${result.id}-${result.title}`, 72),
      };

      setOnlinePreviewTrack(streamTrack);
      setActiveOnlineResult(result);
      setCurrentTrackId(streamTrack.id);
      setDeckVideoMode(false);
      setLoopAState(null);
      setLoopBState(null);
      audioEngine.loadTrack(streamTrack, true);
    },
    [isOnlineTrackSaved, selectTrack],
  );

  // Download an online search result straight into the app's persistent Vault (or full 320kbps MP3 via yt-dlp)
  const downloadOnlineTrack = useCallback(
    async (result: OnlineTrackResult): Promise<StudioTrack | null> => {
      const existing = isOnlineTrackSaved(result);
      if (existing) {
        selectTrack(existing.id, true);
        pushToast(
          `${translate(settingsRef.current.language, 'online.alreadySaved')}: "${existing.title}"`,
          'info',
        );
        return existing;
      }

      // On Android APK or Companion Server with yt-dlp, grab the full-length 320kbps MP3 for catalog previews
      const { apiBase } = resolveEffectiveApi(undefined, settingsRef.current.apiBaseUrl);
      const canUseFullYtDlp =
        !result.isFullTrack &&
        Boolean(result.fullTrackQuery) &&
        ((isNativeAndroid() && !apiBase) ||
          (backendHealthRef.current.ok && backendHealthRef.current.capabilities.ytDlp));

      if (canUseFullYtDlp && result.fullTrackQuery) {
        setDownloadingOnlineIds((prev) => ({ ...prev, [result.id]: 15 }));
        try {
          await startClipboardDownload(`ytsearch1:${result.fullTrackQuery}`, 'audio');
          return null;
        } finally {
          setDownloadingOnlineIds((prev) => {
            const next = { ...prev };
            delete next[result.id];
            return next;
          });
        }
      }

      // Direct in-app download straight into persistent IndexedDB Vault (full MP3 for Audius, .m4a for catalog)
      setDownloadingOnlineIds((prev) => ({ ...prev, [result.id]: 8 }));
      try {
        const res = await fetch(result.streamUrl);
        if (!res.ok) {
          throw new Error(`HTTP ${res.status}`);
        }

        const contentType =
          (res.headers.get('content-type') || '').split(';')[0].trim().toLowerCase() ||
          (result.provider === 'audius' ? 'audio/mpeg' : 'audio/mp4');
        const totalBytes = Number(res.headers.get('content-length') || '0');

        let blob: Blob;
        if (res.body && typeof res.body.getReader === 'function') {
          const reader = res.body.getReader();
          const chunks: Uint8Array<ArrayBuffer>[] = [];
          let received = 0;
          let lastPct = 8;

          while (true) {
            const { done, value } = await reader.read();
            if (done) break;
            if (value) {
              const copy = new Uint8Array(new ArrayBuffer(value.byteLength));
              copy.set(value);
              chunks.push(copy);
              received += value.byteLength;
              const pct =
                totalBytes > 0
                  ? Math.min(94, Math.max(12, Math.round((received / totalBytes) * 90)))
                  : Math.min(88, 16 + Math.floor(received / 98304) * 6);
              if (pct >= lastPct + 4) {
                lastPct = pct;
                setDownloadingOnlineIds((prev) => ({ ...prev, [result.id]: pct }));
              }
            }
          }
          blob = new Blob(chunks, { type: contentType });
        } else {
          blob = await res.blob();
        }

        if (blob.size < 1024) {
          throw new Error('Downloaded audio stream was empty');
        }

        setDownloadingOnlineIds((prev) => ({ ...prev, [result.id]: 96 }));

        const ext = contentType.includes('mp4') || contentType.includes('m4a') ? 'm4a' : 'mp3';
        const safeBase = result.title.replace(/[<>:"/\\|?*]+/g, '').trim() || 'online-track';
        const id = `local-online-${result.id}`;
        const createdAt = new Date().toISOString();
        const peaks = generateWaveformPeaks(`${id}-${result.title}`, 72);

        const storedRecord: StoredLocalTrack = {
          id,
          title: result.title,
          artist: result.artist,
          genre: result.genre || 'Online',
          bpm: 0,
          duration: result.duration || 180,
          coverUrl: result.coverUrl || DEFAULT_COVER_URL,
          sourceType: 'online',
          sourceUrl: result.externalUrl || result.streamUrl,
          sizeBytes: blob.size,
          favorite: false,
          createdAt,
          peaks,
          fileBlob: blob,
          fileName: `${safeBase}.${ext}`,
          mimeType: contentType,
          mediaKind: 'audio',
        };

        localVaultIdsRef.current.add(id);
        await putLocalVaultTrack(storedRecord);

        const savedTrack = hydrateStoredLocalTrack(storedRecord);
        setTracks((prev) => [savedTrack, ...prev.filter((t) => t.id !== savedTrack.id)]);

        const wasStreamingThis = currentTrackIdRef.current === `online-${result.id}`;
        if (wasStreamingThis) {
          setOnlinePreviewTrack(null);
          setActiveOnlineResult(null);
          setCurrentTrackId(savedTrack.id);
          if (!audioEngine.getSnapshot().isPlaying) {
            audioEngine.loadTrack(savedTrack, false);
          }
        } else if (settingsRef.current.autoPlayDownloaded || !currentTrackIdRef.current) {
          setOnlinePreviewTrack(null);
          setActiveOnlineResult(null);
          setCurrentTrackId(savedTrack.id);
          setDeckVideoMode(false);
          setLoopAState(null);
          setLoopBState(null);
          audioEngine.loadTrack(savedTrack, settingsRef.current.autoPlayDownloaded);
        }

        addNotification({
          title: `Saved ${savedTrack.title}`,
          description: `${savedTrack.artist} · Downloaded straight into your offline Vault`,
          type: 'download',
          trackId: savedTrack.id,
        });
        pushToast(
          `${translate(settingsRef.current.language, 'online.savedToApp')}: "${savedTrack.title}"`,
          'success',
        );

        if (savedTrack.audioUrl) {
          void probeMediaDuration(savedTrack.audioUrl, 'audio').then((realDur) => {
            if (!realDur) return;
            void updateLocalVaultTrack(id, { duration: realDur });
            setTracks((prev) =>
              prev.map((t) => (t.id === id ? { ...t, duration: realDur } : t)),
            );
          });
        }

        return savedTrack;
      } catch (err) {
        const msg = err instanceof Error ? err.message : 'Download failed';
        pushToast(
          `${translate(settingsRef.current.language, 'online.downloadFailed')} (${msg})`,
          'warning',
        );
        return null;
      } finally {
        setDownloadingOnlineIds((prev) => {
          const next = { ...prev };
          delete next[result.id];
          return next;
        });
      }
    },
    [addNotification, isOnlineTrackSaved, pushToast, selectTrack, startClipboardDownload],
  );

  const openOnlineSearch = useCallback(
    (initialQuery?: string) => {
      if (typeof initialQuery === 'string' && initialQuery.trim()) {
        setOnlineSearchQuery(initialQuery.trim());
      }
      setActiveTab('downloader');
    },
    [],
  );

  // Share -> YOUR MUSIC Android Intent handler (auto-extracts URL from TikTok/YouTube share text!)
  useEffect(() => {
    if (!isNativeAndroid()) return;
    let active = true;

    const handleShared = (sharedText: string) => {
      if (!active) return;
      const url = extractUrlFromText(sharedText || '');
      if (!url) return;
      setActiveTab('deck');
      pushToast('Shared link received — extracting audio...', 'info');
      void startClipboardDownload(url);
    };

    void consumeNativeSharedText().then((initialShared) => {
      if (initialShared) handleShared(initialShared);
    });

    let unsub = () => {};
    void addNativeShareListener(handleShared).then((fn) => {
      unsub = fn;
    });

    return () => {
      active = false;
      unsub();
    };
  }, [pushToast, startClipboardDownload]);

  // One-time silent background cover art hydration for persisted Android device tracks upgraded from <= v1.3.2
  useEffect(() => {
    if (!isNativeAndroid()) return;
    const needsArt = tracksRef.current.some(
      (t) => t.sourceType === 'device' && (!t.coverUrl || t.coverUrl === DEFAULT_COVER_URL),
    );
    if (!needsArt) return;

    let cancelled = false;
    void scanNativeDeviceAudio()
      .then((scanned) => {
        if (cancelled || scanned.length === 0) return;
        const coverById = new Map<string, string>();
        for (const item of scanned) {
          if (item.coverUrl && item.coverUrl !== DEFAULT_COVER_URL) {
            coverById.set(item.id, item.coverUrl);
          }
        }
        if (coverById.size === 0) return;

        let changed = false;
        const updated = tracksRef.current.map((t) => {
          const realCover = coverById.get(t.id);
          if (realCover && t.coverUrl !== realCover) {
            changed = true;
            return { ...t, coverUrl: realCover };
          }
          return t;
        });

        if (changed) {
          setTracks(updated);
          saveStoredDeviceTracks(updated);
        }
      })
      .catch(() => {
        // Silent best-effort hydration — never disrupts launch
      });

    return () => {
      cancelled = true;
    };
  }, []);

  // Global Ctrl+V / paste shortcut & Space / Escape keyboard shortcuts
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (!settingsRef.current.autoPasteClipboard) return;
      const active = document.activeElement as HTMLElement | null;
      if (
        active &&
        (active.tagName === 'INPUT' ||
          active.tagName === 'TEXTAREA' ||
          active.isContentEditable)
      ) {
        return;
      }
      const text = e.clipboardData?.getData('text') || '';
      const url = extractHttpUrl(text);
      if (url) {
        e.preventDefault();
        pushToast('Link pasted from clipboard — processing...', 'info');
        void startClipboardDownload(url);
      }
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl+K / Cmd+K: focus Vault search from anywhere (including inputs)
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        const focusSearch = () => {
          const input = vaultSearchInputRef.current;
          if (input) {
            input.focus();
            input.select();
          }
        };
        if (vaultSearchInputRef.current) {
          focusSearch();
        } else {
          setActiveTab('deck');
          window.requestAnimationFrame(() => {
            window.setTimeout(focusSearch, 30);
          });
        }
        return;
      }

      if (e.key === 'Escape') {
        setTrackContextMenu(null);
        setStageModeOpen(false);
        setInstallModalOpen(false);
        return;
      }

      if (e.ctrlKey || e.metaKey || e.altKey) return;

      const active = document.activeElement as HTMLElement | null;
      const isEditable = Boolean(
        active &&
          (active.tagName === 'INPUT' ||
            active.tagName === 'TEXTAREA' ||
            active.tagName === 'SELECT' ||
            active.isContentEditable),
      );
      if (isEditable) return;

      if (e.code === 'Space') {
        if (active?.tagName === 'BUTTON') return;
        if (tracksRef.current.length === 0) return;
        e.preventDefault();
        audioEngine.togglePlay();
        return;
      }

      if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
        if (!currentTrackIdRef.current || tracksRef.current.length === 0) return;
        e.preventDefault();
        const snap = audioEngine.getSnapshot();
        const delta = e.key === 'ArrowRight' ? 5 : -5;
        const maxDur = snap.duration > 0 ? snap.duration : currentTrackRef.current?.duration || 0;
        const target = Math.max(0, snap.currentTime + delta);
        audioEngine.seek(maxDur > 0 ? Math.min(maxDur, target) : target);
        return;
      }

      if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
        e.preventDefault();
        const delta = e.key === 'ArrowUp' ? 0.05 : -0.05;
        setVolumeState((prev) => Math.max(0, Math.min(1, Number((prev + delta).toFixed(2)))));
        if (delta > 0) setMuted(false);
        return;
      }

      const lower = e.key.toLowerCase();
      if (lower === 'm') {
        e.preventDefault();
        setMuted((prev) => !prev);
        return;
      }

      if (lower === 'f') {
        e.preventDefault();
        setStageModeOpen((prev) => !prev);
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('paste', handleGlobalPaste);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [pushToast, startClipboardDownload]);

  // Upload local MP3/WAV/M4A audio OR MP4/WebM/MOV video music edits
  const uploadLocalFiles = useCallback(
    async (fileInput: FileList | File[]) => {
      const files = Array.from(fileInput).filter((f) => isSupportedMediaFile(f));

      if (files.length === 0) {
        pushToast('Please drop or select .mp3, .wav, .m4a, .flac, or .mp4/.webm video files', 'warning');
        return;
      }

      const { apiBase, isCloudDefault } = resolveEffectiveApi(
        undefined,
        settingsRef.current.apiBaseUrl,
      );
      let lastCreated: StudioTrack | null = null;
      let storedInBrowser = false;

      for (const file of files) {
        const isVideo = isVideoMimeOrName(file.type, file.name);
        const mediaKind: MediaKind = isVideo ? 'video' : 'audio';
        const baseTitle =
          file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim() ||
          (isVideo ? 'Video Edit' : 'Local Audio');
        const embeddedCover = isVideo
          ? await extractVideoThumbnail(file)
          : await extractEmbeddedAudioCover(file, file.name);
        const resolvedCover =
          embeddedCover ||
          generateUniqueTrackCover(baseTitle, isVideo ? 'Video Edit' : 'Browser Vault');

        // Only upload local files to a private local/self-hosted server — keep public cloud uploads 100% private in browser IndexedDB!
        if (backendHealthRef.current.ok && !isCloudDefault && !isNativeAndroid()) {
          try {
            const res = await fetch(resolveApiUrl('/api/upload', apiBase), {
              method: 'POST',
              headers: {
                'Content-Type': file.type || (isVideo ? 'video/mp4' : 'audio/mpeg'),
                'X-File-Name': encodeURIComponent(file.name),
              },
              body: file,
            });

            if (res.ok) {
              const payload = (await res.json()) as { track: BackendTrackPayload };
              const mapped = mapBackendTrack(payload.track, apiBase);
              const track: StudioTrack = {
                ...mapped,
                mediaKind,
                coverUrl: embeddedCover || mapped.coverUrl || resolvedCover,
              };
              lastCreated = track;
              setTracks((prev) => [track, ...prev.filter((t) => t.id !== track.id)]);
              addNotification({
                title: `Uploaded ${track.title}`,
                description: `${(file.size / (1024 * 1024)).toFixed(1)} MB · Saved to Companion Vault`,
                type: 'upload',
                trackId: track.id,
              });
              continue;
            }
          } catch {
            // Fall through seamlessly to IndexedDB Browser Vault
          }
        }

        storedInBrowser = true;
        const id = `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
        const createdAt = new Date().toISOString();
        const peaks = generateWaveformPeaks(file.name, 72);

        const storedRecord: StoredLocalTrack = {
          id,
          title: baseTitle,
          artist: isVideo ? 'Video Music Edit' : 'Browser Vault',
          genre: isVideo ? 'Video Edit' : 'Local Audio',
          bpm: 0,
          duration: 180,
          coverUrl: resolvedCover,
          sourceType: 'upload',
          sizeBytes: file.size,
          favorite: false,
          createdAt,
          peaks,
          fileBlob: file,
          fileName: file.name,
          mimeType: file.type || (isVideo ? 'video/mp4' : 'audio/mpeg'),
          mediaKind,
        };

        localVaultIdsRef.current.add(id);
        await putLocalVaultTrack(storedRecord);

        const track = hydrateStoredLocalTrack(storedRecord);
        lastCreated = track;
        setTracks((prev) => [track, ...prev]);

        addNotification({
          title: `Saved ${track.title}`,
          description: `${(file.size / (1024 * 1024)).toFixed(1)} MB · Stored offline in Browser Vault`,
          type: 'upload',
          trackId: track.id,
        });

        if (track.audioUrl) {
          void probeMediaDuration(track.audioUrl, mediaKind).then((realDur) => {
            if (!realDur) return;
            void updateLocalVaultTrack(id, { duration: realDur });
            setTracks((prev) =>
              prev.map((t) => (t.id === id ? { ...t, duration: realDur } : t)),
            );
          });
        }
      }

      if (lastCreated) {
        pushToast(
          files.length === 1
            ? storedInBrowser
              ? `Saved "${lastCreated.title}" to offline Browser Vault`
              : `Loaded "${lastCreated.title}" onto YOUR MUSIC Deck`
            : `Imported ${files.length} media files into Vault`,
          'success',
        );
        setCurrentTrackId(lastCreated.id);
        if (lastCreated.mediaKind === 'video') {
          setDeckVideoMode(true);
        }
        setLoopAState(null);
        setLoopBState(null);
        audioEngine.loadTrack(lastCreated, true);
      }
    },
    [addNotification, pushToast],
  );

  // Scan Device MP3s: Native Android MediaStore inside APK, or Folder/File picker in browsers
  const scanDeviceMusic = useCallback(async () => {
    if (isScanningDevice) return;
    setIsScanningDevice(true);

    try {
      if (isNativeAndroid()) {
        const scanned = await scanNativeDeviceAudio();
        if (scanned.length === 0) {
          pushToast('No MP3 or audio files found on your device storage', 'info');
          return;
        }

        const scannedById = new Map(scanned.map((s) => [s.id, s]));
        let updatedCoversCount = 0;

        // Refresh embedded cover art on already-scanned device tracks
        const refreshedExisting = tracksRef.current.map((existing) => {
          const fresh = scannedById.get(existing.id);
          if (
            fresh &&
            fresh.coverUrl &&
            fresh.coverUrl !== DEFAULT_COVER_URL &&
            existing.coverUrl !== fresh.coverUrl
          ) {
            updatedCoversCount += 1;
            return {
              ...existing,
              coverUrl: fresh.coverUrl,
              album: existing.album || fresh.album,
              folder: existing.folder || fresh.folder,
            };
          }
          return existing;
        });

        const existingIds = new Set(refreshedExisting.map((t) => t.id));
        const existingFingerprints = new Set(
          refreshedExisting.map(
            (t) => `${t.title.trim().toLowerCase()}::${t.sizeBytes ?? 0}`,
          ),
        );

        const newlyAdded = scanned.filter((item) => {
          const fp = `${item.title.trim().toLowerCase()}::${item.sizeBytes ?? 0}`;
          return !existingIds.has(item.id) && !existingFingerprints.has(fp);
        });

        if (newlyAdded.length === 0) {
          if (updatedCoversCount > 0) {
            setTracks(refreshedExisting);
            saveStoredDeviceTracks(refreshedExisting);
            pushToast(
              `Updated original album covers for ${updatedCoversCount} tracks!`,
              'success',
            );
          } else {
            pushToast(
              `Found ${scanned.length} audio files — all are already in Your Vault`,
              'info',
            );
          }
          return;
        }

        const merged = [...newlyAdded, ...refreshedExisting];
        setTracks(merged);
        saveStoredDeviceTracks(merged);

        if (!currentTrackIdRef.current && newlyAdded[0]) {
          setCurrentTrackId(newlyAdded[0].id);
          audioEngine.loadTrack(newlyAdded[0], false);
        }

        addNotification({
          title: `Scanned ${scanned.length} Device Audio Files`,
          description: `Added ${newlyAdded.length} new tracks from phone storage into Your Vault.`,
          type: 'upload',
          trackId: newlyAdded[0]?.id,
        });
        pushToast(
          `Found ${scanned.length} audio files — added ${newlyAdded.length} tracks to Your Vault`,
          'success',
        );
        return;
      }

      // Web / PWA fallback: Directory Picker on desktop Chrome/Edge, multi-file audio picker on mobile web
      const files = await scanBrowserFolderAudio();
      if (files.length === 0) {
        return;
      }

      const existingFingerprints = new Set(
        tracksRef.current.map(
          (t) => `${t.title.trim().toLowerCase()}::${t.sizeBytes ?? 0}`,
        ),
      );

      const newFiles = files.filter((f) => {
        const baseTitle = f.name
          .replace(/\.[^.]+$/, '')
          .replace(/[_-]+/g, ' ')
          .trim()
          .toLowerCase();
        return !existingFingerprints.has(`${baseTitle}::${f.size}`);
      });

      if (newFiles.length === 0) {
        pushToast(
          `Found ${files.length} audio files — all are already in Your Vault`,
          'info',
        );
        return;
      }

      await uploadLocalFiles(newFiles);
      if (files.length > 1) {
        pushToast(
          `Found ${files.length} audio files — added ${newFiles.length} tracks to Your Vault`,
          'success',
        );
      }
    } catch (err) {
      const msg =
        err instanceof Error && err.message
          ? err.message
          : 'Could not scan device MP3s — check audio storage permissions.';
      pushToast(msg, 'warning');
    } finally {
      setIsScanningDevice(false);
    }
  }, [addNotification, isScanningDevice, pushToast, uploadLocalFiles]);

  // Universal deleteTrack — removes ANY user track cleanly
  const deleteTrack = useCallback(
    async (trackId: string) => {
      const target = tracksRef.current.find((t) => t.id === trackId);
      if (!target) return;

      setTrackContextMenu((prev) => (prev?.trackId === trackId ? null : prev));

      if (nativeDownloadIdsRef.current.has(target.id)) {
        nativeDownloadIdsRef.current.delete(target.id);
        await deleteNativeDownloadedFile(target.id);
      } else if (target.sourceType === 'device') {
        resolvedDeviceBlobsRef.current.delete(target.id);
        if (target.audioUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(target.audioUrl);
        }
      } else if (localVaultIdsRef.current.has(target.id) || target.audioUrl?.startsWith('blob:')) {
        localVaultIdsRef.current.delete(target.id);
        if (target.audioUrl?.startsWith('blob:')) {
          URL.revokeObjectURL(target.audioUrl);
        }
        await deleteLocalVaultTrack(target.id);
      } else {
        try {
          const { apiBase } = resolveEffectiveApi(undefined, settingsRef.current.apiBaseUrl);
          await fetch(
            resolveApiUrl(`/api/tracks/${encodeURIComponent(trackId)}`, apiBase),
            { method: 'DELETE' },
          );
          setBackendHealth((prev) => ({
            ...prev,
            trackCount: Math.max(0, (prev.trackCount ?? 1) - 1),
          }));
        } catch {
          // Remove from UI state even if offline
        }
      }

      const prevIndex = tracksRef.current.findIndex((t) => t.id === trackId);
      const remaining = tracksRef.current.filter((t) => t.id !== trackId);
      setTracks(remaining);
      if (target.sourceType === 'device') {
        saveStoredDeviceTracks(remaining);
      }
      saveStoredNativeDownloads(remaining, nativeDownloadIdsRef.current);

      setDownloadJobs((prev) => prev.filter((j) => j.track?.id !== trackId));

      // Prune deleted track from custom playlists, Up Next queue, listening history, and back stack
      const pruned = pruneTrackFromLibraryState({
        trackId,
        playlists: playlistsRef.current,
        queue: upNextQueueRef.current,
        stats: listeningStatsRef.current,
        backHistory: backHistoryRef.current,
      });
      setPlaylists(pruned.playlists);
      saveStoredPlaylists(pruned.playlists);
      setUpNextQueue(pruned.queue);
      saveStoredUpNextQueue(pruned.queue);
      setListeningStats(pruned.stats);
      saveStoredListeningStats(pruned.stats);
      backHistoryRef.current = pruned.backHistory;
      setPlaylistPickerTrackId((prev) => (prev === trackId ? null : prev));

      if (currentTrackIdRef.current === trackId) {
        audioEngine.stop();
        setLoopAState(null);
        setLoopBState(null);

        if (remaining.length > 0) {
          const fallbackIdx = Math.min(Math.max(prevIndex, 0), remaining.length - 1);
          const next = remaining[fallbackIdx];
          setCurrentTrackId(next.id);
          audioEngine.loadTrack(next, false);
        } else {
          setCurrentTrackId(null);
          setIsPlaying(false);
        }
      }

      pushToast(`Removed "${target.title}"`, 'info');
    },
    [pushToast],
  );

  const toggleFavorite = useCallback(async (trackId: string) => {
    const target = tracksRef.current.find((t) => t.id === trackId);
    if (!target) return;
    const nextFav = !target.favorite;

    const updated = tracksRef.current.map((t) =>
      t.id === trackId ? { ...t, favorite: nextFav } : t,
    );
    setTracks(updated);

    if (nativeDownloadIdsRef.current.has(trackId)) {
      saveStoredNativeDownloads(updated, nativeDownloadIdsRef.current);
      return;
    }

    if (target.sourceType === 'device') {
      saveStoredDeviceTracks(updated);
      return;
    }

    if (localVaultIdsRef.current.has(trackId)) {
      await updateLocalVaultTrack(trackId, { favorite: nextFav });
      return;
    }

    if (!target.audioUrl?.startsWith('blob:')) {
      try {
        const { apiBase } = resolveEffectiveApi(undefined, settingsRef.current.apiBaseUrl);
        await fetch(
          resolveApiUrl(`/api/tracks/${encodeURIComponent(trackId)}`, apiBase),
          {
            method: 'PATCH',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ favorite: nextFav }),
          },
        );
      } catch {
        // Optimistic toggle remains intact
      }
    }
  }, []);

  // Filtered vault tracks (matches title, artist, genre, folder, mediaKind, and sourceType)
  const filteredTracks = useMemo(() => {
    const q = vaultSearch.trim().toLowerCase();
    return tracks.filter((t) => {
      if (vaultFilter === 'Favorites' && !t.favorite) return false;
      if (vaultFilter === 'Videos' && t.mediaKind !== 'video') return false;
      if (vaultFilter === 'MP3s' && t.mediaKind === 'video') return false;
      if (!q) return true;
      return (
        t.title.toLowerCase().includes(q) ||
        t.artist.toLowerCase().includes(q) ||
        t.genre.toLowerCase().includes(q) ||
        (t.folder ? t.folder.toLowerCase().includes(q) : false) ||
        t.sourceType.toLowerCase().includes(q) ||
        (t.mediaKind === 'video' && 'video mp4 edit'.includes(q))
      );
    });
  }, [tracks, vaultFilter, vaultSearch]);

  // ---------------------------------------------------------------------------
  // Custom Playlists, Editable Up Next Queue & Smart Mixes Actions
  // ---------------------------------------------------------------------------
  const createPlaylist = useCallback(
    (name: string, initialTrackIds: string[] = []): UserPlaylist | null => {
      const cleaned = name.trim();
      if (!cleaned) return null;
      const created = createPlaylistRecord(cleaned, initialTrackIds);
      setPlaylists((prev) => {
        const next = [created, ...prev];
        saveStoredPlaylists(next);
        return next;
      });
      pushToast(`Created playlist "${created.name}"`, 'success');
      return created;
    },
    [pushToast],
  );

  const renamePlaylist = useCallback(
    (playlistId: string, nextName: string) => {
      const cleaned = nextName.trim();
      if (!cleaned) return;
      setPlaylists((prev) => {
        const next = renamePlaylistRecord(prev, playlistId, cleaned);
        saveStoredPlaylists(next);
        return next;
      });
      setActivePlaybackSource((prev) =>
        prev.type === 'playlist' && prev.id === playlistId ? { ...prev, label: cleaned } : prev,
      );
      pushToast(`Renamed playlist to "${cleaned}"`, 'info');
    },
    [pushToast],
  );

  const deletePlaylist = useCallback(
    (playlistId: string) => {
      const target = playlistsRef.current.find((p) => p.id === playlistId);
      setPlaylists((prev) => {
        const next = deletePlaylistRecord(prev, playlistId);
        saveStoredPlaylists(next);
        return next;
      });
      setSelectedPlaylistId((prev) => (prev === playlistId ? null : prev));
      setActivePlaybackSource((prev) =>
        prev.type === 'playlist' && prev.id === playlistId
          ? { type: 'vault', label: 'Vault' }
          : prev,
      );
      if (target) {
        pushToast(`Deleted playlist "${target.name}"`, 'info');
      }
    },
    [pushToast],
  );

  const addTrackToPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      const pl = playlistsRef.current.find((p) => p.id === playlistId);
      const track = tracksRef.current.find((t) => t.id === trackId);
      if (!pl || !track) return;
      const { playlists: next, added } = addTrackToPlaylistRecord(
        playlistsRef.current,
        playlistId,
        trackId,
      );
      if (!added) {
        pushToast(`"${track.title}" is already in "${pl.name}"`, 'info');
        return;
      }
      setPlaylists(next);
      saveStoredPlaylists(next);
      pushToast(`Added "${track.title}" to "${pl.name}"`, 'success');
    },
    [pushToast],
  );

  const removeTrackFromPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      setPlaylists((prev) => {
        const next = removeTrackFromPlaylistRecord(prev, playlistId, trackId);
        saveStoredPlaylists(next);
        return next;
      });
    },
    [],
  );

  const toggleTrackInPlaylist = useCallback(
    (playlistId: string, trackId: string) => {
      const pl = playlistsRef.current.find((p) => p.id === playlistId);
      const track = tracksRef.current.find((t) => t.id === trackId);
      if (!pl || !track) return;
      const { playlists: next, present } = toggleTrackInPlaylistRecord(
        playlistsRef.current,
        playlistId,
        trackId,
      );
      setPlaylists(next);
      saveStoredPlaylists(next);
      pushToast(
        present ? `Added "${track.title}" to "${pl.name}"` : `Removed from "${pl.name}"`,
        present ? 'success' : 'info',
      );
    },
    [pushToast],
  );

  const movePlaylistTrack = useCallback(
    (playlistId: string, index: number, direction: 'up' | 'down') => {
      setPlaylists((prev) => {
        const next = reorderPlaylistTrack(prev, playlistId, index, direction);
        saveStoredPlaylists(next);
        return next;
      });
    },
    [],
  );

  const playPlaylist = useCallback(
    (playlistId: string, options?: { startTrackId?: string; shuffle?: boolean }) => {
      const pl = playlistsRef.current.find((p) => p.id === playlistId);
      if (!pl) return;
      const validIds = new Set(tracksRef.current.map((t) => t.id));
      const resolvedIds = pl.trackIds.filter((id) => validIds.has(id));
      if (resolvedIds.length === 0) {
        pushToast(`"${pl.name}" has no tracks yet`, 'info');
        return;
      }

      if (typeof options?.shuffle === 'boolean') {
        setShuffle(options.shuffle);
      }

      const startId =
        options?.startTrackId && resolvedIds.includes(options.startTrackId)
          ? options.startTrackId
          : options?.shuffle && resolvedIds.length > 1
            ? resolvedIds[Math.floor(Math.random() * resolvedIds.length)]
            : resolvedIds[0];

      selectTrack(startId, true, {
        type: 'playlist',
        id: pl.id,
        label: pl.name,
        trackIds: resolvedIds,
      });
    },
    [pushToast, selectTrack],
  );

  const queuePlaylist = useCallback(
    (playlistId: string) => {
      const pl = playlistsRef.current.find((p) => p.id === playlistId);
      if (!pl) return;
      const validIds = new Set(tracksRef.current.map((t) => t.id));
      const resolvedIds = pl.trackIds.filter((id) => validIds.has(id));
      if (resolvedIds.length === 0) return;
      setUpNextQueue((prev) => {
        const next = enqueueBatchToQueue(prev, resolvedIds);
        saveStoredUpNextQueue(next);
        return next;
      });
      pushToast(`Queued ${resolvedIds.length} tracks from "${pl.name}"`, 'success');
    },
    [pushToast],
  );

  const openPlaylistPicker = useCallback((trackId: string) => {
    setPlaylistPickerTrackId(trackId);
  }, []);

  const closePlaylistPicker = useCallback(() => {
    setPlaylistPickerTrackId(null);
  }, []);

  const playTrackNext = useCallback(
    (trackId: string) => {
      const track = tracksRef.current.find((t) => t.id === trackId);
      if (!track) return;
      setUpNextQueue((prev) => {
        const next = enqueuePlayNext(prev, trackId);
        saveStoredUpNextQueue(next);
        return next;
      });
      pushToast(`Playing next: "${track.title}"`, 'success');
    },
    [pushToast],
  );

  const addTrackToQueue = useCallback(
    (trackId: string) => {
      const track = tracksRef.current.find((t) => t.id === trackId);
      if (!track) return;
      setUpNextQueue((prev) => {
        const next = enqueueAddToQueue(prev, trackId);
        saveStoredUpNextQueue(next);
        return next;
      });
      pushToast(`Added "${track.title}" to Up Next`, 'success');
    },
    [pushToast],
  );

  const removeQueueItem = useCallback((uid: string) => {
    setUpNextQueue((prev) => {
      const next = removeQueueEntry(prev, uid);
      saveStoredUpNextQueue(next);
      return next;
    });
  }, []);

  const moveQueueItem = useCallback((index: number, direction: 'up' | 'down') => {
    setUpNextQueue((prev) => {
      const next = reorderQueueEntry(prev, index, direction);
      saveStoredUpNextQueue(next);
      return next;
    });
  }, []);

  const clearUpNextQueue = useCallback(() => {
    setUpNextQueue([]);
    saveStoredUpNextQueue([]);
    pushToast('Cleared Up Next queue', 'info');
  }, [pushToast]);

  const playQueueItemNow = useCallback(
    (uid: string) => {
      const entry = upNextQueueRef.current.find((e) => e.uid === uid);
      if (!entry) return;
      setUpNextQueue((prev) => {
        const next = removeQueueEntry(prev, uid);
        saveStoredUpNextQueue(next);
        return next;
      });
      selectTrack(entry.trackId, true);
    },
    [selectTrack],
  );

  const saveQueueAsPlaylist = useCallback(
    (name?: string): UserPlaylist | null => {
      const validIds = new Set(tracksRef.current.map((t) => t.id));
      const ids: string[] = [];
      if (currentTrackIdRef.current && validIds.has(currentTrackIdRef.current)) {
        ids.push(currentTrackIdRef.current);
      }
      for (const item of upNextQueueRef.current) {
        if (validIds.has(item.trackId) && !ids.includes(item.trackId)) {
          ids.push(item.trackId);
        }
      }
      if (ids.length === 0) return null;
      const defaultName =
        name?.trim() || `Queue Session ${new Date().toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
      return createPlaylist(defaultName, ids);
    },
    [createPlaylist],
  );

  const getSmartMixTracks = useCallback(
    (mixId: SmartMixId): StudioTrack[] => resolveSmartMixTracks(mixId, tracks, listeningStats),
    [tracks, listeningStats],
  );

  const playSmartMix = useCallback(
    (mixId: SmartMixId, options?: { startTrackId?: string; shuffle?: boolean }) => {
      const mixTracks = resolveSmartMixTracks(mixId, tracksRef.current, listeningStatsRef.current);
      if (mixTracks.length === 0) return;

      if (typeof options?.shuffle === 'boolean') {
        setShuffle(options.shuffle);
      }

      const ids = mixTracks.map((t) => t.id);
      const startId =
        options?.startTrackId && ids.includes(options.startTrackId)
          ? options.startTrackId
          : options?.shuffle && ids.length > 1
            ? ids[Math.floor(Math.random() * ids.length)]
            : ids[0];

      const labelMap: Record<SmartMixId, string> = {
        recent: 'Recently Played',
        'most-played': 'Most Played',
        favorites: 'Favorites Mix',
      };

      selectTrack(startId, true, {
        type: 'smart-mix',
        id: mixId,
        label: labelMap[mixId],
        trackIds: ids,
      });
    },
    [selectTrack],
  );

  const queueSmartMix = useCallback(
    (mixId: SmartMixId) => {
      const mixTracks = resolveSmartMixTracks(mixId, tracksRef.current, listeningStatsRef.current);
      if (mixTracks.length === 0) return;
      setUpNextQueue((prev) => {
        const next = enqueueBatchToQueue(
          prev,
          mixTracks.map((t) => t.id),
        );
        saveStoredUpNextQueue(next);
        return next;
      });
      pushToast(`Queued ${mixTracks.length} tracks from Smart Mix`, 'success');
    },
    [pushToast],
  );

  const clearListeningHistory = useCallback(() => {
    setListeningStats(EMPTY_LISTENING_STATS);
    saveStoredListeningStats(EMPTY_LISTENING_STATS);
    pushToast('Cleared listening history & play counts', 'info');
  }, [pushToast]);

  const upcomingContextTrackIds = useMemo(() => {
    const contextIds = getActiveSourceTrackIds(
      tracks,
      playlists,
      listeningStats,
      activePlaybackSource,
    );
    return buildUpcomingContextTrackIds(contextIds, currentTrackId, repeatMode, 16);
  }, [tracks, playlists, listeningStats, activePlaybackSource, currentTrackId, repeatMode]);

  // Transport controls
  const togglePlay = useCallback(() => {
    if (!currentTrackIdRef.current || tracksRef.current.length === 0) return;
    audioEngine.togglePlay();
  }, []);

  const seekTo = useCallback((seconds: number) => {
    if (!currentTrackIdRef.current) return;
    audioEngine.seek(seconds);
  }, []);

  const nudgeScratch = useCallback((deltaSec: number) => {
    if (!currentTrackIdRef.current) return;
    audioEngine.nudgeTime(deltaSec);
  }, []);

  const setVolume = useCallback((v: number) => {
    const clamped = Math.max(0, Math.min(1, v));
    setVolumeState(clamped);
    if (clamped > 0) setMuted(false);
  }, []);

  const toggleMute = useCallback(() => {
    setMuted((prev) => !prev);
  }, []);

  const toggleShuffle = useCallback(() => {
    setShuffle((prev) => !prev);
  }, []);

  const cycleRepeat = useCallback(() => {
    setRepeatMode((prev) => (prev === 'off' ? 'all' : prev === 'all' ? 'one' : 'off'));
  }, []);

  const setLoopA = useCallback((sec?: number | null) => {
    if (sec === null) {
      setLoopAState(null);
      return;
    }
    const target = typeof sec === 'number' ? sec : audioEngine.getSnapshot().currentTime;
    setLoopAState(target);
    setLoopBState((prevB) => (prevB !== null && prevB <= target + 0.25 ? null : prevB));
  }, []);

  const setLoopB = useCallback((sec?: number | null) => {
    if (sec === null) {
      setLoopBState(null);
      return;
    }
    const target = typeof sec === 'number' ? sec : audioEngine.getSnapshot().currentTime;
    setLoopAState((prevA) => {
      const safeA = prevA ?? Math.max(0, target - 4);
      if (target <= safeA + 0.25) {
        return Math.max(0, target - 2);
      }
      return safeA;
    });
    setLoopBState(target);
  }, []);

  const clearLoop = useCallback(() => {
    setLoopAState(null);
    setLoopBState(null);
  }, []);

  // DSP Controls
  const updateDsp = useCallback((patch: Partial<DspSettings>) => {
    setDsp((prev) => ({
      ...prev,
      ...patch,
      preset: patch.preset ?? 'Custom',
    }));
  }, []);

  const applyDspPreset = useCallback(
    (presetName: Exclude<DspPresetName, 'Custom'>) => {
      const next = DSP_PRESETS[presetName];
      setDsp({ ...next });
      pushToast(`FX Preset: ${presetName}`, 'info');
    },
    [pushToast],
  );

  // Notifications & Settings
  const unreadNotificationsCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications],
  );

  const markAllNotificationsRead = useCallback(() => {
    setNotifications((prev) => prev.map((n) => ({ ...n, unread: false })));
  }, []);

  const markNotificationRead = useCallback((id: string) => {
    setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, unread: false } : n)));
  }, []);

  const updateSettings = useCallback((patch: Partial<StudioSettings>) => {
    setSettings((prev) => {
      const next = { ...prev, ...patch };
      saveStoredSettings(next);
      return next;
    });
  }, []);

  const toggleTheme = useCallback(() => {
    setSettings((prev) => {
      const nextTheme: 'light' | 'black' = prev.theme === 'black' ? 'light' : 'black';
      const next = { ...prev, theme: nextTheme };
      saveStoredSettings(next);
      return next;
    });
  }, []);

  const toggleLiquidGlass = useCallback(() => {
    setSettings((prev) => {
      const next = { ...prev, liquidGlass: !prev.liquidGlass };
      saveStoredSettings(next);
      return next;
    });
  }, []);

  const setLanguage = useCallback((lang: AppLanguage) => {
    setSettings((prev) => {
      if (prev.language === lang) return prev;
      const next = { ...prev, language: lang };
      saveStoredSettings(next);
      return next;
    });
  }, []);

  const toggleLanguage = useCallback(() => {
    setSettings((prev) => {
      const nextLang: AppLanguage = prev.language === 'vi' ? 'en' : 'vi';
      const next = { ...prev, language: nextLang };
      saveStoredSettings(next);
      return next;
    });
  }, []);

  const t = useCallback(
    (key: TranslationKey) => translate(settings.language, key),
    [settings.language],
  );

  const value = useMemo<StudioContextValue>(
    () => ({
      activeTab,
      setActiveTab,

      tracks,
      filteredTracks,
      currentTrack,
      currentTrackId,
      selectTrack,
      playNext,
      playPrev,
      deleteTrack,
      toggleFavorite,
      uploadLocalFiles,

      vaultMode,
      setVaultMode,
      playlists,
      selectedPlaylistId,
      setSelectedPlaylistId,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      toggleTrackInPlaylist,
      movePlaylistTrack,
      playPlaylist,
      queuePlaylist,
      playlistPickerTrackId,
      openPlaylistPicker,
      closePlaylistPicker,

      upNextQueue,
      upcomingContextTrackIds,
      activePlaybackSource,
      queueDrawerOpen,
      setQueueDrawerOpen,
      playTrackNext,
      addTrackToQueue,
      removeQueueItem,
      moveQueueItem,
      clearUpNextQueue,
      playQueueItemNow,
      saveQueueAsPlaylist,

      listeningStats,
      getSmartMixTracks,
      playSmartMix,
      queueSmartMix,
      clearListeningHistory,

      isScanningDevice,
      scanDeviceMusic,

      trackContextMenu,
      openTrackContextMenu,
      closeTrackContextMenu,

      downloadFormat,
      setDownloadFormat,
      downloadJobs,
      startClipboardDownload,
      pasteFromClipboard,
      backendHealth,
      refreshBackend,
      isUpdatingExtractor,
      updateNativeExtractor,

      onlineSearchQuery,
      setOnlineSearchQuery,
      activeOnlineResult,
      downloadingOnlineIds,
      playOnlineTrack,
      downloadOnlineTrack,
      isOnlineTrackSaved,
      openOnlineSearch,

      canInstallPwa,
      isStandalonePwa,
      installModalOpen,
      setInstallModalOpen,
      triggerInstallPwa,

      appVersion: APP_VERSION,
      updateInfo,
      checkForUpdates,

      isPlaying,
      volume,
      setVolume,
      muted,
      toggleMute,
      shuffle,
      toggleShuffle,
      repeatMode,
      cycleRepeat,
      togglePlay,
      seekTo,
      nudgeScratch,
      loopA,
      loopB,
      setLoopA,
      setLoopB,
      clearLoop,

      visualizerMode,
      setVisualizerMode,
      deckVideoMode,
      setDeckVideoMode,
      stageModeOpen,
      setStageModeOpen,

      dsp,
      updateDsp,
      applyDspPreset,
      audioEngine,

      vaultSearch,
      setVaultSearch,
      vaultFilter,
      setVaultFilter,
      vaultSearchInputRef,

      notifications,
      unreadNotificationsCount,
      markAllNotificationsRead,
      markNotificationRead,
      settings,
      updateSettings,
      toggleTheme,
      toggleLiquidGlass,
      language: settings.language,
      setLanguage,
      toggleLanguage,
      t,
      toasts,
      pushToast,
      dismissToast,
    }),
    [
      activeTab,
      tracks,
      filteredTracks,
      currentTrack,
      currentTrackId,
      selectTrack,
      playNext,
      playPrev,
      deleteTrack,
      toggleFavorite,
      uploadLocalFiles,
      vaultMode,
      playlists,
      selectedPlaylistId,
      createPlaylist,
      renamePlaylist,
      deletePlaylist,
      addTrackToPlaylist,
      removeTrackFromPlaylist,
      toggleTrackInPlaylist,
      movePlaylistTrack,
      playPlaylist,
      queuePlaylist,
      playlistPickerTrackId,
      openPlaylistPicker,
      closePlaylistPicker,
      upNextQueue,
      upcomingContextTrackIds,
      activePlaybackSource,
      queueDrawerOpen,
      playTrackNext,
      addTrackToQueue,
      removeQueueItem,
      moveQueueItem,
      clearUpNextQueue,
      playQueueItemNow,
      saveQueueAsPlaylist,
      listeningStats,
      getSmartMixTracks,
      playSmartMix,
      queueSmartMix,
      clearListeningHistory,
      isScanningDevice,
      scanDeviceMusic,
      trackContextMenu,
      openTrackContextMenu,
      closeTrackContextMenu,
      downloadFormat,
      downloadJobs,
      startClipboardDownload,
      pasteFromClipboard,
      backendHealth,
      refreshBackend,
      isUpdatingExtractor,
      updateNativeExtractor,
      onlineSearchQuery,
      activeOnlineResult,
      downloadingOnlineIds,
      playOnlineTrack,
      downloadOnlineTrack,
      isOnlineTrackSaved,
      openOnlineSearch,
      canInstallPwa,
      isStandalonePwa,
      installModalOpen,
      triggerInstallPwa,
      updateInfo,
      checkForUpdates,
      isPlaying,
      volume,
      setVolume,
      muted,
      toggleMute,
      shuffle,
      toggleShuffle,
      repeatMode,
      cycleRepeat,
      togglePlay,
      seekTo,
      nudgeScratch,
      loopA,
      loopB,
      setLoopA,
      setLoopB,
      clearLoop,
      visualizerMode,
      deckVideoMode,
      stageModeOpen,
      dsp,
      updateDsp,
      applyDspPreset,
      vaultSearch,
      vaultFilter,
      notifications,
      unreadNotificationsCount,
      markAllNotificationsRead,
      markNotificationRead,
      settings,
      updateSettings,
      toggleTheme,
      toggleLiquidGlass,
      setLanguage,
      toggleLanguage,
      t,
      toasts,
      pushToast,
      dismissToast,
    ],
  );

  return (
    <StudioContext.Provider value={value}>
      <PlaybackProgressProvider
        hasTrack={Boolean(currentTrack)}
        fallbackDuration={currentTrack?.duration ?? 0}
      >
        {children}
      </PlaybackProgressProvider>
    </StudioContext.Provider>
  );
};

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error('useStudio must be used inside a <StudioProvider>');
  }
  return ctx;
}
