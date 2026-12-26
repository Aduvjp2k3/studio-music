import React, { useEffect, useRef, useState } from 'react';
import {
  ClipboardPaste,
  Disc3,
  Download,
  FolderSearch,
  Heart,
  Loader2,
  Maximize2,
  MoreVertical,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Upload,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { VISUALIZER_MODES } from '../../data/mockData';
import type { TrackSourceType } from '../../types/studio';
import { VinylTurntableCanvas } from './VinylTurntableCanvas';
import { WaveformScrubber } from './WaveformScrubber';
import { HardwareFxRack } from './HardwareFxRack';

const SOURCE_BADGE: Record<TrackSourceType, { label: string; accent: string }> = {
  demo: { label: 'YOUR MUSIC', accent: 'border-[#FF5D0A]/35 bg-[#FF5D0A]/14 text-[#FF8C42]' },
  youtube: { label: 'YT MP3', accent: 'border-red-500/35 bg-red-500/15 text-red-300' },
  tiktok: { label: 'TIKTOK MP3', accent: 'border-pink-400/40 bg-pink-500/16 text-pink-300' },
  soundcloud: { label: 'SC MP3', accent: 'border-orange-400/40 bg-orange-500/15 text-orange-300' },
  direct: { label: 'DIRECT MP3', accent: 'border-emerald-400/35 bg-emerald-500/15 text-emerald-300' },
  upload: { label: 'LOCAL AUDIO', accent: 'border-sky-400/35 bg-sky-500/15 text-sky-300' },
  device: { label: 'DEVICE MP3', accent: 'border-amber-400/40 bg-amber-500/16 text-amber-300' },
};

const LED_COUNT = 12;

/** Zero-re-render 60fps Stereo Hardware LED VU Meter driven directly via DOM refs */
const StereoVuMeters: React.FC = () => {
  const { audioEngine } = useStudio();
  const leftRefs = useRef<(HTMLSpanElement | null)[]>([]);
  const rightRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    let rafId = 0;

    const tick = () => {
      const { vuLeft, vuRight } = audioEngine.getRealtimeMetrics();
      const litL = Math.round(vuLeft * LED_COUNT);
      const litR = Math.round(vuRight * LED_COUNT);

      for (let i = 0; i < LED_COUNT; i++) {
        const elL = leftRefs.current[i];
        const elR = rightRefs.current[i];
        const isHot = i >= LED_COUNT - 2;
        const isWarm = i >= LED_COUNT - 5 && !isHot;

        const onColor = isHot
          ? '#FF451A'
          : isWarm
            ? '#FF8A38'
            : '#FF5D0A';

        if (elL) {
          const on = i < litL;
          elL.style.backgroundColor = on ? onColor : 'rgba(255,255,255,0.09)';
          elL.style.boxShadow = on ? `0 0 6px ${onColor}` : 'none';
        }
        if (elR) {
          const on = i < litR;
          elR.style.backgroundColor = on ? onColor : 'rgba(255,255,255,0.09)';
          elR.style.boxShadow = on ? `0 0 6px ${onColor}` : 'none';
        }
      }
      rafId = window.requestAnimationFrame(tick);
    };

    rafId = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(rafId);
  }, [audioEngine]);

  return (
    <div
      aria-label="Stereo VU Level Meters"
      className="pointer-events-none absolute top-1/2 right-2 z-20 flex -translate-y-1/2 flex-col items-center gap-1.5 rounded-xl border border-white/[0.07] bg-black/55 px-1.5 py-2 backdrop-blur-md sm:right-3 sm:px-2 sm:py-2.5"
    >
      <div className="flex items-end gap-1.5">
        <div className="flex flex-col-reverse gap-[3px]">
          {Array.from({ length: LED_COUNT }, (_, i) => (
            <span
              key={i}
              ref={(el) => {
                leftRefs.current[i] = el;
              }}
              className="h-[5px] w-[7px] rounded-[1.5px] bg-white/10"
            />
          ))}
        </div>
        <div className="flex flex-col-reverse gap-[3px]">
          {Array.from({ length: LED_COUNT }, (_, i) => (
            <span
              key={i}
              ref={(el) => {
                rightRefs.current[i] = el;
              }}
              className="h-[5px] w-[7px] rounded-[1.5px] bg-white/10"
            />
          ))}
        </div>
      </div>
      <div className="flex w-full justify-between px-0.5 text-[8.5px] font-bold tracking-wider text-white/45">
        <span>L</span>
        <span>R</span>
      </div>
    </div>
  );
};

