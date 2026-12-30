import type { DspSettings, RealtimeAudioMetrics, StudioTrack } from '../types/studio';
import { DSP_PRESETS } from '../data/mockData';
import {
  getUiTickIntervalMs,
  getWaveShaperOversample,
  selectMediaElementKind,
  shouldAutoResumeBackgroundPause,
  shouldBypassReverbConvolver,
  shouldResumeAudioContextOnStateChange,
} from './backgroundPlaybackGuard';

/**
 * STUDIO Real-Time Web Audio DSP Engine
 * -------------------------------------------------------------------------
 * Supports BOTH:
 * 1) Real streamed / uploaded audio URLs (/api/tracks/:id/stream or blob URLs)
 *    via HTMLAudioElement (crossOrigin="anonymous") -> MediaElementAudioSourceNode
 * 2) 4 rich, distinct procedural studio demo masters routed through the EXACT
 *    same real-time DSP rack so EQ, Tape Warmth, Studio Reverb, Vinyl Crackle,
 *    Playback Speed, A-B Loop, Scratch Nudge, and 60fps FFT visualizers work
 *    identically on both real MP3s and built-in masters!
 */

export interface AudioEngineStateSnapshot {
  trackId: string | null;
  isPlaying: boolean;
  currentTime: number;
  duration: number;
}

type StateListener = (snapshot: AudioEngineStateSnapshot) => void;
type EndedListener = () => void;
type MediaErrorListener = (trackId: string) => void;

interface DemoGroovePreset {
  bpm: number;
  chords: number[][];
  bass: number[];
  arp: number[];
  swing: number;
  padType: OscillatorType;
  fourOnFloor: boolean;
}

const DEMO_PRESETS: DemoGroovePreset[] = [
  // 0: Solar Pulse — 118 BPM punchy analog indie-electronic (Fm9 -> Dbmaj9 -> Eb6 -> Cm9)
  {
    bpm: 118,
    chords: [
      [53, 56, 60, 63, 67],
      [49, 53, 56, 60, 63],
      [51, 55, 58, 60, 63],
      [48, 51, 55, 58, 62],
    ],
    bass: [41, 37, 39, 36],
    arp: [65, 68, 72, 75, 72, 68, 70, 67],
    swing: 0.02,
    padType: 'triangle',
    fourOnFloor: false,
  },
  // 1: Midnight Tape 04 — 92 BPM warm dusty boom-bap lo-fi hip hop (Cm9 -> Abmaj9 -> Fm9 -> G7)
  {
    bpm: 92,
    chords: [
      [48, 51, 55, 58, 62],
      [44, 48, 51, 55, 58],
      [41, 44, 48, 51, 55],
      [43, 47, 50, 53, 56],
    ],
    bass: [36, 44, 41, 43],
    arp: [60, 63, 67, 70, 67, 63, 62, 58],
    swing: 0.06,
    padType: 'triangle',
    fourOnFloor: false,
  },
  // 2: Velvet Drift — 104 BPM lush neo-soul / R&B Rhodes (Am9 -> Fmaj9 -> Dm9 -> E7sus4)
  {
    bpm: 104,
    chords: [
      [57, 60, 64, 67, 71],
      [53, 57, 60, 64, 67],
      [50, 53, 57, 60, 64],
      [52, 57, 59, 62, 64],
    ],
    bass: [45, 41, 38, 40],
    arp: [69, 72, 76, 79, 76, 72, 74, 71],
    swing: 0.035,
    padType: 'sine',
    fourOnFloor: false,
  },
  // 3: Chrome Echo — 126 BPM sleek Berlin melodic house (Em9 -> Cmaj9 -> Gmaj7 -> Bm7)
  {
    bpm: 126,
    chords: [
      [52, 55, 59, 62, 66],
      [48, 52, 55, 59, 62],
      [55, 59, 62, 66, 69],
      [47, 50, 54, 57, 62],
    ],
    bass: [40, 36, 43, 35],
    arp: [64, 67, 71, 74, 76, 74, 71, 67],
    swing: 0.01,
    padType: 'sawtooth',
    fourOnFloor: true,
  },
];

function midiToFreq(midi: number): number {
  return 440 * Math.pow(2, (midi - 69) / 12);
}

function createTapeWaveShaperCurve(warmth: number): Float32Array<ArrayBuffer> {
  const samples = 1024;
  const curve = new Float32Array(new ArrayBuffer(samples * 4));
  const drive = 1 + Math.max(0, Math.min(1, warmth)) * 4.2;
  const norm = Math.tanh(drive);
  for (let i = 0; i < samples; i++) {
    const x = (i * 2) / (samples - 1) - 1;
    curve[i] = Math.tanh(x * drive) / norm;
  }
  return curve;
}

function createStudioReverbImpulse(
  ctx: AudioContext,
  durationSec = 2.4,
  decay = 2.6,
): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * durationSec);
  const impulse = ctx.createBuffer(2, length, rate);

  for (let ch = 0; ch < 2; ch++) {
    const data = impulse.getChannelData(ch);
    let lp = 0;
    for (let i = 0; i < length; i++) {
      const env = Math.pow(1 - i / length, decay);
      const white = Math.random() * 2 - 1;
      // Gentle warm damping filter on reverb tail
      lp = lp * 0.72 + white * 0.28;
      // Subtle early reflections
      const early = i < rate * 0.055 && i % Math.floor(rate * 0.013) < 4 ? 1.45 : 1;
      data[i] = lp * env * early * 0.65;
    }
  }
  return impulse;
}

function createVinylCrackleBuffer(ctx: AudioContext, seconds = 3.0): AudioBuffer {
  const rate = ctx.sampleRate;
  const length = Math.floor(rate * seconds);
  const buffer = ctx.createBuffer(1, length, rate);
  const data = buffer.getChannelData(0);

  let pink = 0;
  for (let i = 0; i < length; i++) {
    const w = Math.random() * 2 - 1;
    pink = pink * 0.92 + w * 0.08;
    let pop = 0;
    if (Math.random() < 0.00075) {
      pop = (Math.random() * 2 - 1) * (0.45 + Math.random() * 0.55);
    }
    data[i] = pink * 0.14 + pop;
  }
  return buffer;
}

