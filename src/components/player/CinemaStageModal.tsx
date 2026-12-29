import React from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Download,
  Film,
  Heart,
  Pause,
  Play,
  Repeat,
  Repeat1,
  Shuffle,
  SkipBack,
  SkipForward,
  Sliders,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { DSP_PRESET_ORDER, VISUALIZER_MODES } from '../../data/mockData';
import type { TranslationKey } from '../../i18n/translations';
import type { DspPresetName, VisualizerMode } from '../../types/studio';
import { VinylTurntableCanvas } from './VinylTurntableCanvas';
import { VideoDeckViewport } from './VideoDeckViewport';
import { WaveformScrubber } from './WaveformScrubber';

const VIZ_LABEL_KEY: Record<VisualizerMode, TranslationKey> = {
  vinyl: 'deck.vizVinyl',
  oscilloscope: 'deck.vizOscilloscope',
  spectrum3d: 'deck.vizSpectrum3d',
  orbital: 'deck.vizOrbital',
};

const PRESET_LABEL_KEY: Record<Exclude<DspPresetName, 'Custom'>, TranslationKey> = {
  Original: 'fx.presetOriginal',
  'Slowed + Reverb': 'fx.presetSlowedReverb',
  'Club Bass': 'fx.presetClubBass',
  'Lo-Fi Tape': 'fx.presetLoFiTape',
  'Vocal Air': 'fx.presetVocalAir',
  'Max Boost': 'fx.presetMaxBoost',
};

