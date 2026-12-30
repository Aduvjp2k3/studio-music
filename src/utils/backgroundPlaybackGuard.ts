import type { StudioTrack } from '../types/studio';

export type EngineMediaTarget = 'audio' | 'video' | 'demo';

export interface BackgroundPauseDecisionInput {
  isPlaying: boolean;
  intentionalPause: boolean;
  elementEnded: boolean;
  isDocumentHidden: boolean;
  nowMs: number;
  lastBackgroundTransitionMs: number;
  retryCount: number;
  maxRetries?: number;
  transitionWindowMs?: number;
}

export interface AudioContextResumeInput {
  isPlaying: boolean;
  intentionalPause: boolean;
  contextState: string;
}

export interface NativeMediaSyncDecisionInput {
  trackId: string | null;
  lastTrackId: string | null;
  isPlaying: boolean;
  lastIsPlaying: boolean | null;
  playbackRate: number;
  lastPlaybackRate: number | null;
  nowMs: number;
  lastSyncMs: number;
  periodicSyncIntervalMs?: number;
}

/**
 * Selects the optimal HTML media element for a track.
 * Audio-only tracks MUST use HTMLAudioElement (<audio>) rather than HTMLVideoElement (<video>)
 * so Android WebView / mobile Chromium never applies its background-video auto-pause policy
 * when the user swipes to multitasking or switches to another app.
 */
export function selectMediaElementKind(
  track: Pick<StudioTrack, 'audioUrl' | 'mediaKind'>,
): EngineMediaTarget {
  if (!track.audioUrl) return 'demo';
  return track.mediaKind === 'video' ? 'video' : 'audio';
}

/**
 * Determines whether an unexpected native 'pause' event on the active media element
 * should be automatically resumed because it was triggered by a multitasking / app-switch
 * background visibility transition rather than an explicit user pause.
 */
export function shouldAutoResumeBackgroundPause(
  input: BackgroundPauseDecisionInput,
): boolean {
  const maxRetries = input.maxRetries ?? 3;
  const transitionWindowMs = input.transitionWindowMs ?? 3000;

  if (!input.isPlaying) return false;
  if (input.intentionalPause) return false;
  if (input.elementEnded) return false;
  if (input.retryCount >= maxRetries) return false;

  if (input.isDocumentHidden) return true;

  if (
    input.lastBackgroundTransitionMs > 0 &&
    input.nowMs >= input.lastBackgroundTransitionMs &&
    input.nowMs - input.lastBackgroundTransitionMs <= transitionWindowMs
  ) {
    return true;
  }

  return false;
}

/**
 * Determines whether a suspended/interrupted Web AudioContext should be resumed automatically
 * to preserve uninterrupted DSP background audio playback.
 */
export function shouldResumeAudioContextOnStateChange(
  input: AudioContextResumeInput,
): boolean {
  if (!input.isPlaying || input.intentionalPause) return false;
  return input.contextState === 'suspended' || input.contextState === 'interrupted';
}

/**
 * Bypass stereo FFT convolution when reverb is effectively zero to keep mobile audio
 * render-thread CPU overhead minimal during multitasking transitions.
 */
export function shouldBypassReverbConvolver(reverb: number): boolean {
  return !Number.isFinite(reverb) || reverb <= 0.005;
}

/**
 * Only enable 2x WaveShaper oversampling when noticeable tape saturation is dialed in.
 */
export function getWaveShaperOversample(warmth: number): OverSampleType {
  return Number.isFinite(warmth) && warmth > 0.25 ? '2x' : 'none';
}

/**
 * Avoid hammering Android's foreground MediaPlaybackService with bridge IPC every second;
 * Android's MediaSession extrapolates playback position smoothly from position + speed,
 * so only sync immediately on state/track/speed changes or periodic drift checks (15s).
 */
export function shouldSyncNativeMediaState(input: NativeMediaSyncDecisionInput): boolean {
  const intervalMs = input.periodicSyncIntervalMs ?? 15000;
  if (input.trackId !== input.lastTrackId) return true;
  if (input.isPlaying !== input.lastIsPlaying) return true;
  if (
    input.lastPlaybackRate === null ||
    Math.abs(input.playbackRate - input.lastPlaybackRate) > 0.005
  ) {
    return true;
  }
  if (!input.isPlaying) return false;
  return input.nowMs - input.lastSyncMs >= intervalMs;
}

/**
 * Reduce React UI progress-tick emission rate while the Android Activity is backgrounded
 * so main-thread renders never compete with multitasking gestures or audio playback.
 */
export function getUiTickIntervalMs(isBackgrounded: boolean): number {
  return isBackgrounded ? 1000 : 80;
}