class StudioDspAudioEngine {
  private ctx: AudioContext | null = null;
  private inputBus: GainNode | null = null;
  private lowFilter: BiquadFilterNode | null = null;
  private midFilter: BiquadFilterNode | null = null;
  private highFilter: BiquadFilterNode | null = null;
  private warmthFilter: BiquadFilterNode | null = null;
  private tapeShaper: WaveShaperNode | null = null;
  private dryGain: GainNode | null = null;
  private wetGain: GainNode | null = null;
  private convolver: ConvolverNode | null = null;
  private crackleGain: GainNode | null = null;
  private crackleSource: AudioBufferSourceNode | null = null;
  private boostGain: GainNode | null = null;
  private masterGain: GainNode | null = null;
  private analyser: AnalyserNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private noiseBuffer: AudioBuffer | null = null;

  // Dedicated HTMLAudioElement for ALL audio tracks (MP3/WAV/M4A/online streams) so Android
  // WebView & mobile browsers NEVER apply background-<video> auto-pause on app switch/multitasking,
  // plus a separate HTMLVideoElement exclusively for playable video music edits (MP4/WebM/MOV) —
  // both routed into the exact same real-time Web Audio DSP chain!
  private audioEl: HTMLAudioElement | null = null;
  private videoEl: HTMLVideoElement | null = null;
  private activeMediaKind: 'audio' | 'video' = 'audio';
  private videoParkingHost: HTMLDivElement | null = null;
  private activeVideoContainer: HTMLElement | null = null;
  private audioSourceNode: MediaElementAudioSourceNode | null = null;
  private videoSourceNode: MediaElementAudioSourceNode | null = null;
  private currentAudioSrc: string | null = null;
  private currentVideoSrc: string | null = null;

  // Background multitasking resilience state
  private intentionalPause = false;
  private lastBackgroundTransitionMs = 0;
  private bgResumeRetries = 0;
  private bgGuardTimers: number[] = [];
  private lifecycleGuardsBound = false;
  private appBackgrounded = false;
  private convolverConnected = false;
  private lastShaperWarmthKey = -1;

  // Playback state
  private mode: 'demo' | 'media' = 'demo';
  private trackId: string | null = null;
  private demoPresetIdx = 0;
  private isPlaying = false;
  private currentTime = 0;
  private duration = 198;
  private volume = 0.85;
  private muted = false;
  private dsp: DspSettings = { ...DSP_PRESETS.Original };
  private loopA: number | null = null;
  private loopB: number | null = null;

  // Demo scheduler state
  private stepIndex = 0;
  private nextStepTime = 0;
  private lastTickMs = 0;
  private schedulerTimer: number | null = null;
  private uiTimer: number | null = null;

  // Pre-allocated 60fps metrics buffers (ZERO GC per frame)
  private bins = new Uint8Array(128);
  private wave = new Uint8Array(256);
  private leftBuf = new Uint8Array(64);
  private rightBuf = new Uint8Array(64);
  private smoothBass = 0;
  private smoothMid = 0;
  private smoothTreble = 0;
  private smoothVuL = 0;
  private smoothVuR = 0;

  private stateListeners = new Set<StateListener>();
  private endedListeners = new Set<EndedListener>();
  private mediaErrorListeners = new Set<MediaErrorListener>();

  constructor() {
    this.wave.fill(128);
    this.bindBackgroundLifecycleGuards();
  }

  private getActiveMediaElement(): HTMLMediaElement | null {
    if (this.activeMediaKind === 'video') {
      return this.videoEl;
    }
    return this.audioEl;
  }

  private clearBackgroundGuardTimers(): void {
    for (const id of this.bgGuardTimers) {
      window.clearTimeout(id);
    }
    this.bgGuardTimers = [];
  }

  private keepPlaybackAliveInBackground(): void {
    if (!this.isPlaying || this.intentionalPause) return;

    if (
      this.ctx &&
      shouldResumeAudioContextOnStateChange({
        isPlaying: this.isPlaying,
        intentionalPause: this.intentionalPause,
        contextState: this.ctx.state,
      })
    ) {
      void this.ctx.resume().catch(() => {});
    }

    if (this.mode === 'media') {
      const el = this.getActiveMediaElement();
      if (el && el.paused && !el.ended) {
        void el.play().catch(() => {});
      }
    }
  }