export const CinemaStageModal: React.FC = () => {
  const {
    stageModeOpen,
    setStageModeOpen,
    currentTrack,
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
    playNext,
    playPrev,
    nudgeScratch,
    toggleFavorite,
    visualizerMode,
    setVisualizerMode,
    deckVideoMode,
    setDeckVideoMode,
    dsp,
    applyDspPreset,
    pushToast,
    openTrackContextMenu,
    t,
  } = useStudio();

  const hasTrack = currentTrack !== null;
  const isVideoTrack = currentTrack?.mediaKind === 'video';
  const showingVideo = Boolean(isVideoTrack && deckVideoMode);
  const presetDisplay =
    dsp.preset === 'Custom' ? 'Custom' : t(PRESET_LABEL_KEY[dsp.preset]);

  const handleCyclePreset = () => {
    const idx = DSP_PRESET_ORDER.indexOf(dsp.preset as (typeof DSP_PRESET_ORDER)[number]);
    const next = DSP_PRESET_ORDER[(idx + 1) % DSP_PRESET_ORDER.length];
    applyDspPreset(next);
  };

  const handleSaveMedia = () => {
    if (!currentTrack) {
      pushToast('Empty deck — paste a link or drop an MP3/MP4 first', 'info');
      return;
    }
    const ext = isVideoTrack ? 'mp4' : 'mp3';
    if (currentTrack.downloadUrl) {
      const a = document.createElement('a');
      a.href = currentTrack.downloadUrl;
      a.download = `${currentTrack.title.replace(/[^a-zA-Z0-9_-]+/g, '_')}.${ext}`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      pushToast(`Saving "${currentTrack.title}.${ext}"`, 'success');
    } else {
      pushToast(`Paste a link or upload a file to export .${ext} files`, 'info');
    }
  };

  return (
    <AnimatePresence>
      {stageModeOpen && (
        <motion.div
          role="dialog"
          aria-modal="true"
          aria-label="YOUR MUSIC Cinema Stage Visualizer"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.24 }}
          className="fixed inset-0 z-50 flex h-[100dvh] flex-col overflow-hidden bg-[#060608]/96 text-white backdrop-blur-2xl"
        >
          {/* Ambient Top & Bottom Studio Orange Concert Glow */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'radial-gradient(60% 45% at 50% 45%, rgba(255, 93, 10, 0.12) 0%, rgba(0, 0, 0, 0) 70%)',
            }}
          />

          {/* Top Floating Glass HUD */}
          <header className="relative z-20 flex flex-col gap-2.5 px-4 pt-4 pb-2 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-3 sm:px-6 sm:pt-5">
            <div className="flex min-w-0 items-center justify-between gap-2 sm:contents">
              {/* Track Info (Right-Click for Track Context Menu) */}
              <div
                onContextMenu={(e) => {
                  if (currentTrack) openTrackContextMenu(currentTrack.id, e);
                }}
                className={`flex min-w-0 items-center gap-3 sm:gap-3.5 ${
                  currentTrack ? 'cursor-context-menu' : ''
                }`}
              >
                <div className="relative flex h-10 w-10 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-white/15 bg-[#151519] shadow-lg sm:h-11 sm:w-11">
                  {currentTrack ? (
                    <img
                      src={currentTrack.coverUrl}
                      alt={currentTrack.title}
                      loading="lazy"
                      decoding="async"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <span className="h-4 w-4 rounded-full border-2 border-[#FF5D0A]/60" />
                  )}
                </div>
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <h2 className="font-display truncate text-[16px] font-bold tracking-tight text-white sm:text-[18px]">
                      {currentTrack ? currentTrack.title : t('deck.emptyDeck')}
                    </h2>
                    {currentTrack && (
                      <button
                        type="button"
                        onClick={() => void toggleFavorite(currentTrack.id)}
                        aria-label={t('menu.favorite')}
                        className={`cursor-pointer transition ${
                          currentTrack.favorite ? 'text-[#FF5D0A]' : 'text-white/40 hover:text-white'
                        }`}
                      >
                        <Heart
                          className="h-4 w-4"
                          fill={currentTrack.favorite ? 'currentColor' : 'none'}
                        />
                      </button>
                    )}
                  </div>
                  <p className="truncate text-[11.5px] text-white/55 sm:text-[12px]">
                    {currentTrack
                      ? `${currentTrack.artist}${currentTrack.bpm && currentTrack.bpm > 0 ? ` · ${currentTrack.bpm} BPM` : ''} · ${t('deck.fx')}: ${presetDisplay}`
                      : t('deck.emptySubtitle')}
                  </p>
                </div>
              </div>

              {/* Mobile Close Button */}
              <button
                type="button"
                onClick={() => setStageModeOpen(false)}
                aria-label={t('deck.closeStage')}
                className="liquid-glass-dark glass-on-dark flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/85 transition hover:text-white active:scale-95 sm:hidden"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Center Mode Switcher (includes Video tab for video edits) */}
            <div className="glass-on-dark studio-scroll-x flex max-w-full items-center gap-1 rounded-full p-1">
              {isVideoTrack && (
                <button
                  type="button"
                  onClick={() => setDeckVideoMode(true)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition sm:px-3.5 sm:text-[12px] ${
                    showingVideo
                      ? 'liquid-glass-accent bg-[#FF5D0A] text-white shadow-[0_4px_16px_rgba(255,93,10,0.45)]'
                      : 'text-white/65 hover:text-white'
                  }`}
                >
                  <Film className="h-3.5 w-3.5" />
                  <span>{t('deck.vizVideo')}</span>
                </button>
              )}
              {VISUALIZER_MODES.map((m) => {
                const active = !showingVideo && visualizerMode === m.id;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setDeckVideoMode(false);
                      setVisualizerMode(m.id);
                    }}
                    className={`shrink-0 cursor-pointer whitespace-nowrap rounded-full px-3 py-1.5 text-[11.5px] font-semibold transition sm:px-3.5 sm:text-[12px] ${
                      active
                        ? 'liquid-glass-accent bg-[#FF5D0A] text-white shadow-[0_4px_16px_rgba(255,93,10,0.45)]'
                        : 'text-white/65 hover:text-white'
                    }`}
                  >
                    {t(VIZ_LABEL_KEY[m.id])}
                  </button>
                );
              })}
            </div>

            {/* Desktop/Tablet Right Close Controls */}
            <div className="hidden items-center gap-2.5 sm:flex">
              <span className="hidden rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 font-mono text-[10.5px] text-white/45 md:inline-block">
                {t('deck.escToExit')}
              </span>
              <button
                type="button"
                onClick={() => setStageModeOpen(false)}
                aria-label={t('deck.closeStage')}
                className="liquid-glass-dark glass-on-dark flex h-10 w-10 cursor-pointer items-center justify-center rounded-full text-white/85 transition hover:text-white active:scale-95"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </header>

          {/* Center Oversized Audio-Reactive Stage Canvas or Fullscreen Video Viewport */}
          <div className="relative z-10 min-h-0 flex-1 px-4 py-2">
            {showingVideo ? (
              <div className="h-full w-full overflow-hidden rounded-[24px] border border-white/10 bg-black">
                <VideoDeckViewport fullscreen />
              </div>
            ) : (
              <VinylTurntableCanvas
                mode={visualizerMode}
                coverUrl={currentTrack?.coverUrl ?? null}
                isPlaying={Boolean(hasTrack && isPlaying)}
                speed={dsp.speed}
                onScratchDelta={hasTrack ? nudgeScratch : undefined}
                onTogglePlay={hasTrack ? togglePlay : undefined}
                stageMode
              />
            )}
          </div>

          {/* Bottom Floating Glass Transport Dock */}
          <footer className="relative z-20 mx-auto w-full max-w-[820px] px-3 pb-4 sm:px-6 sm:pb-6">
            <div className="glass-on-dark rounded-[24px] p-3 shadow-[0_24px_64px_rgba(0,0,0,0.65)] sm:rounded-[26px] sm:p-4">
              <WaveformScrubber compact />

              <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2.5 sm:mt-3 sm:gap-3">
                {/* Left: Shuffle + Repeat + Quick FX Preset Cycle */}
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={toggleShuffle}
                    aria-label="Toggle shuffle"
                    className={`liquid-glass-dark flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition ${
                      shuffle
                        ? 'border-[#FF5D0A]/65 bg-[#FF5D0A]/20 text-[#FF8C42]'
                        : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
                    }`}
                  >
                    <Shuffle className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    onClick={cycleRepeat}
                    aria-label="Cycle repeat mode"
                    className={`liquid-glass-dark flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition ${
                      repeatMode !== 'off'
                        ? 'border-[#FF5D0A]/65 bg-[#FF5D0A]/20 text-[#FF8C42]'
                        : 'border-white/10 bg-white/[0.04] text-white/65 hover:text-white'
                    }`}
                  >
                    {repeatMode === 'one' ? (
                      <Repeat1 className="h-3.5 w-3.5" />
                    ) : (
                      <Repeat className="h-3.5 w-3.5" />
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={handleCyclePreset}
                    className="liquid-glass-dark inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.04] px-3 text-[11.5px] font-semibold text-white/80 transition hover:border-[#FF5D0A]/50 hover:text-white"
                  >
                    <Sliders className="h-3.5 w-3.5 text-[#FF5D0A]" />
                    <span>{presetDisplay}</span>
                  </button>
                </div>

                {/* Center: Main Transport */}
                <div className="flex items-center gap-3.5">
                  <button
                    type="button"
                    disabled={!hasTrack}
                    onClick={playPrev}
                    aria-label="Previous track"
                    className="liquid-glass-dark flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-white transition hover:bg-white/15 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <SkipBack className="h-4 w-4 fill-current" />
                  </button>
                  <button
                    type="button"
                    disabled={!hasTrack}
                    onClick={togglePlay}
                    aria-label={isPlaying ? 'Pause' : 'Play'}
                    className="liquid-glass-accent flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-gradient-to-b from-[#FF6E24] to-[#E84900] text-white shadow-[0_10px_28px_rgba(255,93,10,0.52)] transition hover:scale-105 active:scale-95 disabled:cursor-not-allowed disabled:opacity-45"
                  >
                    {isPlaying ? (
                      <Pause className="h-5 w-5 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-5 w-5 fill-current" />
                    )}
                  </button>
                  <button
                    type="button"
                    disabled={!hasTrack}
                    onClick={playNext}
                    aria-label="Next track"
                    className="liquid-glass-dark flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-white/[0.06] text-white transition hover:bg-white/15 active:scale-95 disabled:cursor-not-allowed disabled:opacity-40"
                  >
                    <SkipForward className="h-4 w-4 fill-current" />
                  </button>
                </div>

                {/* Right: Volume + Save MP3/MP4 */}
                <div className="flex items-center gap-2.5">
                  <div className="flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3 py-1.5">
                    <button
                      type="button"
                      onClick={toggleMute}
                      aria-label={muted ? 'Unmute' : 'Mute'}
                      className="cursor-pointer text-white/75 hover:text-white"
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
                      aria-label="Stage Master Volume"
                      className="studio-range w-20"
                    />
                  </div>

                  <button
                    type="button"
                    onClick={handleSaveMedia}
                    className="liquid-glass-dark inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.06] px-3 text-[11.5px] font-semibold text-white/85 transition hover:border-white/25 hover:text-white"
                  >
                    <Download className="h-3.5 w-3.5 text-[#FF5D0A]" />
                    <span>{isVideoTrack ? '.MP4' : '.MP3'}</span>
                  </button>
                </div>
              </div>
            </div>
          </footer>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
