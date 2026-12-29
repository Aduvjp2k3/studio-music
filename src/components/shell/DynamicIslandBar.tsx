import React, { useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Check,
  ChevronDown,
  ClipboardPaste,
  Disc3,
  Download,
  FolderSearch,
  Heart,
  Loader2,
  Maximize2,
  Pause,
  Play,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { usePlaybackProgress } from '../../context/PlaybackProgressContext';
import { useStudio } from '../../context/StudioContext';
import type { NotificationItem } from '../../types/studio';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

const NOTIF_ICON: Record<NotificationItem['type'], React.ReactNode> = {
  download: <Download className="h-3.5 w-3.5 text-[#FF5D0A]" />,
  upload: <Upload className="h-3.5 w-3.5 text-[#3B82F6]" />,
  fx: <SlidersHorizontal className="h-3.5 w-3.5 text-[#357A19]" />,
  system: <Sparkles className="h-3.5 w-3.5 text-[#111112]" />,
};

export const DynamicIslandBar: React.FC = () => {
  const {
    activeTab,
    tracks,
    currentTrack,
    currentTrackId,
    selectTrack,
    playNext,
    playPrev,
    isPlaying,
    togglePlay,
    toggleFavorite,
    uploadLocalFiles,
    pasteFromClipboard,
    downloadJobs,
    dsp,
    setStageModeOpen,
    setActiveTab,
    notifications,
    unreadNotificationsCount,
    markAllNotificationsRead,
    markNotificationRead,
    isScanningDevice,
    scanDeviceMusic,
    t,
  } = useStudio();
  const { currentTime, duration, seekTo, setIsSeeking } = usePlaybackProgress();

  const [expanded, setExpanded] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const notifRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const activeJob = useMemo(
    () =>
      downloadJobs.find(
        (j) => j.status === 'queued' || j.status === 'fetching' || j.status === 'converting',
      ) ?? null,
    [downloadJobs],
  );

  const activeJobsCount = useMemo(
    () =>
      downloadJobs.filter(
        (j) => j.status === 'queued' || j.status === 'fetching' || j.status === 'converting',
      ).length,
    [downloadJobs],
  );

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setExpanded(false);
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void uploadLocalFiles(e.target.files);
      e.target.value = '';
    }
  };

  const handleNotificationClick = (item: NotificationItem) => {
    markNotificationRead(item.id);
    if (item.trackId) {
      selectTrack(item.trackId, true);
      setActiveTab('deck');
    } else if (item.type === 'fx') {
      setActiveTab('fx');
    } else if (item.type === 'download' || item.type === 'upload') {
      setActiveTab('vault');
    }
    setNotifOpen(false);
  };

  const effectiveBpm =
    currentTrack?.bpm && currentTrack.bpm > 0
      ? Math.round(currentTrack.bpm * dsp.speed)
      : null;
  const spinDurationSec = (4.2 / Math.max(0.55, Math.min(1.45, dsp.speed))).toFixed(2);

  if (activeTab === 'deck') {
    return null;
  }

  return (
    <div className="relative z-50 flex w-full items-center justify-between gap-2.5 lg:hidden">
      {/* Hidden Multi-File Audio Picker for 1-Tap Upload inside Dynamic Island */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
        multiple
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Left: Compact Circular Paste Link Button */}
      <button
        type="button"
        onClick={() => void pasteFromClipboard()}
        aria-label={t('topbar.pasteLink')}
        title={t('topbar.pasteLink')}
        className="flex h-10 w-10 shrink-0 cursor-pointer items-center justify-center rounded-full border border-white/10 bg-[#111113] text-[#FF6A1A] shadow-[0_6px_18px_rgba(0,0,0,0.2)] transition hover:bg-[#1C1C20] active:scale-95"
      >
        <ClipboardPaste className="h-[17px] w-[17px]" />
      </button>

      {/* Center: Interactive Spring-Morphing Dynamic Island Pill */}
      <motion.div
        role="button"
        tabIndex={0}
        aria-expanded={expanded}
        aria-label="Open interactive Dynamic Island player"
        onClick={() => {
          setNotifOpen(false);
          setExpanded((v) => !v);
        }}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            setNotifOpen(false);
            setExpanded((v) => !v);
          }
        }}
        whileTap={{ scale: 0.97 }}
        className="mx-auto flex h-[44px] min-w-0 flex-1 max-w-[268px] cursor-pointer items-center justify-between gap-2 rounded-full border border-white/10 bg-[#0A0A0B] pr-2 pl-2 text-white shadow-[0_10px_28px_rgba(0,0,0,0.28)] select-none sm:max-w-[320px]"
      >
        {/* Left Island Status Orb / Cover Art */}
        {isScanningDevice ? (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FF5D0A]/25 text-[#FF6A1A] shadow-[0_0_14px_rgba(255,93,10,0.45)]">
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          </span>
        ) : activeJob ? (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FF5D0A]/20 text-[#FF6A1A]">
            <Download className="h-3.5 w-3.5 animate-pulse" />
          </span>
        ) : currentTrack ? (
          <img
            src={currentTrack.coverUrl}
            alt={currentTrack.title}
            loading="lazy"
            decoding="async"
            style={isPlaying ? { animationDuration: `${spinDurationSec}s` } : undefined}
            className={`h-7 w-7 shrink-0 rounded-full object-cover ring-1 ring-white/25 ${
              isPlaying ? 'animate-vinyl-spin' : ''
            }`}
          />
        ) : (
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-[#FF5D0A]/18 text-[#FF5D0A] shadow-[0_0_12px_rgba(255,93,10,0.35)]">
            <Disc3 className="h-4 w-4" />
          </span>
        )}

        {/* Center Compact Status / Track Title */}
        <div className="min-w-0 flex-1 text-left">
          {isScanningDevice ? (
            <div className="truncate text-[12px] font-semibold tracking-[-0.01em] text-[#FF8A4C]">
              {t('island.scanning')}
            </div>
          ) : activeJob ? (
            <div className="flex items-center gap-1.5">
              <span className="truncate text-[12px] font-semibold tracking-[-0.01em] text-white tabular-nums">
                {t('island.downloading')} {Math.round(activeJob.progress)}%
              </span>
            </div>
          ) : currentTrack ? (
            <div className="min-w-0">
              <div className="truncate text-[12px] leading-tight font-semibold tracking-[-0.01em] text-white">
                {currentTrack.title}
              </div>
              <div className="truncate text-[9.5px] leading-tight text-white/50 tabular-nums">
                {currentTrack.artist} · {formatTime(currentTime)}
              </div>
            </div>
          ) : (
            <div className="truncate text-[12px] font-semibold tracking-[-0.01em] text-white/95">
              {t('island.compactEmpty')}
            </div>
          )}
        </div>

        {/* Right Compact Visualizer + Quick Play/Pause */}
        <div className="flex shrink-0 items-center gap-1.5">
          {isPlaying && (
            <span aria-hidden="true" className="flex h-3 items-end gap-[2px] px-0.5">
              <span className="animate-eq-1 h-full w-[2px] rounded-full bg-[#FF5D0A]" />
              <span className="animate-eq-2 h-full w-[2px] rounded-full bg-[#FF5D0A]" />
              <span className="animate-eq-3 h-full w-[2px] rounded-full bg-[#FF5D0A]" />
            </span>
          )}

          {currentTrack ? (
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                togglePlay();
              }}
              aria-label={isPlaying ? 'Pause playback' : 'Start playback'}
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full bg-[#FF5D0A] text-white shadow-[0_0_12px_rgba(255,93,10,0.45)] transition hover:bg-[#FF6A1A] active:scale-90"
            >
              {isPlaying ? (
                <Pause className="h-3.5 w-3.5 fill-current" />
              ) : (
                <Play className="ml-0.5 h-3.5 w-3.5 fill-current" />
              )}
            </button>
          ) : (
            <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-white/75">
              <ChevronDown
                className={`h-3.5 w-3.5 transition-transform duration-200 ${
                  expanded ? 'rotate-180' : ''
                }`}
              />
            </span>
          )}
        </div>
      </motion.div>

      {/* Right: Compact Circular Notification Bell */}
      <div ref={notifRef} className="relative shrink-0">
        <button
          type="button"
          onClick={() => {
            setExpanded(false);
            setNotifOpen((o) => !o);
          }}
          aria-label="YOUR MUSIC notifications and downloads"
          aria-expanded={notifOpen}
          className="relative flex h-10 w-10 cursor-pointer items-center justify-center rounded-full border border-black/[0.04] bg-white text-[#111112] shadow-[0_4px_14px_rgba(0,0,0,0.06)] transition hover:bg-neutral-50 active:scale-95"
        >
          <Bell className="h-[17px] w-[17px] stroke-[1.85]" />
          {(unreadNotificationsCount > 0 || activeJobsCount > 0) && (
            <span
              aria-label={`${unreadNotificationsCount} unread notifications`}
              className={`absolute top-[9px] right-[10px] h-[7px] w-[7px] rounded-full bg-[#FF5D0A] ring-[1.5px] ring-white ${
                activeJobsCount > 0 ? 'animate-pulse' : ''
              }`}
            />
          )}
        </button>

        <AnimatePresence>
          {notifOpen && (
            <motion.div
              initial={{ opacity: 0, y: 10, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 6, scale: 0.96 }}
              transition={{ duration: 0.16 }}
              className="fixed top-[calc(env(safe-area-inset-top,0px)+64px)] right-3 z-50 w-[min(340px,calc(100vw-24px))] rounded-[24px] border border-black/[0.06] bg-white p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.16)]"
            >
              <div className="mb-2.5 flex items-center justify-between px-1">
                <div className="flex items-center gap-2">
                  <span className="font-display text-sm font-semibold text-[#111112]">
                    {t('topbar.notifications')}
                  </span>
                  {unreadNotificationsCount > 0 && (
                    <span className="rounded-full bg-[#FFF0E8] px-2 py-0.5 text-[10.5px] font-semibold text-[#FF5D0A]">
                      {unreadNotificationsCount}
                    </span>
                  )}
                </div>
                {unreadNotificationsCount > 0 && (
                  <button
                    type="button"
                    onClick={markAllNotificationsRead}
                    className="flex cursor-pointer items-center gap-1 text-[11.5px] font-medium text-[#76767E] transition hover:text-[#111112]"
                  >
                    <Check className="h-3 w-3" />
                    {t('topbar.markAllRead')}
                  </button>
                )}
              </div>

              {activeJobsCount > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setActiveTab('downloader');
                    setNotifOpen(false);
                  }}
                  className="mb-2 flex w-full cursor-pointer items-center justify-between rounded-2xl bg-[#0D0D0E] px-3 py-2 text-left text-xs text-white transition hover:bg-[#19191E]"
                >
                  <span className="flex items-center gap-2 font-medium">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-[#FF5D0A]" />
                    {activeJobsCount} MP3 download{activeJobsCount > 1 ? 's' : ''} in progress
                  </span>
                  <span className="text-[11px] font-semibold text-[#FF6A1A]">View →</span>
                </button>
              )}

              <div className="studio-scroll-light flex max-h-[280px] flex-col gap-1.5">
                {notifications.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNotificationClick(item)}
                    className={`flex w-full cursor-pointer items-start gap-2.5 rounded-2xl p-2.5 text-left transition ${
                      item.unread
                        ? 'bg-[#FFF8F4] hover:bg-[#FFF0E7]'
                        : 'bg-transparent hover:bg-[#F6F6F7]'
                    }`}
                  >
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-white shadow-xs ring-1 ring-black/[0.05]">
                      {NOTIF_ICON[item.type]}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate text-[12.5px] font-semibold text-[#111112]">
                          {item.title}
                        </span>
                        <span className="shrink-0 text-[10.5px] text-[#8E8E96]">{item.time}</span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[11.5px] leading-snug text-[#76767E]">
                        {item.description}
                      </p>
                    </div>
                    {item.unread && (
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-[#FF5D0A]" />
                    )}
                  </button>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>

      {/* Expanded Interactive Spring-Morphing Dynamic Island Card (portaled to body so no page header can bleed through) */}
      {typeof document !== 'undefined' &&
        createPortal(
          <AnimatePresence>
            {expanded && (
              <>
                {/* Tap-to-close dim backdrop */}
                <motion.div
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.18 }}
                  onClick={() => setExpanded(false)}
                  className="fixed inset-0 z-[85] bg-black/55 backdrop-blur-[4px]"
                />

                {/* Floating Anodized Dark Dynamic Island Sheet */}
                <motion.div
                  role="dialog"
                  aria-modal="true"
                  aria-label="Expanded Dynamic Island Controls"
                  initial={{ opacity: 0, y: -14, scale: 0.86 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: -12, scale: 0.88 }}
                  transition={{ type: 'spring', stiffness: 430, damping: 30 }}
                  className="fixed inset-x-3 top-[calc(env(safe-area-inset-top,0px)+12px)] z-[90] mx-auto max-w-[440px] origin-top rounded-[30px] border border-white/12 bg-[#0A0A0B]/98 p-4 text-white shadow-[0_24px_60px_rgba(0,0,0,0.6)] backdrop-blur-2xl"
                >
              {/* Active Download Live Progress Strip */}
              {activeJob && (
                <div className="mb-3 rounded-2xl border border-[#FF5D0A]/30 bg-[#FF5D0A]/10 p-3">
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <span className="flex min-w-0 items-center gap-2 font-semibold text-white">
                      <span className="h-2 w-2 shrink-0 animate-pulse rounded-full bg-[#FF5D0A]" />
                      <span className="truncate">{activeJob.title || activeJob.stage}</span>
                    </span>
                    <span className="shrink-0 font-mono text-[11px] font-bold text-[#FF7A33] tabular-nums">
                      {Math.round(activeJob.progress)}%
                    </span>
                  </div>
                  <div className="mt-1 text-[10.5px] text-white/60">{activeJob.stage}</div>
                  <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      style={{ width: `${Math.min(100, Math.max(6, activeJob.progress))}%` }}
                      className="h-full rounded-full bg-gradient-to-r from-[#FF5D0A] to-[#FF8A4C] transition-all duration-300"
                    />
                  </div>
                </div>
              )}

              {currentTrack ? (
                <>
                  {/* Track Identity Header */}
                  <div className="flex items-center gap-3">
                    <div className="relative h-[52px] w-[52px] shrink-0 overflow-hidden rounded-2xl ring-1 ring-white/15">
                      <img
                        src={currentTrack.coverUrl}
                        alt={currentTrack.title}
                        loading="lazy"
                        decoding="async"
                        className="h-full w-full object-cover"
                      />
                    </div>

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <h3 className="truncate font-display text-[15px] font-bold tracking-[-0.01em] text-white">
                          {currentTrack.title}
                        </h3>
                        {effectiveBpm && (
                          <span className="shrink-0 rounded-full bg-white/10 px-2 py-[2px] text-[10px] font-semibold text-white/75 tabular-nums">
                            {effectiveBpm} BPM
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 truncate text-xs text-white/55">
                        {currentTrack.artist}
                      </p>
                    </div>

                    <div className="flex shrink-0 items-center gap-1.5">
                      {isPlaying && (
                        <span
                          aria-hidden="true"
                          className="mr-0.5 flex h-4 items-end gap-[2.5px]"
                        >
                          <span className="animate-eq-1 h-full w-[2.5px] rounded-full bg-[#FF5D0A]" />
                          <span className="animate-eq-2 h-full w-[2.5px] rounded-full bg-[#FF5D0A]" />
                          <span className="animate-eq-3 h-full w-[2.5px] rounded-full bg-[#FF5D0A]" />
                        </span>
                      )}
                      <button
                        type="button"
                        onClick={() => void toggleFavorite(currentTrack.id)}
                        aria-label={currentTrack.favorite ? 'Remove favorite' : 'Favorite track'}
                        className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition ${
                          currentTrack.favorite
                            ? 'bg-[#FF5D0A]/20 text-[#FF5D0A]'
                            : 'bg-white/[0.08] text-white/70 hover:text-white'
                        }`}
                      >
                        <Heart
                          className={`h-4 w-4 ${currentTrack.favorite ? 'fill-current' : ''}`}
                        />
                      </button>
                    </div>
                  </div>

                  {/* Interactive Scrubbable Progress Bar */}
                  <div className="mt-4">
                    <input
                      type="range"
                      min={0}
                      max={Math.max(duration, 1)}
                      step={0.1}
                      value={Math.min(currentTime, Math.max(duration, 1))}
                      onPointerDown={() => setIsSeeking(true)}
                      onPointerUp={() => setIsSeeking(false)}
                      onPointerCancel={() => setIsSeeking(false)}
                      onChange={(e) => seekTo(Number(e.target.value))}
                      aria-label="Seek track position"
                      className="studio-range w-full"
                    />
                    <div className="mt-1 flex items-center justify-between text-[10.5px] font-medium text-white/45 tabular-nums">
                      <span>{formatTime(currentTime)}</span>
                      <span>{formatTime(duration)}</span>
                    </div>
                  </div>

                  {/* Tactile Transport Row */}
                  <div className="mt-2.5 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        setExpanded(false);
                        setStageModeOpen(true);
                      }}
                      aria-label="Open Cinema Stage"
                      title="Cinema Stage"
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white/75 transition hover:bg-white/15 hover:text-white"
                    >
                      <Maximize2 className="h-4 w-4" />
                    </button>

                    <div className="flex items-center gap-3">
                      <button
                        type="button"
                        onClick={playPrev}
                        aria-label="Previous track"
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white transition hover:bg-white/15 active:scale-95"
                      >
                        <SkipBack className="h-4 w-4 fill-current" />
                      </button>

                      <button
                        type="button"
                        onClick={togglePlay}
                        aria-label={isPlaying ? 'Pause' : 'Play'}
                        className="flex h-12 w-12 cursor-pointer items-center justify-center rounded-full bg-[#FF5D0A] text-white shadow-[0_0_24px_rgba(255,93,10,0.5)] transition hover:bg-[#FF6A1A] active:scale-95"
                      >
                        {isPlaying ? (
                          <Pause className="h-5 w-5 fill-current" />
                        ) : (
                          <Play className="ml-0.5 h-5 w-5 fill-current" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={playNext}
                        aria-label="Next track"
                        className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white transition hover:bg-white/15 active:scale-95"
                      >
                        <SkipForward className="h-4 w-4 fill-current" />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      aria-label="Upload MP3"
                      title="Upload MP3"
                      className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white/75 transition hover:bg-white/15 hover:text-white"
                    >
                      <Upload className="h-4 w-4" />
                    </button>
                  </div>

                  {/* Quick Horizontal Track Switcher Pills */}
                  {tracks.length > 1 && (
                    <div className="studio-scroll-x mt-3.5 flex items-center gap-1.5 border-t border-white/[0.07] pt-3">
                      {tracks.slice(0, 8).map((t) => {
                        const active = t.id === currentTrackId;
                        return (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => selectTrack(t.id, true)}
                            className={`flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full pr-3 pl-1 text-[11px] font-semibold transition ${
                              active
                                ? 'bg-white text-[#111112] shadow-sm'
                                : 'bg-white/[0.08] text-white/75 hover:bg-white/15 hover:text-white'
                            }`}
                          >
                            <img
                              src={t.coverUrl}
                              alt={t.title}
                              loading="lazy"
                              decoding="async"
                              className="h-6 w-6 rounded-full object-cover"
                            />
                            <span className="max-w-[100px] truncate">{t.title}</span>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </>
              ) : (
                /* Empty Dynamic Island State */
                <div className="py-1 text-center">
                  <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#FF5D0A]/18 text-[#FF5D0A] shadow-[0_0_24px_rgba(255,93,10,0.3)]">
                    <Disc3 className="h-6 w-6" />
                  </div>
                  <h3 className="mt-2.5 font-display text-[15.5px] font-bold text-white">
                    {t('island.readyTitle')}
                  </h3>
                  <p className="mt-0.5 text-xs text-white/55">
                    {t('island.readySubtitle')}
                  </p>
                  <button
                    type="button"
                    disabled={isScanningDevice}
                    onClick={() => void scanDeviceMusic()}
                    className="mt-4 flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-[#FF5D0A] px-4 text-xs font-bold text-white shadow-[0_8px_20px_rgba(255,93,10,0.38)] transition hover:bg-[#FF6A1A] disabled:opacity-65"
                  >
                    {isScanningDevice ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <FolderSearch className="h-4 w-4" />
                    )}
                    <span>{isScanningDevice ? t('deck.scanning') : t('deck.scanDevice')}</span>
                  </button>
                  <div className="mt-2.5 grid grid-cols-2 gap-2.5">
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/12 bg-white/[0.08] px-4 text-xs font-semibold text-white transition hover:bg-white/15"
                    >
                      <Upload className="h-3.5 w-3.5 text-[#FF6A1A]" />
                      <span>{t('vault.uploadMp3')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        void pasteFromClipboard();
                      }}
                      className="flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full border border-white/12 bg-white/[0.08] px-4 text-xs font-semibold text-white transition hover:bg-white/15"
                    >
                      <ClipboardPaste className="h-3.5 w-3.5 text-[#FF6A1A]" />
                      <span>{t('deck.pasteLink')}</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Bottom Collapse Pill */}
              <div className="mt-3.5 flex justify-center">
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label={t('island.close')}
                  className="inline-flex h-7 cursor-pointer items-center gap-1 rounded-full bg-white/[0.08] px-3.5 text-[11px] font-medium text-white/65 transition hover:bg-white/15 hover:text-white"
                >
                  <X className="h-3 w-3" />
                  <span>{t('island.close')}</span>
                </button>
              </div>
              </motion.div>
            </>
          )}
        </AnimatePresence>,
        document.body,
      )}
    </div>
  );
};