  private bindBackgroundLifecycleGuards(): void {
    if (this.lifecycleGuardsBound) return;
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    this.lifecycleGuardsBound = true;

    const onBackgroundShift = () => {
      this.lastBackgroundTransitionMs = Date.now();
      this.bgResumeRetries = 0;
      if (!this.isPlaying || this.intentionalPause) return;

      this.keepPlaybackAliveInBackground();
      this.clearBackgroundGuardTimers();
      this.bgGuardTimers.push(
        window.setTimeout(() => this.keepPlaybackAliveInBackground(), 120),
        window.setTimeout(() => this.keepPlaybackAliveInBackground(), 450),
      );
    };

    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        if (!this.appBackgrounded) {
          this.appBackgrounded = true;
          if (this.isPlaying) this.startUiTimer();
        }
        onBackgroundShift();
      } else {
        if (this.appBackgrounded) {
          this.appBackgrounded = false;
          if (this.isPlaying) this.startUiTimer();
        }
        if (this.isPlaying && !this.intentionalPause) {
          this.bgResumeRetries = 0;
          this.keepPlaybackAliveInBackground();
        }
      }
    });

    window.addEventListener('yourmusic:appbackground', (evt: Event) => {
      const detail = (evt as CustomEvent<{ backgrounded?: boolean }>).detail;
      const nextBg = Boolean(detail?.backgrounded);
      if (this.appBackgrounded !== nextBg) {
        this.appBackgrounded = nextBg;
        if (this.isPlaying) this.startUiTimer();
      }
      if (nextBg) {
        onBackgroundShift();
      } else if (this.isPlaying && !this.intentionalPause) {
        this.bgResumeRetries = 0;
        this.keepPlaybackAliveInBackground();
      }
    });

    window.addEventListener('blur', () => {
      onBackgroundShift();
    });

    window.addEventListener('pagehide', () => {
      onBackgroundShift();
    });
  }

  private attachMediaElementEvents(el: HTMLMediaElement, kind: 'audio' | 'video'): void {
    // Allow pitch shifting when speed changes (for authentic Slowed + Reverb!)
    const pitchEl = el as HTMLMediaElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    pitchEl.preservesPitch = false;
    pitchEl.mozPreservesPitch = false;
    pitchEl.webkitPreservesPitch = false;

    el.addEventListener('loadedmetadata', () => {
      if (this.mode !== 'media' || this.activeMediaKind !== kind) return;
      if (Number.isFinite(el.duration) && el.duration > 0) {
        this.duration = el.duration;
        this.emitState();
      }
    });

    el.addEventListener('ended', () => {
      if (this.mode !== 'media' || this.activeMediaKind !== kind) return;
      this.isPlaying = false;
      this.stopLoops();
      this.applyCrackleGain();
      this.emitState();
      this.fireEnded();
    });

    el.addEventListener('pause', () => {
      if (this.mode !== 'media' || this.activeMediaKind !== kind) return;
      if (!this.isPlaying || this.intentionalPause || el.ended) return;

      const isHidden = typeof document !== 'undefined' && document.hidden;
      const nowMs = Date.now();
      if (
        shouldAutoResumeBackgroundPause({
          isPlaying: this.isPlaying,
          intentionalPause: this.intentionalPause,
          elementEnded: el.ended,
          isDocumentHidden: isHidden,
          nowMs,
          lastBackgroundTransitionMs: this.lastBackgroundTransitionMs,
          retryCount: this.bgResumeRetries,
        })
      ) {
        this.bgResumeRetries += 1;
        const delayMs = this.bgResumeRetries === 1 ? 0 : 90;
        const resume = () => {
          if (!this.isPlaying || this.intentionalPause || el.ended) return;
          if (this.ctx && this.ctx.state !== 'running') {
            void this.ctx.resume().catch(() => {});
          }
          void el.play().catch(() => {});
        };
        if (delayMs === 0) {
          resume();
        } else {
          window.setTimeout(resume, delayMs);
        }
      }
    });

    el.addEventListener('error', () => {
      if (this.mode !== 'media' || this.activeMediaKind !== kind || !this.trackId) return;
      const failedId = this.trackId;
      this.mediaErrorListeners.forEach((fn) => fn(failedId));
    });
  }

  private ensureParkingHost(): HTMLDivElement | null {
    if (typeof document === 'undefined' || !document.body) return null;
    if (!this.videoParkingHost) {
      const host = document.createElement('div');
      host.setAttribute('data-your-music-media-host', 'true');
      host.setAttribute('aria-hidden', 'true');
      host.style.position = 'fixed';
      host.style.width = '1px';
      host.style.height = '1px';
      host.style.opacity = '0';
      host.style.pointerEvents = 'none';
      host.style.overflow = 'hidden';
      host.style.left = '-9999px';
      host.style.top = '-9999px';
      document.body.appendChild(host);
      this.videoParkingHost = host;
    }
    return this.videoParkingHost;
  }

  private ensureAudioElement(): HTMLAudioElement | null {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null;
    if (!this.audioEl) {
      const el = document.createElement('audio');
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.controls = false;
      el.disableRemotePlayback = false;
      this.attachMediaElementEvents(el, 'audio');

      const parking = this.ensureParkingHost();
      if (parking) {
        parking.appendChild(el);
      }

      this.audioEl = el;
      if (this.ctx && this.inputBus && !this.audioSourceNode) {
        this.audioSourceNode = this.ctx.createMediaElementSource(el);
        this.audioSourceNode.connect(this.inputBus);
      }
    }
    return this.audioEl;
  }

  private ensureVideoElement(): HTMLVideoElement | null {
    if (typeof window === 'undefined' || typeof document === 'undefined') return null;
    if (!this.videoEl) {
      const el = document.createElement('video');
      el.crossOrigin = 'anonymous';
      el.preload = 'auto';
      el.playsInline = true;
      el.setAttribute('playsinline', '');
      el.setAttribute('webkit-playsinline', '');
      el.controls = false;
      el.disableRemotePlayback = false;
      el.style.width = '100%';
      el.style.height = '100%';
      el.style.display = 'block';
      this.attachMediaElementEvents(el, 'video');

      const parking = this.ensureParkingHost();
      if (parking) {
        parking.appendChild(el);
      }

      this.videoEl = el;
      if (this.ctx && this.inputBus && !this.videoSourceNode) {
        this.videoSourceNode = this.ctx.createMediaElementSource(el);
        this.videoSourceNode.connect(this.inputBus);
      }
    }
    return this.videoEl;
  }

  public getMediaElement(): HTMLVideoElement | null {
    return this.ensureVideoElement();
  }

  /**
   * Reparents the live HTMLVideoElement into a visible Deck or Cinema Stage viewport
   * without interrupting audio/video playback or Web Audio DSP processing.
   */
  public attachVideoContainer(
    container: HTMLElement | null,
    objectFit: 'contain' | 'cover' = 'contain',
  ): void {
    const el = this.ensureVideoElement();
    if (!el) return;

    const wasPlaying = this.isPlaying && this.activeMediaKind === 'video' && !el.paused;

    if (container) {
      this.activeVideoContainer = container;
      el.style.objectFit = objectFit;
      el.style.width = '100%';
      el.style.height = '100%';
      if (el.parentElement !== container) {
        container.appendChild(el);
      }
    } else if (!this.activeVideoContainer || !this.activeVideoContainer.isConnected) {
      this.activeVideoContainer = null;
      const parking = this.ensureParkingHost();
      if (parking && el.parentElement !== parking) {
        parking.appendChild(el);
      }
    }

    if (wasPlaying && el.paused) {
      void el.play().catch(() => {});
    }
  }

  public detachVideoContainer(container: HTMLElement | null): void {
    if (!container || this.activeVideoContainer !== container) return;
    this.activeVideoContainer = null;
    const el = this.videoEl;
    if (!el) return;
    const wasPlaying = this.isPlaying && this.activeMediaKind === 'video' && !el.paused;
    const parking = this.ensureParkingHost();
    if (parking && el.parentElement !== parking) {
      parking.appendChild(el);
    }
    if (wasPlaying && el.paused) {
      void el.play().catch(() => {});
    }
  }

  private ensureContext(): boolean {
    if (typeof window === 'undefined') return false;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return false;

      if (!this.ctx) {
        // Request 'playback' latencyHint so Android AAudio/OpenSL allocates a generous
        // glitch-free output buffer that survives 120Hz multitasking/app-switch CPU spikes.
        let ctx: AudioContext;
        try {
          ctx = new AudioCtx({ latencyHint: 'playback' });
        } catch {
          ctx = new AudioCtx();
        }
        this.ctx = ctx;

        this.inputBus = ctx.createGain();
        this.inputBus.gain.value = 0.92;

        // 3-band mastering EQ
        this.lowFilter = ctx.createBiquadFilter();
        this.lowFilter.type = 'lowshelf';
        this.lowFilter.frequency.value = 100;

        this.midFilter = ctx.createBiquadFilter();
        this.midFilter.type = 'peaking';
        this.midFilter.frequency.value = 1000;
        this.midFilter.Q.value = 1.05;

        this.highFilter = ctx.createBiquadFilter();
        this.highFilter.type = 'highshelf';
        this.highFilter.frequency.value = 8000;

        // Analog Warmth Lowpass + Soft Tape Saturation
        this.warmthFilter = ctx.createBiquadFilter();
        this.warmthFilter.type = 'lowpass';
        this.warmthFilter.Q.value = 0.65;

        this.tapeShaper = ctx.createWaveShaper();
        this.tapeShaper.oversample = getWaveShaperOversample(this.dsp.warmth);

        // Dry / Convolver Studio Reverb parallel bus (convolver wired on demand in applyDspToNodes)
        this.dryGain = ctx.createGain();
        this.wetGain = ctx.createGain();
        this.convolver = ctx.createConvolver();
        this.convolver.buffer = createStudioReverbImpulse(ctx, 2.4, 2.65);
        this.convolverConnected = false;

        // Volume Boost stage (100%..300%) -> Brickwall anti-clip limiter -> Master Gain
        this.boostGain = ctx.createGain();
        this.boostGain.gain.value = 1.0;

        const compressor = ctx.createDynamicsCompressor();
        compressor.threshold.value = -2;
        compressor.knee.value = 6;
        compressor.ratio.value = 12;
        compressor.attack.value = 0.003;
        compressor.release.value = 0.15;

        this.masterGain = ctx.createGain();

        // Master AnalyserNode (fftSize=256 -> 128 bins + 256 waveform samples)
        this.analyser = ctx.createAnalyser();
        this.analyser.fftSize = 256;
        this.analyser.smoothingTimeConstant = 0.78;

        // Stereo L/R split analysers for true stereo VU meters
        const splitter = ctx.createChannelSplitter(2);
        this.analyserL = ctx.createAnalyser();
        this.analyserL.fftSize = 128;
        this.analyserL.smoothingTimeConstant = 0.72;

        this.analyserR = ctx.createAnalyser();
        this.analyserR.fftSize = 128;
        this.analyserR.smoothingTimeConstant = 0.72;

        // Wire the full DSP chain
        this.inputBus.connect(this.lowFilter);
        this.lowFilter.connect(this.midFilter);
        this.midFilter.connect(this.highFilter);
        this.highFilter.connect(this.warmthFilter);
        this.warmthFilter.connect(this.tapeShaper);

        this.tapeShaper.connect(this.dryGain);
        this.dryGain.connect(this.boostGain);
        this.wetGain.connect(this.boostGain);

        // Vinyl crackle loop routed gently into master bus
        const crackleFilter = ctx.createBiquadFilter();
        crackleFilter.type = 'bandpass';
        crackleFilter.frequency.value = 2600;
        crackleFilter.Q.value = 0.6;

        this.crackleGain = ctx.createGain();
        this.crackleGain.gain.value = 0;

        this.crackleSource = ctx.createBufferSource();
        this.crackleSource.buffer = createVinylCrackleBuffer(ctx, 3.0);
        this.crackleSource.loop = true;
        this.crackleSource.connect(crackleFilter);
        crackleFilter.connect(this.crackleGain);
        this.crackleGain.connect(this.boostGain);
        this.crackleSource.start();

        this.boostGain.connect(compressor);
        compressor.connect(this.masterGain);
        this.masterGain.connect(this.analyser);
        this.analyser.connect(ctx.destination);

        this.masterGain.connect(splitter);
        splitter.connect(this.analyserL, 0);
        splitter.connect(this.analyserR, 1);

        // Pre-build short noise buffer for synth snares & hats
        const nLen = Math.floor(ctx.sampleRate * 0.25);
        this.noiseBuffer = ctx.createBuffer(1, nLen, ctx.sampleRate);
        const nData = this.noiseBuffer.getChannelData(0);
        for (let i = 0; i < nLen; i++) {
          nData[i] = Math.random() * 2 - 1;
        }

        // Auto-resume AudioContext if Android WebView / mobile OS suspends it on app switch
        ctx.addEventListener('statechange', () => {
          if (
            shouldResumeAudioContextOnStateChange({
              isPlaying: this.isPlaying,
              intentionalPause: this.intentionalPause,
              contextState: ctx.state,
            })
          ) {
            void ctx.resume().catch(() => {});
          }
        });

        // Attach HTMLAudioElement (and any existing HTMLVideoElement) into inputBus once
        const audioEl = this.ensureAudioElement();
        if (audioEl && !this.audioSourceNode) {
          this.audioSourceNode = ctx.createMediaElementSource(audioEl);
          this.audioSourceNode.connect(this.inputBus);
        }
        if (this.videoEl && !this.videoSourceNode) {
          this.videoSourceNode = ctx.createMediaElementSource(this.videoEl);
          this.videoSourceNode.connect(this.inputBus);
        }

        this.applyDspToNodes();
        this.applyMasterVolume();
      }

      if (this.ctx.state !== 'running') {
        void this.ctx.resume().catch(() => {});
      }
      return true;
    } catch {
      return false;
    }
  }

  private applyMasterVolume(): void {
    if (!this.masterGain || !this.ctx) return;
    const target = this.muted ? 0 : Math.max(0, Math.min(1, this.volume)) * 0.88;
    this.masterGain.gain.setTargetAtTime(target, this.ctx.currentTime, 0.02);
  }

  private applyCrackleGain(): void {
    if (!this.crackleGain || !this.ctx) return;
    const active = this.isPlaying && this.dsp.vinylCrackle;
    this.crackleGain.gain.setTargetAtTime(active ? 0.085 : 0, this.ctx.currentTime, 0.06);
  }

  private applyDspToNodes(): void {
    const rate = Math.max(0.55, Math.min(1.45, this.dsp.speed));
    if (this.audioEl) {
      this.audioEl.playbackRate = rate;
    }
    if (this.videoEl) {
      this.videoEl.playbackRate = rate;
    }

    if (!this.ctx) return;
    const now = this.ctx.currentTime;

    if (this.lowFilter) {
      this.lowFilter.gain.setTargetAtTime(this.dsp.low, now, 0.025);
    }
    if (this.midFilter) {
      this.midFilter.gain.setTargetAtTime(this.dsp.mid, now, 0.025);
    }
    if (this.highFilter) {
      this.highFilter.gain.setTargetAtTime(this.dsp.high, now, 0.025);
    }
    const w = Math.max(0, Math.min(1, this.dsp.warmth));
    if (this.warmthFilter) {
      // Exponential sweep: 20kHz (crisp) -> 2.4kHz (warm vintage tape)
      const cutoff = 20000 * Math.pow(2400 / 20000, w);
      this.warmthFilter.frequency.setTargetAtTime(cutoff, now, 0.03);
    }
    if (this.tapeShaper) {
      const warmthKey = Math.round(w * 100);
      if (warmthKey !== this.lastShaperWarmthKey) {
        this.tapeShaper.curve = createTapeWaveShaperCurve(w);
        this.lastShaperWarmthKey = warmthKey;
      }
      this.tapeShaper.oversample = getWaveShaperOversample(w);
    }
    if (this.dryGain && this.wetGain) {
      const r = Math.max(0, Math.min(1, this.dsp.reverb));
      const bypassReverb = shouldBypassReverbConvolver(r);
      if (this.tapeShaper && this.convolver) {
        if (bypassReverb && this.convolverConnected) {
          try {
            this.tapeShaper.disconnect(this.convolver);
            this.convolver.disconnect(this.wetGain);
          } catch {
            // Ignore disconnect errors if node already detached
          }
          this.convolverConnected = false;
        } else if (!bypassReverb && !this.convolverConnected) {
          this.tapeShaper.connect(this.convolver);
          this.convolver.connect(this.wetGain);
          this.convolverConnected = true;
        }
      }
      this.dryGain.gain.setTargetAtTime(bypassReverb ? 1 : 1 - r * 0.42, now, 0.03);
      this.wetGain.gain.setTargetAtTime(bypassReverb ? 0 : r * 0.92, now, 0.03);
    }
    if (this.boostGain) {
      const boostFactor = Math.max(1.0, Math.min(3.0, (this.dsp.boost || 100) / 100));
      this.boostGain.gain.setTargetAtTime(boostFactor, now, 0.025);
    }
    this.applyCrackleGain();
  }

  // -------------------- Procedural Demo Synth Voices --------------------

  private triggerKick(time: number, accent = 1): void {
    if (!this.ctx || !this.inputBus) return;
    const speedScale = Math.max(0.65, Math.min(1.3, this.dsp.speed));
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(148 * speedScale, time);
    osc.frequency.exponentialRampToValueAtTime(42 * speedScale, time + 0.095);

    gain.gain.setValueAtTime(0.76 * accent, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + 0.25);

    osc.connect(gain);
    gain.connect(this.inputBus);
    osc.start(time);
    osc.stop(time + 0.26);
  }

  private triggerSnare(time: number, accent = 1): void {
    if (!this.ctx || !this.inputBus || !this.noiseBuffer) return;
    const speedScale = Math.max(0.7, Math.min(1.3, this.dsp.speed));

    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const filter = this.ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(1950 * speedScale, time);
    filter.Q.value = 1.05;

    const nGain = this.ctx.createGain();
    nGain.gain.setValueAtTime(0.32 * accent, time);
    nGain.gain.exponentialRampToValueAtTime(0.001, time + 0.14);

    noise.connect(filter);
    filter.connect(nGain);
    nGain.connect(this.inputBus);
    noise.start(time);
    noise.stop(time + 0.15);

    const body = this.ctx.createOscillator();
    const bGain = this.ctx.createGain();
    body.type = 'triangle';
    body.frequency.setValueAtTime(195 * speedScale, time);
    body.frequency.exponentialRampToValueAtTime(112 * speedScale, time + 0.06);
    bGain.gain.setValueAtTime(0.24 * accent, time);
    bGain.gain.exponentialRampToValueAtTime(0.001, time + 0.095);

    body.connect(bGain);
    bGain.connect(this.inputBus);
    body.start(time);
    body.stop(time + 0.1);
  }

  private triggerHat(time: number, open = false): void {
    if (!this.ctx || !this.inputBus || !this.noiseBuffer) return;
    const noise = this.ctx.createBufferSource();
    noise.buffer = this.noiseBuffer;

    const hp = this.ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.setValueAtTime(7400, time);

    const gain = this.ctx.createGain();
    const dur = open ? 0.13 : 0.042;
    gain.gain.setValueAtTime(open ? 0.12 : 0.075, time);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    noise.connect(hp);
    hp.connect(gain);
    gain.connect(this.inputBus);
    noise.start(time);
    noise.stop(time + dur + 0.01);
  }

  private triggerBass(time: number, midi: number, dur: number): void {
    if (!this.ctx || !this.inputBus) return;
    const osc = this.ctx.createOscillator();
    const lp = this.ctx.createBiquadFilter();
    const gain = this.ctx.createGain();

    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(midiToFreq(midi) * this.dsp.speed, time);

    lp.type = 'lowpass';
    lp.frequency.setValueAtTime(340, time);
    lp.frequency.exponentialRampToValueAtTime(130, time + dur);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.34, time + 0.014);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(lp);
    lp.connect(gain);
    gain.connect(this.inputBus);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private triggerChord(
    time: number,
    notes: number[],
    dur: number,
    oscType: OscillatorType,
  ): void {
    if (!this.ctx || !this.inputBus) return;
    const filter = this.ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(oscType === 'sawtooth' ? 1450 : 2100, time);
    filter.frequency.exponentialRampToValueAtTime(720, time + dur);

    const chordGain = this.ctx.createGain();
    chordGain.gain.setValueAtTime(0.001, time);
    chordGain.gain.linearRampToValueAtTime(
      (oscType === 'sawtooth' ? 0.12 : 0.19) / Math.max(notes.length * 0.45, 1),
      time + 0.028,
    );
    chordGain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    filter.connect(chordGain);
    chordGain.connect(this.inputBus);

    notes.forEach((midi, idx) => {
      if (!this.ctx) return;
      const osc = this.ctx.createOscillator();
      osc.type = oscType;
      osc.frequency.setValueAtTime(midiToFreq(midi) * this.dsp.speed, time);
      osc.detune.setValueAtTime((idx - 2) * 4.2, time);
      osc.connect(filter);
      osc.start(time);
      osc.stop(time + dur + 0.04);
    });
  }

  private triggerPluck(time: number, midi: number, dur: number): void {
    if (!this.ctx || !this.inputBus) return;
    const osc = this.ctx.createOscillator();
    const gain = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(midiToFreq(midi) * this.dsp.speed, time);

    gain.gain.setValueAtTime(0.001, time);
    gain.gain.linearRampToValueAtTime(0.095, time + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.001, time + dur);

    osc.connect(gain);
    gain.connect(this.inputBus);
    osc.start(time);
    osc.stop(time + dur + 0.02);
  }

  private scheduleDemoStep(step: number, time: number): void {
    const preset = DEMO_PRESETS[this.demoPresetIdx % DEMO_PRESETS.length];
    const effectiveBpm = preset.bpm * Math.max(0.55, Math.min(1.45, this.dsp.speed));
    const sixteenth = 60 / effectiveBpm / 4;
    const stepInBar = step % 16;
    const barIdx = Math.floor(step / 16) % preset.chords.length;
    const t = stepInBar % 2 === 1 ? time + sixteenth * preset.swing : time;

    // Kick
    if (preset.fourOnFloor) {
      if (stepInBar % 4 === 0) this.triggerKick(t, stepInBar === 0 ? 1 : 0.9);
    } else if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10) {
      this.triggerKick(t, stepInBar === 0 ? 1 : 0.84);
    }

    // Snare / Clap
    if (stepInBar === 4 || stepInBar === 12) {
      this.triggerSnare(t, 1);
    } else if (!preset.fourOnFloor && stepInBar === 15) {
      this.triggerSnare(t, 0.34);
    }

    // Hi-hats
    if (preset.fourOnFloor) {
      if (stepInBar % 4 === 2) this.triggerHat(t, true);
      else if (stepInBar % 2 === 1) this.triggerHat(t, false);
    } else if (stepInBar % 2 === 0) {
      this.triggerHat(t, stepInBar === 14);
    }

    // Warm chords
    if (stepInBar === 0) {
      this.triggerChord(t, preset.chords[barIdx], sixteenth * 9.5, preset.padType);
    } else if (stepInBar === 10) {
      this.triggerChord(t, preset.chords[barIdx], sixteenth * 4.5, preset.padType);
    }

    // Tight bassline
    if (stepInBar === 0 || stepInBar === 6 || stepInBar === 10 || (preset.fourOnFloor && stepInBar === 14)) {
      const bassRoot = preset.bass[barIdx];
      const offset = stepInBar === 10 ? 7 : stepInBar === 14 ? 5 : 0;
      this.triggerBass(t, bassRoot + offset, sixteenth * (stepInBar === 0 ? 4.0 : 2.5));
    }

    // Subtle melodic studio synth pluck on off-beats
    if (stepInBar === 2 || stepInBar === 7 || stepInBar === 11 || stepInBar === 14) {
      const arpNote = preset.arp[(barIdx * 2 + Math.floor(stepInBar / 4)) % preset.arp.length];
      this.triggerPluck(t, arpNote, sixteenth * 2.2);
    }
  }

  private runDemoScheduler(): void {
    if (!this.isPlaying || this.mode !== 'demo' || !this.ctx) return;
    const preset = DEMO_PRESETS[this.demoPresetIdx % DEMO_PRESETS.length];
    const effectiveBpm = preset.bpm * Math.max(0.55, Math.min(1.45, this.dsp.speed));
    const sixteenth = 60 / effectiveBpm / 4;

    while (this.nextStepTime < this.ctx.currentTime + 0.14) {
      this.scheduleDemoStep(this.stepIndex, this.nextStepTime);
      this.nextStepTime += sixteenth;
      this.stepIndex += 1;
    }
  }

  private enforceLoop(): void {
    if (
      this.loopA !== null &&
      this.loopB !== null &&
      this.loopB > this.loopA + 0.25 &&
      this.currentTime >= this.loopB
    ) {
      this.seek(this.loopA);
    }
  }

  private startUiTimer(): void {
    if (this.uiTimer !== null) {
      window.clearInterval(this.uiTimer);
      this.uiTimer = null;
    }

    const tickMs = getUiTickIntervalMs(this.appBackgrounded);
    this.uiTimer = window.setInterval(() => {
      if (!this.isPlaying) return;

      const activeEl = this.mode === 'media' ? this.getActiveMediaElement() : null;
      if (this.mode === 'media' && activeEl) {
        this.currentTime = activeEl.currentTime || 0;
        if (Number.isFinite(activeEl.duration) && activeEl.duration > 0) {
          this.duration = activeEl.duration;
        }
        this.enforceLoop();
      } else {
        const now = performance.now();
        const deltaSec = ((now - this.lastTickMs) / 1000) * this.dsp.speed;
        this.lastTickMs = now;
        this.currentTime += deltaSec;

        this.enforceLoop();

        if (this.currentTime >= this.duration) {
          this.currentTime = this.duration;
          this.isPlaying = false;
          this.stopLoops();
          this.applyCrackleGain();
          this.emitState();
          this.fireEnded();
          return;
        }
      }

      this.emitState();
    }, tickMs);
  }

  private startLoops(): void {
    this.stopLoops();
    this.lastTickMs = performance.now();

    if (this.mode === 'demo' && this.ctx) {
      this.nextStepTime = this.ctx.currentTime + 0.04;
      this.schedulerTimer = window.setInterval(() => this.runDemoScheduler(), 42);
    }

    this.startUiTimer();
  }

  private stopLoops(): void {
    if (this.schedulerTimer !== null) {
      window.clearInterval(this.schedulerTimer);
      this.schedulerTimer = null;
    }
    if (this.uiTimer !== null) {
      window.clearInterval(this.uiTimer);
      this.uiTimer = null;
    }
  }

  private emitState(): void {
    const snap = this.getSnapshot();
    this.stateListeners.forEach((fn) => fn(snap));
  }

  private fireEnded(): void {
    this.endedListeners.forEach((fn) => fn());
  }

  // -------------------- Public Controls --------------------

  public loadTrack(track: StudioTrack, autoPlay = false): void {
    const wasSame = this.trackId === track.id;
    const targetKind = selectMediaElementKind(track);
    this.trackId = track.id;
    this.duration = Math.max(1, track.duration || 180);
    this.loopA = null;
    this.loopB = null;
    this.bgResumeRetries = 0;
    this.clearBackgroundGuardTimers();

    if (targetKind === 'audio' || targetKind === 'video') {
      this.mode = 'media';
      this.activeMediaKind = targetKind;
      this.stopLoops();

      this.intentionalPause = true;
      if (targetKind === 'audio') {
        if (this.videoEl) this.videoEl.pause();
        const el = this.ensureAudioElement();
        if (el && track.audioUrl) {
          if (!wasSame || this.currentAudioSrc !== track.audioUrl) {
            el.pause();
            el.src = track.audioUrl;
            el.currentTime = 0;
            el.playbackRate = Math.max(0.55, Math.min(1.45, this.dsp.speed));
            this.currentAudioSrc = track.audioUrl;
            this.currentTime = 0;
          }
        }
      } else {
        if (this.audioEl) this.audioEl.pause();
        const el = this.ensureVideoElement();
        if (el && track.audioUrl) {
          if (!wasSame || this.currentVideoSrc !== track.audioUrl) {
            el.pause();
            el.src = track.audioUrl;
            el.currentTime = 0;
            el.playbackRate = Math.max(0.55, Math.min(1.45, this.dsp.speed));
            this.currentVideoSrc = track.audioUrl;
            this.currentTime = 0;
          }
        }
      }
    } else {
      this.mode = 'demo';
      this.demoPresetIdx = track.demoPreset ?? 0;
      this.intentionalPause = true;
      if (this.audioEl) this.audioEl.pause();
      if (this.videoEl) this.videoEl.pause();
      if (!wasSame) {
        this.currentTime = 0;
        this.stepIndex = 0;
      }
    }

    if (autoPlay) {
      this.play();
    } else {
      this.isPlaying = false;
      this.stopLoops();
      this.applyCrackleGain();
      this.emitState();
    }
  }

  public play(): void {
    this.ensureContext();
    this.intentionalPause = false;
    this.bgResumeRetries = 0;
    this.clearBackgroundGuardTimers();

    const activeEl = this.mode === 'media' ? this.getActiveMediaElement() : null;
    if (this.currentTime >= this.duration - 0.15) {
      this.currentTime = 0;
      if (activeEl) {
        activeEl.currentTime = 0;
      }
    }

    this.isPlaying = true;
    this.applyMasterVolume();
    this.applyDspToNodes();

    if (activeEl) {
      activeEl.playbackRate = Math.max(0.55, Math.min(1.45, this.dsp.speed));
      void activeEl.play().catch(() => {
        // Keep visualizer state graceful if autoplay is temporarily gated
      });
    }

    this.startLoops();
    this.emitState();
  }

  public pause(): void {
    this.intentionalPause = true;
    this.isPlaying = false;
    this.clearBackgroundGuardTimers();
    this.stopLoops();
    if (this.audioEl) this.audioEl.pause();
    if (this.videoEl) this.videoEl.pause();
    this.applyCrackleGain();
    this.emitState();
  }

  public togglePlay(): void {
    if (this.isPlaying) {
      this.pause();
    } else {
      this.play();
    }
  }

  public seek(seconds: number): void {
    const clamped = Math.max(0, Math.min(this.duration, seconds));
    this.currentTime = clamped;
    const activeEl = this.mode === 'media' ? this.getActiveMediaElement() : null;
    if (activeEl) {
      try {
        activeEl.currentTime = clamped;
      } catch {
        // Ignore if metadata not loaded yet
      }
    } else {
      const preset = DEMO_PRESETS[this.demoPresetIdx % DEMO_PRESETS.length];
      const sixteenth = 60 / preset.bpm / 4;
      this.stepIndex = Math.floor(clamped / sixteenth);
    }
    this.emitState();
  }

  public nudgeTime(deltaSec: number): void {
    this.seek(this.currentTime + deltaSec);
  }

  public setVolume(volume: number): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.applyMasterVolume();
  }

  public setMuted(muted: boolean): void {
    this.muted = muted;
    this.applyMasterVolume();
  }

  public setDsp(dsp: DspSettings): void {
    this.dsp = { ...dsp };
    this.applyDspToNodes();
  }

  public setLoop(loopA: number | null, loopB: number | null): void {
    this.loopA = loopA;
    this.loopB = loopB;
  }

  public stop(): void {
    this.intentionalPause = true;
    this.isPlaying = false;
    this.clearBackgroundGuardTimers();
    this.stopLoops();
    if (this.audioEl) this.audioEl.pause();
    if (this.videoEl) this.videoEl.pause();
    this.applyCrackleGain();
    this.emitState();
  }

  public getSnapshot(): AudioEngineStateSnapshot {
    return {
      trackId: this.trackId,
      isPlaying: this.isPlaying,
      currentTime: this.currentTime,
      duration: this.duration,
    };
  }

  public subscribe(listener: StateListener): () => void {
    this.stateListeners.add(listener);
    return () => {
      this.stateListeners.delete(listener);
    };
  }

  public onEnded(listener: EndedListener): () => void {
    this.endedListeners.add(listener);
    return () => {
      this.endedListeners.delete(listener);
    };
  }

  public onMediaError(listener: MediaErrorListener): () => void {
    this.mediaErrorListeners.add(listener);
    return () => {
      this.mediaErrorListeners.delete(listener);
    };
  }

  /**
   * 60fps real-time audio telemetry for Canvas visualizers (ZERO React re-renders).
   */
  public getRealtimeMetrics(): RealtimeAudioMetrics {
    let hasLiveEnergy = false;

    if (this.isPlaying && this.analyser && !this.muted && this.volume > 0.01) {
      this.analyser.getByteFrequencyData(this.bins);
      this.analyser.getByteTimeDomainData(this.wave);

      let sum = 0;
      for (let i = 0; i < 48; i++) sum += this.bins[i];
      hasLiveEnergy = sum > 24;
    }

    if (hasLiveEnergy && this.analyserL && this.analyserR) {
      // Genuine Web Audio FFT + stereo L/R VU readings
      let bassSum = 0;
      for (let i = 0; i < 6; i++) bassSum += this.bins[i];
      let midSum = 0;
      for (let i = 6; i < 28; i++) midSum += this.bins[i];
      let trebleSum = 0;
      for (let i = 28; i < 72; i++) trebleSum += this.bins[i];

      const bass = Math.min(1, bassSum / (6 * 230));
      const mid = Math.min(1, midSum / (22 * 200));
      const treble = Math.min(1, trebleSum / (44 * 170));

      this.analyserL.getByteTimeDomainData(this.leftBuf);
      this.analyserR.getByteTimeDomainData(this.rightBuf);

      let peakL = 0;
      let peakR = 0;
      for (let i = 0; i < this.leftBuf.length; i++) {
        const dL = Math.abs(this.leftBuf[i] - 128) / 128;
        const dR = Math.abs(this.rightBuf[i] - 128) / 128;
        if (dL > peakL) peakL = dL;
        if (dR > peakR) peakR = dR;
      }

      this.smoothBass = this.smoothBass * 0.45 + bass * 0.55;
      this.smoothMid = this.smoothMid * 0.5 + mid * 0.5;
      this.smoothTreble = this.smoothTreble * 0.5 + treble * 0.5;
      this.smoothVuL = this.smoothVuL * 0.55 + Math.min(1, peakL * 1.65) * 0.45;
      this.smoothVuR = this.smoothVuR * 0.55 + Math.min(1, peakR * 1.65) * 0.45;
    } else if (this.isPlaying) {
      // Musical beat-synchronized harmonic fallback (e.g. muted playback or headless QA)
      const preset = DEMO_PRESETS[this.demoPresetIdx % DEMO_PRESETS.length];
      const bpm = preset.bpm * this.dsp.speed;
      const t = performance.now() / 1000;
      const beatPhase = (t * (bpm / 60)) % 1;
      const kickPulse = Math.pow(Math.max(0, 1 - beatPhase * 2.8), 2.2);
      const eqBassBoost = 1 + this.dsp.low / 20;
      const eqHighBoost = 1 + this.dsp.high / 20;

      for (let i = 0; i < this.bins.length; i++) {
        const norm = i / this.bins.length;
        const harmonic =
          Math.exp(-norm * 3.1) * (0.45 + 0.55 * kickPulse) * eqBassBoost +
          0.26 * Math.pow(0.5 + 0.5 * Math.sin(t * 5.8 + i * 0.34), 2) * (1 - norm * 0.5) +
          0.14 * Math.abs(Math.sin(t * 11.4 + i * 0.72)) * eqHighBoost;
        this.bins[i] = Math.min(255, Math.max(8, Math.floor(harmonic * 220)));
      }

      for (let i = 0; i < this.wave.length; i++) {
        const x = i / this.wave.length;
        const sig =
          Math.sin(x * Math.PI * 6 + t * 14) * (0.38 + kickPulse * 0.32) +
          Math.sin(x * Math.PI * 18 - t * 23) * 0.16;
        this.wave[i] = Math.min(255, Math.max(0, Math.round(128 + sig * 92)));
      }

      this.smoothBass = Math.min(1, 0.32 + kickPulse * 0.62);
      this.smoothMid = Math.min(1, 0.36 + 0.28 * Math.abs(Math.sin(t * 4.4)));
      this.smoothTreble = Math.min(1, 0.24 + 0.3 * Math.abs(Math.cos(t * 7.8)));
      this.smoothVuL = Math.min(1, 0.42 + kickPulse * 0.48);
      this.smoothVuR = Math.min(1, 0.39 + kickPulse * 0.46 + 0.05 * Math.sin(t * 9));
    } else {
      // Smooth idle decay when paused
      for (let i = 0; i < this.bins.length; i++) {
        this.bins[i] = Math.floor(this.bins[i] * 0.84);
      }
      for (let i = 0; i < this.wave.length; i++) {
        this.wave[i] = Math.round(128 + (this.wave[i] - 128) * 0.8);
      }
      this.smoothBass *= 0.84;
      this.smoothMid *= 0.84;
      this.smoothTreble *= 0.84;
      this.smoothVuL *= 0.82;
      this.smoothVuR *= 0.82;
    }

    return {
      bins: this.bins,
      wave: this.wave,
      bass: this.smoothBass,
      mid: this.smoothMid,
      treble: this.smoothTreble,
      vuLeft: this.smoothVuL,
      vuRight: this.smoothVuR,
    };
  }
}

export const audioEngine = new StudioDspAudioEngine();
export type { StudioDspAudioEngine };
