import type {
  DspPresetName,
  DspSettings,
  NotificationItem,
  StudioSettings,
  StudioTrack,
  VaultFilter,
  VisualizerMode,
} from '../types/studio';

export const VAULT_FILTERS: VaultFilter[] = ['All', 'MP3s', 'Demos', 'Favorites'];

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
    preset: 'Vocal Air',
  },
};

/**
 * Generates deterministic, musical-looking normalized waveform peak bars (0.12..1.0)
 * with realistic intro, verse, chorus swells, breakdown, and outro energy envelopes.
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
    // Musical macro-dynamics envelope: intro ramp -> chorus -> dip -> final drop -> fade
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

export const INITIAL_DEMO_TRACKS: StudioTrack[] = [
  {
    id: 'demo-solar-pulse',
    title: 'Solar Pulse',
    artist: 'Jax Mercer',
    album: 'Horizon Console Vol. 1',
    genre: 'Electronic',
    bpm: 118,
    duration: 198,
    coverUrl: './assets/cover-solar-pulse.png',
    sourceType: 'demo',
    favorite: true,
    createdAt: '2025-03-28T10:15:00.000Z',
    demoPreset: 0,
    peaks: generateWaveformPeaks('demo-solar-pulse-118', 72),
  },
  {
    id: 'demo-midnight-tape',
    title: 'Midnight Tape 04',
    artist: 'Kairo West',
    album: 'Dusty SP-404 Vault',
    genre: 'Hip Hop',
    bpm: 92,
    duration: 168,
    coverUrl: './assets/cover-midnight-dub.png',
    sourceType: 'demo',
    favorite: true,
    createdAt: '2025-03-27T21:40:00.000Z',
    demoPreset: 1,
    peaks: generateWaveformPeaks('demo-midnight-tape-92', 72),
  },
  {
    id: 'demo-velvet-drift',
    title: 'Velvet Drift',
    artist: 'Luna Vale',
    album: 'Afterglow Sessions',
    genre: 'R&B',
    bpm: 104,
    duration: 212,
    coverUrl: './assets/cover-velvet-tape.png',
    sourceType: 'demo',
    favorite: false,
    createdAt: '2025-03-26T16:20:00.000Z',
    demoPreset: 2,
    peaks: generateWaveformPeaks('demo-velvet-drift-104', 72),
  },
  {
    id: 'demo-chrome-echo',
    title: 'Chrome Echo',
    artist: 'Riff Stanton',
    album: 'Berlin Analog Club',
    genre: 'House',
    bpm: 126,
    duration: 184,
    coverUrl: './assets/cover-chrome-echo.png',
    sourceType: 'demo',
    favorite: false,
    createdAt: '2025-03-25T14:05:00.000Z',
    demoPreset: 3,
    peaks: generateWaveformPeaks('demo-chrome-echo-126', 72),
  },
];

export const INITIAL_NOTIFICATIONS: NotificationItem[] = [
  {
    id: 'notif-studio-ready',
    title: 'YOUR MUSIC DSP Console Ready',
    description: '4 built-in demo masters loaded. Paste any audio or YouTube link via Ctrl+V.',
    time: 'Just now',
    unread: true,
    type: 'system',
    trackId: 'demo-solar-pulse',
  },
  {
    id: 'notif-fx-presets',
    title: 'Hardware FX Rack Armed',
    description: 'Real-time 3-band EQ, Tape Warmth, Studio Reverb & Vinyl Speed active.',
    time: '2m ago',
    unread: false,
    type: 'fx',
  },
];

export const DEFAULT_SETTINGS: StudioSettings = {
  studioName: 'YOUR MUSIC',
  userName: 'Elena Brooks',
  userRole: 'Personal Music Player',
  userAvatar: './assets/manager-avatar.png',
  ambientGlow: true,
  autoPasteClipboard: true,
  downloadQuality: '320kbps MP3 (Best)',
  autoPlayDownloaded: true,
  navExpanded: false,
  apiBaseUrl: '',
};
