import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getUiTickIntervalMs,
  getWaveShaperOversample,
  selectMediaElementKind,
  shouldAutoResumeBackgroundPause,
  shouldBypassReverbConvolver,
  shouldResumeAudioContextOnStateChange,
  shouldSyncNativeMediaState,
} from './backgroundPlaybackGuard';

test('selectMediaElementKind routes audio tracks to <audio>, video edits to <video>, and empty URLs to demo', () => {
  assert.equal(
    selectMediaElementKind({ audioUrl: 'https://example.com/song.mp3', mediaKind: 'audio' }),
    'audio',
  );
  assert.equal(
    selectMediaElementKind({ audioUrl: 'blob:https://localhost/abc' }),
    'audio',
  );
  assert.equal(
    selectMediaElementKind({ audioUrl: 'https://example.com/edit.mp4', mediaKind: 'video' }),
    'video',
  );
  assert.equal(
    selectMediaElementKind({ audioUrl: undefined, mediaKind: 'audio' }),
    'demo',
  );
});

test('shouldAutoResumeBackgroundPause resumes when multitasking hides page or within transition window', () => {
  assert.equal(
    shouldAutoResumeBackgroundPause({
      isPlaying: true,
      intentionalPause: false,
      elementEnded: false,
      isDocumentHidden: true,
      nowMs: 5000,
      lastBackgroundTransitionMs: 0,
      retryCount: 0,
    }),
    true,
  );

  assert.equal(
    shouldAutoResumeBackgroundPause({
      isPlaying: true,
      intentionalPause: false,
      elementEnded: false,
      isDocumentHidden: false,
      nowMs: 5800,
      lastBackgroundTransitionMs: 4200,
      retryCount: 1,
    }),
    true,
  );
});

test('shouldAutoResumeBackgroundPause never overrides intentional pauses, track end, retry cap, or unrelated foreground pause', () => {
  assert.equal(
    shouldAutoResumeBackgroundPause({
      isPlaying: true,
      intentionalPause: true,
      elementEnded: false,
      isDocumentHidden: true,
      nowMs: 5000,
      lastBackgroundTransitionMs: 4900,
      retryCount: 0,
    }),
    false,
  );

  assert.equal(
    shouldAutoResumeBackgroundPause({
      isPlaying: true,
      intentionalPause: false,
      elementEnded: true,
      isDocumentHidden: true,
      nowMs: 5000,
      lastBackgroundTransitionMs: 4900,
      retryCount: 0,
    }),
    false,
  );

  assert.equal(
    shouldAutoResumeBackgroundPause({
      isPlaying: true,
      intentionalPause: false,
      elementEnded: false,
      isDocumentHidden: true,
      nowMs: 5000,
      lastBackgroundTransitionMs: 4900,
      retryCount: 3,
      maxRetries: 3,
    }),
    false,
  );

  assert.equal(
    shouldAutoResumeBackgroundPause({
      isPlaying: true,
      intentionalPause: false,
      elementEnded: false,
      isDocumentHidden: false,
      nowMs: 12000,
      lastBackgroundTransitionMs: 2000,
      retryCount: 0,
    }),
    false,
  );
});

test('shouldResumeAudioContextOnStateChange resumes suspended or interrupted context only during active playback', () => {
  assert.equal(
    shouldResumeAudioContextOnStateChange({
      isPlaying: true,
      intentionalPause: false,
      contextState: 'suspended',
    }),
    true,
  );
  assert.equal(
    shouldResumeAudioContextOnStateChange({
      isPlaying: true,
      intentionalPause: false,
      contextState: 'interrupted',
    }),
    true,
  );
  assert.equal(
    shouldResumeAudioContextOnStateChange({
      isPlaying: true,
      intentionalPause: true,
      contextState: 'suspended',
    }),
    false,
  );
  assert.equal(
    shouldResumeAudioContextOnStateChange({
      isPlaying: false,
      intentionalPause: false,
      contextState: 'suspended',
    }),
    false,
  );
  assert.equal(
    shouldResumeAudioContextOnStateChange({
      isPlaying: true,
      intentionalPause: false,
      contextState: 'running',
    }),
    false,
  );
});

test('DSP bypass, oversampling, native media sync throttling, and background tick cadence helpers', () => {
  assert.equal(shouldBypassReverbConvolver(0), true);
  assert.equal(shouldBypassReverbConvolver(0.004), true);
  assert.equal(shouldBypassReverbConvolver(0.14), false);

  assert.equal(getWaveShaperOversample(0.16), 'none');
  assert.equal(getWaveShaperOversample(0.25), 'none');
  assert.equal(getWaveShaperOversample(0.5), '2x');

  assert.equal(getUiTickIntervalMs(false), 80);
  assert.equal(getUiTickIntervalMs(true), 1000);

  // Sync immediately on play/pause or track or speed change, but throttle steady playing ticks to 15s
  assert.equal(
    shouldSyncNativeMediaState({
      trackId: 't1',
      lastTrackId: 't1',
      isPlaying: true,
      lastIsPlaying: true,
      playbackRate: 1,
      lastPlaybackRate: 1,
      nowMs: 5000,
      lastSyncMs: 2000,
    }),
    false,
  );
  assert.equal(
    shouldSyncNativeMediaState({
      trackId: 't1',
      lastTrackId: 't1',
      isPlaying: true,
      lastIsPlaying: true,
      playbackRate: 1,
      lastPlaybackRate: 1,
      nowMs: 17500,
      lastSyncMs: 2000,
    }),
    true,
  );
  assert.equal(
    shouldSyncNativeMediaState({
      trackId: 't1',
      lastTrackId: 't1',
      isPlaying: false,
      lastIsPlaying: true,
      playbackRate: 1,
      lastPlaybackRate: 1,
      nowMs: 2100,
      lastSyncMs: 2000,
    }),
    true,
  );
  assert.equal(
    shouldSyncNativeMediaState({
      trackId: 't2',
      lastTrackId: 't1',
      isPlaying: true,
      lastIsPlaying: true,
      playbackRate: 1,
      lastPlaybackRate: 1,
      nowMs: 2100,
      lastSyncMs: 2000,
    }),
    true,
  );
});
