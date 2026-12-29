export type NavTab = 'deck' | 'vault' | 'downloader' | 'fx' | 'settings';

export type AppLanguage = 'en' | 'vi';

export type VisualizerMode = 'vinyl' | 'oscilloscope' | 'spectrum3d' | 'orbital';

export type TrackSourceType =
  | 'demo'
  | 'youtube'
  | 'soundcloud'
  | 'tiktok'
  | 'direct'
  | 'upload'
  | 'device'
  | 'online';

export type VaultFilter = 'All' | 'MP3s' | 'Videos' | 'Favorites';

export type MediaKind = 'audio' | 'video';

export type DownloadFormat = 'audio' | 'video';

export type VaultMode = 'tracks' | 'playlists' | 'mixes' | 'online';

export type OnlineSearchProvider = 'audius' | 'itunes';

export type OnlineSearchFilter = 'all' | 'full' | 'catalog';

export interface OnlineTrackResult {
  id: string;
  provider: OnlineSearchProvider;
  title: string;
  artist: string;
  album?: string;
  genre: string;
  duration: number;
  coverUrl: string;
  streamUrl: string;
  /** True for full-length MP3 streams (Audius); false for 30s catalog preview streams (iTunes) */
  isFullTrack: boolean;
  /** Safe query string used by Android/server yt-dlp to grab full-length 320kbps MP3 */
  fullTrackQuery?: string;
  externalUrl?: string;
  playCount?: number;
}

export type SmartMixId = 'recent' | 'most-played' | 'favorites';

export interface UserPlaylist {
  id: string;
  name: string;
  description?: string;
  trackIds: string[];
  createdAt: string;
  updatedAt: string;
}

export interface QueueEntry {
  uid: string;
  trackId: string;
}

export interface ListeningHistoryEntry {
  trackId: string;
  playedAt: string;
}

export interface ListeningStats {
  playCounts: Record<string, number>;
  lastPlayedAt: Record<string, string>;
  recentHistory: ListeningHistoryEntry[];
}

export interface PlaybackContextSource {
  type: 'vault' | 'playlist' | 'smart-mix';
  id?: string;
  label: string;
  trackIds?: string[];
}

export type RepeatMode = 'off' | 'all' | 'one';

export type DspPresetName =
  | 'Original'
  | 'Slowed + Reverb'
  | 'Club Bass'
  | 'Lo-Fi Tape'
  | 'Vocal Air'
  | 'Max Boost'
  | 'Custom';

export interface StudioTrack {
  id: string;
  title: string;
  artist: string;
  album?: string;
  genre: string;
  bpm: number | null;
  duration: number;
  coverUrl: string;
  audioUrl?: string;
  downloadUrl?: string;
  sourceType: TrackSourceType;
  sourceUrl?: string;
  sizeBytes?: number;
  favorite: boolean;
  createdAt: string;
  /** Native Android MediaStore content:// URI for Scoped Storage fallback playback */
  deviceContentUri?: string;
  /** Source folder name on device (e.g. 'Download', 'Music') */
  folder?: string;
  /** Audio or Video MIME type (e.g. 'audio/mpeg' or 'video/mp4') */
  mimeType?: string;
  /** Media kind: audio track or playable video music edit */
  mediaKind?: MediaKind;
  /** Built-in procedural demo groove preset index (0..3) when audioUrl is absent */
  demoPreset?: number;
  /** Normalized waveform peak array (0.08..1.0) for interactive scrubber */
  peaks: number[];
}

export type DownloadJobStatus = 'queued' | 'fetching' | 'converting' | 'done' | 'error';

export interface BackendTrackPayload {
  id: string;
  title: string;
  artist?: string;
  sourceUrl?: string;
  sourceType?: 'youtube' | 'soundcloud' | 'tiktok' | 'direct' | 'upload';
  filename?: string;
  mimeType?: string;
  mediaKind?: MediaKind;
  sizeBytes?: number;
  duration?: number;
  bpm?: number | null;
  coverUrl?: string | null;
  audioUrl: string;
  downloadUrl: string;
  createdAt?: string;
  favorite?: boolean;
}

export interface DownloadJob {
  id: string;
  url: string;
  format?: DownloadFormat;
  status: DownloadJobStatus;
  progress: number;
  stage: string;
  title?: string;
  artist?: string;
  thumbnail?: string;
  track?: StudioTrack;
  error?: string;
  createdAt: string;
}

export interface BackendHealth {
  ok: boolean;
  checking: boolean;
  capabilities: {
    ytDlp: boolean;
    ffmpeg: boolean;
    directAudio: boolean;
  };
  ytDlpVersion?: string | null;
  trackCount?: number;
  /** True when running on-device Android embedded yt-dlp + ffmpeg inside the APK */
  isOnDeviceNative?: boolean;
}

export interface DspSettings {
  /** Low-shelf EQ at 100Hz in dB (-12..+12) */
  low: number;
  /** Mid peaking EQ at 1kHz in dB (-12..+12) */
  mid: number;
  /** High-shelf EQ at 8kHz in dB (-12..+12) */
  high: number;
  /** Convolver Studio Reverb wet mix (0..1) */
  reverb: number;
  /** Analog tape warmth / low-pass & soft saturation (0..1) */
  warmth: number;
  /** Playback rate / vinyl pitch speed (0.55..1.45) */
  speed: number;
  /** Subtle analog vinyl crackle generator */
  vinylCrackle: boolean;
  /** Volume boost percentage (100 to 300) routed through brickwall anti-clip limiter */
  boost: number;
  /** Current preset name */
  preset: DspPresetName;
}

export interface RealtimeAudioMetrics {
  /** 128 FFT frequency magnitude bins (0..255) */
  bins: Uint8Array;
  /** 256 time-domain oscilloscope samples (0..255, center 128) */
  wave: Uint8Array;
  /** Normalized low-end energy (0..1) */
  bass: number;
  /** Normalized mid-band energy (0..1) */
  mid: number;
  /** Normalized high-band energy (0..1) */
  treble: number;
  /** Left channel stereo VU level (0..1) */
  vuLeft: number;
  /** Right channel stereo VU level (0..1) */
  vuRight: number;
}

export interface NotificationItem {
  id: string;
  title: string;
  description: string;
  time: string;
  unread: boolean;
  type: 'download' | 'upload' | 'system' | 'fx';
  trackId?: string;
}

export interface ToastMessage {
  id: string;
  text: string;
  type: 'info' | 'success' | 'warning';
}

export interface TrackContextMenuState {
  trackId: string;
  x: number;
  y: number;
}

export interface AppUpdateInfo {
  checking: boolean;
  hasUpdate: boolean;
  currentVersion: string;
  latestVersion: string;
  apkUrl: string;
  releaseUrl: string;
  releaseNotes: string;
  checkedAt: string | null;
  error?: string;
}

export interface StudioSettings {
  studioName: string;
  userName: string;
  userRole: string;
  userAvatar: string;
  ambientGlow: boolean;
  autoPasteClipboard: boolean;
  downloadQuality: '320kbps MP3 (Best)' | '256kbps MP3' | '192kbps MP3 (Fast)';
  autoPlayDownloaded: boolean;
  navExpanded: boolean;
  /** Optional companion MP3 server base URL (e.g. https://my-studio-api.example.com). Blank uses same-origin /api. */
  apiBaseUrl: string;
  /** UI color theme: Light Studio or Obsidian Black */
  theme: 'light' | 'black';
  /** Translucent refractive Liquid Glass button styling */
  liquidGlass: boolean;
  /** UI language: English ('en') or Vietnamese ('vi') */
  language: AppLanguage;
}