export const StudioPlayerDeck: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    currentTime,
    duration,
    volume,
    setVolume,
    muted,
    toggleMute,
    shuffle,
    toggleShuffle,
    repeatMode,
    cycleRepeat,
    togglePlay,
    playNext,
    playPrev,
    nudgeScratch,
    toggleFavorite,
    visualizerMode,
    setVisualizerMode,
    setStageModeOpen,
    dsp,
    pushToast,
    openTrackContextMenu,
    pasteFromClipboard,
    uploadLocalFiles,
    isScanningDevice,
    scanDeviceMusic,
  } = useStudio();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const fpsTextRef = useRef<HTMLSpanElement | null>(null);
  const [fxOpen, setFxOpen] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth >= 640 : true,
  );

  const hasTrack = currentTrack !== null;
  const badge = currentTrack
    ? (SOURCE_BADGE[currentTrack.sourceType] ?? SOURCE_BADGE.upload)
    : { label: 'READY', accent: 'border-white/15 bg-white/[0.06] text-white/60' };

  const handleSaveMp3 = () => {
    if (!currentTrack) {
      pushToast('Deck is empty — upload an MP3 or paste an audio link first', 'info');
      return;
    }
    if (currentTrack.downloadUrl) {
      const link = document.createElement('a');
      link.href = currentTrack.downloadUrl;
      link.download = `${currentTrack.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.mp3`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      pushToast(`Saving "${currentTrack.title}.mp3"`, 'success');
    } else {
      pushToast('Upload an MP3 or paste an audio link to export .mp3 files', 'info');
    }
  };

  const handleEmptyUploadChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void uploadLocalFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <section
      aria-label="YOUR MUSIC Hardware Turntable & Spatial Sound Console"
      className="studio-hardware-chassis relative flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] p-3 text-white sm:rounded-[28px] sm:p-4"
    >
      {/* Row 1: Hardware Top Console Strip (Mode Switcher + Export + Stage Mode) */}
      <div className="mb-2.5 flex shrink-0 flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center justify-between gap-2 sm:justify-start sm:gap-2">
          {/* Hardware Live Status LED + Zero-Rerender Live FPS Telemetry Pill */}
          <div className="flex shrink-0 items-center gap-1.5">
            <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.03] px-2.5 py-1 text-[10px] font-bold tracking-[0.12em] text-white/75 uppercase">
              <span
                className={`h-2 w-2 rounded-full ${
                  isPlaying
                    ? 'animate-pulse bg-[#FF5D0A] shadow-[0_0_8px_rgba(255,93,10,0.95)]'
                    : 'bg-white/25'
                }`}
              />
              <span>{isPlaying ? 'ON AIR' : 'DECK A'}</span>
            </span>

            <span
              title="Live Hardware Canvas Refresh Rate"
              className="inline-flex shrink-0 items-center rounded-full border border-white/[0.08] bg-[#09090B] px-2 py-1 font-mono text-[9.5px] font-semibold tabular-nums tracking-wider text-[#FF8C42]"
            >
              <span ref={fpsTextRef}>60 FPS</span>
            </span>
          </div>

          {/* Desktop/Tablet 4 Visualizer Mode Selector Pills */}
          <div
            role="tablist"
            aria-label="Visualizer Mode"
            className="hidden items-center gap-0.5 rounded-full border border-white/[0.07] bg-[#09090B] p-0.5 sm:flex"
          >
            {VISUALIZER_MODES.map((m) => {
              const active = visualizerMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setVisualizerMode(m.id)}
                  className={`cursor-pointer rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                    active
                      ? 'bg-[#FF5D0A] text-white shadow-[0_3px_12px_rgba(255,93,10,0.42)]'
                      : 'text-white/55 hover:text-white'
                  }`}
                >
                  {m.label}
                </button>
              );
            })}
          </div>

          {/* Mobile Actions Row (right-aligned with ON AIR pill) */}
          <div className="flex items-center gap-1.5 sm:hidden">
            <button
              type="button"
              onClick={handleSaveMp3}
              disabled={!hasTrack}
              aria-label="Save MP3"
              className={`inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border px-2.5 text-[11px] font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ${
                currentTrack?.downloadUrl
                  ? 'border-[#FF5D0A]/50 bg-[#FF5D0A]/16 text-[#FF8C42]'
                  : 'border-white/10 bg-white/[0.04] text-white/80'
              }`}
            >
              <Download className="h-3.5 w-3.5" />
              <span>.MP3</span>
            </button>

            <button
              type="button"
              onClick={() => setStageModeOpen(true)}
              aria-label="Open Cinema Stage Mode"
              className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-white/10 bg-white/[0.05] px-2.5 text-[11px] font-semibold text-white/85 transition active:scale-95"
            >
              <Maximize2 className="h-3.5 w-3.5 text-[#FF5D0A]" />
              <span>Stage</span>
            </button>
          </div>
        </div>

        {/* Mobile Horizontally Scrollable 4 Visualizer Mode Selector Rail */}
        <div
          role="tablist"
          aria-label="Visualizer Mode Mobile"
          className="studio-scroll-x flex items-center gap-1 rounded-full border border-white/[0.07] bg-[#09090B] p-0.5 sm:hidden"
        >
          {VISUALIZER_MODES.map((m) => {
            const active = visualizerMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setVisualizerMode(m.id)}
                className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-[11px] font-semibold transition ${
                  active
                    ? 'bg-[#FF5D0A] text-white shadow-[0_3px_12px_rgba(255,93,10,0.42)]'
                    : 'text-white/60 hover:text-white'
                }`}
              >
                {m.label}
              </button>
            );
          })}
        </div>

        {/* Desktop/Tablet Right Actions: Save .MP3 + Cinema Stage Mode */}
        <div className="hidden items-center gap-1.5 sm:flex">
          <button
            type="button"
            onClick={handleSaveMp3}
            disabled={!hasTrack}
            title={
              currentTrack?.downloadUrl
                ? `Save ${currentTrack.title} as .mp3`
                : 'Load an audio track to export .mp3'
            }
            className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[11px] font-semibold transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 ${
              currentTrack?.downloadUrl
                ? 'border-[#FF5D0A]/50 bg-[#FF5D0A]/16 text-[#FF8C42] hover:bg-[#FF5D0A]/26'
                : 'border-white/10 bg-white/[0.04] text-white/75 hover:border-white/20 hover:text-white'
            }`}
          >
            <Download className="h-3.5 w-3.5" />
            <span>Save .MP3</span>
          </button>

          <button
            type="button"
            onClick={() => setStageModeOpen(true)}
            title="Open Fullscreen Cinema Stage Visualizer"
            aria-label="Open Cinema Stage Mode"
            className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.05] px-3 text-[11px] font-semibold text-white/85 transition hover:border-white/25 hover:bg-white/10 hover:text-white active:scale-95"
          >
            <Maximize2 className="h-3.5 w-3.5 text-[#FF5D0A]" />
            <span>Stage</span>
          </button>
        </div>
      </div>

      {/* Row 2: Sculptural Hardware Turntable & Spatial Visualizer Bay */}
      <div className="studio-hardware-well relative h-[248px] overflow-hidden rounded-[22px] sm:h-[300px] lg:h-auto lg:min-h-[210px] lg:flex-1">
        <VinylTurntableCanvas
          mode={visualizerMode}
          coverUrl={currentTrack?.coverUrl ?? null}
          isPlaying={Boolean(hasTrack && isPlaying)}
          currentTime={hasTrack ? currentTime : 0}
          duration={hasTrack ? duration : 1}
          speed={dsp.speed}
          onScratchDelta={hasTrack ? nudgeScratch : undefined}
          onTogglePlay={hasTrack ? togglePlay : undefined}
          fpsRef={fpsTextRef}
        />

        {/* Subtle Corner Dark Scrim so Track Plaque Stays Crisp Across All 4 Visualizers */}
        {hasTrack && (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute top-0 left-0 z-10 h-28 w-72 bg-gradient-to-br from-[#070709]/88 via-[#070709]/48 to-transparent"
          />
        )}

        {/* Top-Left Track Identity Glass Plaque (Right-Click / Tap ⋮ for Track Context Menu) */}
        {currentTrack && (
          <div
            onContextMenu={(e) => openTrackContextMenu(currentTrack.id, e)}
            title="Right-click for track options"
            className="absolute top-2.5 left-3 z-20 flex max-w-[205px] cursor-context-menu flex-col gap-0.5 sm:top-3 sm:left-3.5 sm:max-w-[235px] sm:gap-1"
          >
            <div className="flex items-center gap-1.5">
              <span
                className={`rounded-full border px-2 py-0.5 text-[9px] font-bold tracking-[0.1em] uppercase ${badge.accent}`}
              >
                {badge.label}
              </span>
              <span className="rounded-full border border-white/10 bg-black/50 px-2 py-0.5 text-[9.5px] font-medium tabular-nums text-white/65 backdrop-blur-md">
                {currentTrack.bpm} BPM
              </span>
            </div>

            <div className="flex items-center gap-1.5 sm:gap-2">
              <h2 className="font-display truncate text-[15.5px] leading-tight font-bold tracking-[-0.02em] text-white drop-shadow sm:text-[17px]">
                {currentTrack.title}
              </h2>
              <button
                type="button"
                onClick={() => void toggleFavorite(currentTrack.id)}
                aria-label={currentTrack.favorite ? 'Remove from favorites' : 'Add to favorites'}
                className={`flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border transition active:scale-90 ${
                  currentTrack.favorite
                    ? 'border-[#FF5D0A]/50 bg-[#FF5D0A]/20 text-[#FF5D0A]'
                    : 'border-white/10 bg-black/45 text-white/50 hover:text-white'
                }`}
              >
                <Heart
                  className="h-3 w-3"
                  fill={currentTrack.favorite ? 'currentColor' : 'none'}
                />
              </button>
              <button
                type="button"
                onClick={(e) => openTrackContextMenu(currentTrack.id, e)}
                aria-label={`Track options for ${currentTrack.title}`}
                className="flex h-6 w-6 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-black/45 text-white/60 transition hover:text-white lg:hidden"
              >
                <MoreVertical className="h-3 w-3" />
              </button>
            </div>

            <p className="truncate text-[11px] font-medium text-white/60 sm:text-[11.5px]">
              {currentTrack.artist}
              {currentTrack.genre ? ` · ${currentTrack.genre}` : ''}
            </p>
          </div>
        )}

        {/* Hidden File Picker for Direct Empty-Deck Upload */}
        <input
          ref={fileInputRef}
          type="file"
          accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
          multiple
          onChange={handleEmptyUploadChange}
          className="hidden"
          aria-hidden="true"
        />

        {/* Empty Deck Sleek Call-to-Action Overlay */}
        {!hasTrack && (
          <div className="absolute inset-0 z-20 flex flex-col items-center justify-center gap-2.5 bg-black/52 px-6 text-center backdrop-blur-[2px]">
            <div className="flex h-11 w-11 items-center justify-center rounded-full border border-[#FF5D0A]/40 bg-[#121216]/90 text-[#FF5D0A] shadow-[0_0_24px_rgba(255,93,10,0.28)]">
              <Disc3 className="h-5 w-5" />
            </div>
            <div className="max-w-[270px] sm:max-w-none">
              <p className="font-display text-[15px] font-bold tracking-tight text-white sm:text-[16px]">
                Ready for Your Music
              </p>
              <p className="mt-0.5 text-[11.5px] leading-snug text-white/55">
                Scan MP3s on your device, upload files, or paste a link
              </p>
            </div>
            <div className="mt-0.5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                disabled={isScanningDevice}
                onClick={() => void scanDeviceMusic()}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-b from-[#FF6E24] to-[#E84900] px-4 py-1.5 text-[12px] font-semibold text-white shadow-[0_6px_20px_rgba(255,93,10,0.42)] transition hover:brightness-105 active:scale-95 disabled:cursor-wait disabled:opacity-80"
              >
                {isScanningDevice ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" />
                ) : (
                  <FolderSearch className="h-3.5 w-3.5" />
                )}
                <span>{isScanningDevice ? 'Scanning...' : 'Scan Device MP3s'}</span>
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-1.5 text-[12px] font-semibold text-white/90 backdrop-blur-md transition hover:border-white/25 hover:bg-white/14 active:scale-95"
              >
                <Upload className="h-3.5 w-3.5 text-[#FF8C42]" />
                <span>Upload Files</span>
              </button>
              <button
                type="button"
                onClick={() => void pasteFromClipboard()}
                className="inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3.5 py-1.5 text-[12px] font-semibold text-white/90 backdrop-blur-md transition hover:border-white/25 hover:bg-white/14 active:scale-95"
              >
                <ClipboardPaste className="h-3.5 w-3.5 text-[#FF8C42]" />
                <span>Paste Link</span>
              </button>
            </div>
          </div>
        )}

        {/* Bottom-Left Subtle Tactile Hint */}
        {hasTrack && visualizerMode === 'vinyl' && (
          <span className="pointer-events-none absolute bottom-2 left-3 z-20 text-[9.5px] font-medium tracking-wide text-white/35 sm:bottom-2.5 sm:left-3.5 sm:text-[10px]">
            Drag platter to scratch · Click to spin
          </span>
        )}

        {/* Right-Edge 60fps Stereo LED VU Meters (shown when a track is loaded so empty mobile prompt stays centered & unobstructed) */}
        {hasTrack && <StereoVuMeters />}
      </div>

      {/* Row 3: Interactive Peak Waveform Scrubber + A–B Loop Slicer */}
      <div className="mt-2.5 shrink-0">
        <WaveformScrubber />
      </div>

      {/* Row 4: Tactile Hardware Transport Bar (Thumb-Friendly 44px+ on Mobile, Single Row on sm+) */}
      <div className="mt-2.5 flex shrink-0 flex-col gap-2.5 px-0.5 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-2">
        {/* Main Transport Cluster: Mobile packs Shuffle + Prev + 46px Play + Next + Repeat cleanly */}
        <div className="flex items-center justify-between sm:contents">
          {/* Left: Shuffle + Repeat (Desktop/Tablet) / Shuffle (Mobile) */}
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={toggleShuffle}
              aria-label="Toggle shuffle"
              aria-pressed={shuffle}
              title={shuffle ? 'Shuffle On' : 'Shuffle Off'}
              className={`relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border transition active:scale-95 sm:h-9 sm:w-9 ${
                shuffle
                  ? 'border-[#FF5D0A]/60 bg-[#FF5D0A]/18 text-[#FF7D36]'
                  : 'border-white/[0.08] bg-[#16161A] text-white/60 hover:border-white/20 hover:text-white'
              }`}
            >
              <Shuffle className="h-3.5 w-3.5" />
              {shuffle && (
                <span className="absolute bottom-1 h-1 w-1 rounded-full bg-[#FF5D0A]" />
              )}
            </button>

            <button
              type="button"
              onClick={cycleRepeat}
              aria-label={`Repeat mode: ${repeatMode}`}
              title={`Repeat: ${repeatMode}`}
              className={`relative hidden h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition active:scale-95 sm:flex ${
                repeatMode !== 'off'
                  ? 'border-[#FF5D0A]/60 bg-[#FF5D0A]/18 text-[#FF7D36]'
                  : 'border-white/[0.08] bg-[#16161A] text-white/60 hover:border-white/20 hover:text-white'
              }`}
            >
              {repeatMode === 'one' ? (
                <Repeat1 className="h-3.5 w-3.5" />
              ) : (
                <Repeat className="h-3.5 w-3.5" />
              )}
              {repeatMode !== 'off' && (
                <span className="absolute bottom-1 h-1 w-1 rounded-full bg-[#FF5D0A]" />
              )}
            </button>
          </div>

          {/* Center: Prev + Sculptural Glowing Studio Orange Play/Pause + Next */}
          <div className="flex items-center gap-3">
            <button
              type="button"
              disabled={!hasTrack}
              onClick={playPrev}
              aria-label="Previous track"
              title="Previous track"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/[0.08] bg-[#17171B] text-white/85 transition hover:border-white/25 hover:bg-[#222228] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
            >
              <SkipBack className="h-4 w-4 fill-current" />
            </button>

            <button
              type="button"
              disabled={!hasTrack}
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause playback' : 'Start playback'}
              title={isPlaying ? 'Pause (Space)' : 'Play (Space)'}
              className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-gradient-to-b from-[#FF6E24] to-[#E84900] text-white shadow-[0_8px_24px_rgba(255,93,10,0.48),inset_0_1px_1px_rgba(255,255,255,0.35)] transition hover:scale-[1.04] hover:from-[#FF7A34] hover:to-[#F25000] active:scale-95 disabled:cursor-not-allowed disabled:opacity-45 sm:h-11 sm:w-11"
            >
              {isPlaying ? (
                <Pause className="h-[18px] w-[18px] fill-current" />
              ) : (
                <Play className="ml-0.5 h-[18px] w-[18px] fill-current" />
              )}
            </button>

            <button
              type="button"
              disabled={!hasTrack}
              onClick={playNext}
              aria-label="Next track"
              title="Next track"
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/[0.08] bg-[#17171B] text-white/85 transition hover:border-white/25 hover:bg-[#222228] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:h-9 sm:w-9"
            >
              <SkipForward className="h-4 w-4 fill-current" />
            </button>
          </div>

          {/* Mobile Repeat Button balanced on right of primary transport */}
          <button
            type="button"
            onClick={cycleRepeat}
            aria-label={`Repeat mode mobile: ${repeatMode}`}
            className={`relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border transition active:scale-95 sm:hidden ${
              repeatMode !== 'off'
                ? 'border-[#FF5D0A]/60 bg-[#FF5D0A]/18 text-[#FF7D36]'
                : 'border-white/[0.08] bg-[#16161A] text-white/60 hover:text-white'
            }`}
          >
            {repeatMode === 'one' ? (
              <Repeat1 className="h-3.5 w-3.5" />
            ) : (
              <Repeat className="h-3.5 w-3.5" />
            )}
            {repeatMode !== 'off' && (
              <span className="absolute bottom-1 h-1 w-1 rounded-full bg-[#FF5D0A]" />
            )}
          </button>
        </div>

        {/* Right: Hardware Volume Fader + FX Rack Drawer Toggle */}
        <div className="flex items-center justify-between gap-2 sm:justify-end">
          <div className="flex flex-1 items-center gap-2 rounded-full border border-white/[0.07] bg-[#141418] px-3 py-2 sm:flex-none sm:gap-1.5 sm:px-2.5 sm:py-1.5">
            <button
              type="button"
              onClick={toggleMute}
              aria-label={muted ? 'Unmute audio' : 'Mute audio'}
              className="cursor-pointer text-white/70 transition hover:text-white"
            >
              {muted || volume <= 0.01 ? (
                <VolumeX className="h-3.5 w-3.5 text-[#FF5D0A]" />
              ) : (
                <Volume2 className="h-3.5 w-3.5" />
              )}
            </button>
            <input
              type="range"
              min={0}
              max={1}
              step={0.01}
              value={muted ? 0 : volume}
              onChange={(e) => setVolume(Number(e.target.value))}
              aria-label="Master Volume"
              className="studio-range min-w-0 flex-1 sm:w-[68px] sm:flex-none"
            />
            <span className="w-[26px] text-right text-[10px] font-medium tabular-nums text-white/50">
              {Math.round((muted ? 0 : volume) * 100)}
            </span>
          </div>

          <button
            type="button"
            onClick={() => setFxOpen((prev) => !prev)}
            aria-expanded={fxOpen}
            title={fxOpen ? 'Collapse Hardware FX Rack' : 'Expand Hardware FX Rack'}
            className={`inline-flex h-10 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-3.5 text-[11px] font-semibold transition active:scale-95 sm:h-9 sm:px-3 ${
              fxOpen
                ? 'border-[#FF5D0A]/55 bg-[#FF5D0A]/16 text-[#FF8C42]'
                : 'border-white/[0.08] bg-[#16161A] text-white/65 hover:border-white/20 hover:text-white'
            }`}
          >
            <Sliders className="h-3.5 w-3.5" />
            <span>FX</span>
          </button>
        </div>
      </div>

      {/* Row 5: Tactile Hardware FX Rack (Rotary Knobs + Presets + Crackle) */}
      {fxOpen && (
        <div className="mt-2.5 shrink-0">
          <HardwareFxRack compact />
        </div>
      )}
    </section>
  );
};
