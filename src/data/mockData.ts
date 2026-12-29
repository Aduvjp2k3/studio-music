import type {
  DspPresetName,
  DspSettings,
  NotificationItem,
  StudioSettings,
  StudioTrack,
  VaultFilter,
  VisualizerMode,
} from '../types/studio';

export const DEFAULT_COVER_URL = './assets/artwork-cover.webp';

export const VAULT_FILTERS: VaultFilter[] = ['All', 'MP3s', 'Videos', 'Favorites'];

export const VISUALIZER_MODES: {
  id: VisualizerMode;
  label: string;
  shortLabel: string;
}[] = [
  { id: 'vinyl', label: 'Vinyl Halo', shortLabel: 'Vinyl' },
  { id: 'oscilloscope', label: 'Oscilloscope', shortLabel: 'Scope' },
  { id: 'spectrum3d', label: '3D Spectrum', shortLabel: 'Spectrum' },
  { id: 'orbital', label: 'Orbital Synth', shortLabel: 'Orbital' },
];

export const DSP_PRESET_ORDER: Exclude<DspPresetName, 'Custom'>[] = [
  'Original',
  'Slowed + Reverb',
  'Club Bass',
  'Lo-Fi Tape',
  'Vocal Air',
  'Max Boost',
];

export const DSP_PRESETS: Record<Exclude<DspPresetName, 'Custom'>, DspSettings> = {
  Original: {
    low: 0,
    mid: 0,
    high: 0,
    reverb: 0.14,
    warmth: 0.16,
    speed: 1.0,
    vinylCrackle: false,
    boost: 100,
    preset: 'Original',
  },
  'Slowed + Reverb': {
    low: 2.5,
    mid: -1.5,
    high: -2.0,
    reverb: 0.72,
    warmth: 0.5,
    speed: 0.82,
    vinylCrackle: false,
    boost: 115,
    preset: 'Slowed + Reverb',
  },
  'Club Bass': {
    low: 7.5,
    mid: -1.0,
    high: 3.0,
    reverb: 0.18,
    warmth: 0.28,
    speed: 1.04,
    vinylCrackle: false,
    boost: 175,
    preset: 'Club Bass',
  },
  'Lo-Fi Tape': {
    low: 2.0,
    mid: 1.5,
    high: -5.5,
    reverb: 0.38,
    warmth: 0.78,
    speed: 0.94,
    vinylCrackle: true,
    boost: 110,
    preset: 'Lo-Fi Tape',
  },
  'Vocal Air': {
    low: -2.0,
    mid: 3.0,
    high: 6.0,
    reverb: 0.32,
    warmth: 0.1,
    speed: 1.0,
    vinylCrackle: false,
    boost: 120,
    preset: 'Vocal Air',
  },
  'Max Boost': {
    low: 4.0,
    mid: 1.0,
    high: 3.0,
    reverb: 0.08,
    warmth: 0.1,
    speed: 1.0,
    vinylCrackle: false,
    boost: 240,
    preset: 'Max Boost',
  },
};

/**
 * Generates deterministic, musical-looking normalized waveform peak bars (0.14..1.0)
 * for newly uploaded or downloaded tracks.
 */
export function generateWaveformPeaks(seedInput: string | number, count = 72): number[] {
  let seed = 0;
  const str = String(seedInput);
  for (let i = 0; i < str.length; i++) {
    seed = (seed * 31 + str.charCodeAt(i)) >>> 0;
  }
  if (seed === 0) seed = 1337;

  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0xffffffff;
  };

  const peaks: number[] = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const intro = Math.min(1, t * 7.5);
    const outro = Math.min(1, (1 - t) * 8.5);
    const section =
      0.58 +
      0.24 * Math.sin(t * Math.PI * 3.1 - 0.4) +
      0.16 * Math.cos(t * Math.PI * 7.4);
    const transient = 0.62 + nextRand() * 0.46;
    const raw = intro * outro * section * transient;
    const clamped = Math.min(1, Math.max(0.14, raw));
    peaks.push(Number(clamped.toFixed(3)));
  }
  return peaks;
}

/** Zero preloaded demo tracks — YOUR MUSIC starts 100% clean for the user's own music. */
export const INITIAL_DEMO_TRACKS: StudioTrack[] = [];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-your-music-ready',
    title: 'YOUR MUSIC Console Ready',
    description: 'Upload local MP3/WAV files or paste any music link via Ctrl+V to start spinning.',
    time: 'Just now',
    unread: true,
    type: 'system',
  },
  {
    id: 'notif-fx-presets',
    title: 'Hardware FX Rack Armed',
    description: 'Real-time 3-band EQ, Tape Warmth, Hall Reverb & Vinyl Speed are ready.',
    time: '2m ago',
    unread: false,
    type: 'fx',
  },
];

export const DEFAULT_SETTINGS: StudioSettings = {
  studioName: 'YOUR MUSIC',
  userName: 'Elena Brooks',
  userRole: 'Personal Music Player',
  userAvatar: './assets/manager-avatar.webp',
  ambientGlow: true,
  autoPasteClipboard: true,
  downloadQuality: '320kbps MP3 (Best)',
  autoPlayDownloaded: true,
  navExpanded: false,
  apiBaseUrl: '',
  theme: 'light',
  liquidGlass: false,
  language: 'en',
};
