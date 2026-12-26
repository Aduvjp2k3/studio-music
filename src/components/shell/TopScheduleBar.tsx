import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Check,
  ChevronRight,
  ClipboardPaste,
  Download,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { NotificationItem, StudioTrack } from '../../types/studio';
import { DynamicIslandBar } from './DynamicIslandBar';

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '00:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

const NOTIF_ICON: Record<NotificationItem['type'], React.ReactNode> = {
  download: <Download className="h-3.5 w-3.5 text-[#FF5D0A]" />,
  upload: <Upload className="h-3.5 w-3.5 text-[#3B82F6]" />,
  fx: <SlidersHorizontal className="h-3.5 w-3.5 text-[#357A19]" />,
  system: <Sparkles className="h-3.5 w-3.5 text-[#111112]" />,
};

export const TopScheduleBar: React.FC = () => {
  const {
    tracks,
    currentTrackId,
    selectTrack,
    playNext,
    isPlaying,
    currentTime,
    duration,
    pasteFromClipboard,
    downloadJobs,
    setActiveTab,
    notifications,
    unreadNotificationsCount,
    markAllNotificationsRead,
    markNotificationRead,
    trackContextMenu,
    openTrackContextMenu,
    settings,
    toggleTheme,
    language,
    toggleLanguage,
    t,
  } = useStudio();

  const [notifOpen, setNotifOpen] = useState(false);
  const [hoveredTrackId, setHoveredTrackId] = useState<string | null>(null);

  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleOutside = (e: MouseEvent) => {
      const target = e.target as Node;
      if (notifRef.current && !notifRef.current.contains(target)) setNotifOpen(false);
    };
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setNotifOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleKey);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleKey);
    };
  }, []);

  // Show up to 5 tracks on the vibrant orange queue timeline, always keeping currentTrack visible
  const queueTracks: StudioTrack[] = useMemo(() => {
    if (tracks.length <= 5) return tracks;
    const activeIdx = tracks.findIndex((t) => t.id === currentTrackId);
    if (activeIdx < 0 || activeIdx < 5) return tracks.slice(0, 5);
    return [...tracks.slice(0, 4), tracks[activeIdx]];
  }, [tracks, currentTrackId]);

  const activeJobsCount = useMemo(
    () =>
      downloadJobs.filter(
        (j) => j.status === 'queued' || j.status === 'fetching' || j.status === 'converting',
      ).length,
    [downloadJobs],
  );

  // Compute live playhead position across the orange bar (6%..94%)
  const progress = duration > 0 ? Math.min(1, Math.max(0, currentTime / duration)) : 0;
  const activeQueueIdx = Math.max(
    0,
    queueTracks.findIndex((t) => t.id === currentTrackId),
  );
  const defaultRestingPercent =
    queueTracks.length > 0
      ? Math.min(82, Math.max(11, ((activeQueueIdx + 0.35) / queueTracks.length) * 100))
      : 16;
  const playheadPercent =
    currentTime > 0.2 ? 6 + progress * 88 : defaultRestingPercent;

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

  return (
    <header className="relative z-40 w-full">
      {/* Mobile & Tablet (< lg): Interactive Spring-Morphing Dynamic Island Bar */}
      <DynamicIslandBar />

      {/* Desktop (lg+): Iconic Full-Rounded Dark Capsule & Vibrant Orange Track Queue */}
      <div className="hidden w-full items-center gap-5 lg:flex">
        {/* Far-left subtle YOUR MUSIC vinyl/clock mini-mark aligned with LeftNavRail */}
        <div className="flex w-[52px] shrink-0 items-center justify-center">
        <button
          type="button"
          onClick={() => setActiveTab('deck')}
          title="YOUR MUSIC — Personal Music Deck"
          aria-label="YOUR MUSIC Deck Home"
          className="group flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.06)] ring-1 ring-black/[0.06] transition duration-200 hover:scale-105 hover:ring-[#FF5D0A]/45"
        >
          <svg
            viewBox="0 0 28 28"
            className={`h-[22px] w-[22px] transition-transform duration-500 ${
              isPlaying ? 'animate-vinyl-spin' : 'group-hover:rotate-45'
            }`}
            fill="none"
            aria-hidden="true"
          >
            <circle cx="14" cy="14" r="10.5" stroke="currentColor" strokeWidth="1.9" />
            <circle cx="14" cy="14" r="6.4" stroke="currentColor" strokeOpacity="0.24" strokeWidth="1" />
            <path
              d="M14 8.2V14L17.8 16.2"
              stroke="currentColor"
              strokeWidth="1.9"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
            <circle cx="14" cy="14" r="2" fill="#FF5D0A" />
          </svg>
        </button>
      </div>

      {/* Center Iconic Full-Rounded Dark Charcoal Live Deck Capsule */}
      <div className="mr-auto flex h-[48px] min-w-0 flex-1 max-w-[1140px] items-center gap-1.5 rounded-full bg-[#0D0D0E] pr-1.5 pl-2 shadow-[0_12px_30px_rgba(0,0,0,0.14)] sm:h-[54px] sm:gap-2.5 sm:pr-2.5 sm:pl-4 lg:h-[58px] lg:gap-3 lg:pl-5">
        {/* Left Label */}
        <button
          type="button"
          onClick={() => setActiveTab('deck')}
          className="hidden shrink-0 cursor-pointer items-center gap-2 select-none text-[13.5px] font-medium tracking-[-0.01em] text-white/95 transition hover:text-white md:flex"
        >
          <span
            className={`h-2 w-2 rounded-full transition ${
              isPlaying
                ? 'bg-[#FF5D0A] shadow-[0_0_8px_#FF5D0A] animate-pulse'
                : 'bg-white/35'
            }`}
          />
          <span>{t('topbar.liveDeck')}</span>
        </button>

        {/* Quick Clipboard Paste Pill Button */}
        <button
          type="button"
          onClick={() => void pasteFromClipboard()}
          title={t('topbar.pasteLink')}
          aria-label={t('topbar.pasteLink')}
          className="flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center gap-2 rounded-full bg-[#222225] text-[12.5px] font-medium text-white/95 transition hover:bg-[#2F2F35] active:scale-[0.98] sm:h-[38px] sm:w-auto sm:px-3.5"
        >
          <ClipboardPaste className="h-3.5 w-3.5 text-[#FF6A1A]" />
          <span className="hidden whitespace-nowrap sm:inline">{t('topbar.pasteLink')}</span>
        </button>

        {/* Vibrant Studio Orange Interactive Track Queue Timeline */}
        <div
          aria-label="Live track queue timeline"
          className="relative flex h-[36px] min-w-0 flex-1 items-center rounded-full bg-gradient-to-r from-[#FF5D0A] via-[#FF6616] to-[#FF5D0A] px-1 shadow-[inset_0_1px_1px_rgba(255,255,255,0.22)] sm:h-[42px] sm:px-1.5"
        >
          {/* Interactive Track Queue Pills */}
          <div className="studio-scroll-x relative z-10 flex w-full items-center gap-1.5 sm:gap-2 sm:overflow-visible">
            {queueTracks.length === 0 ? (
              <div className="flex w-full items-center justify-center truncate px-2 text-[11px] font-medium text-white/90 sm:text-[11.5px]">
                {t('topbar.emptyQueue')}
              </div>
            ) : (
              queueTracks.map((track) => {
                const isActive = track.id === currentTrackId;
                return (
                  <div
                    key={track.id}
                    className={`relative ${
                      isActive ? 'z-20 shrink-0' : 'z-10 shrink-0 sm:min-w-0 sm:flex-1'
                    }`}
                    onMouseEnter={() => setHoveredTrackId(track.id)}
                    onMouseLeave={() =>
                      setHoveredTrackId((curr) => (curr === track.id ? null : curr))
                    }
                  >
                    <motion.button
                      layout
                      type="button"
                      onClick={() => {
                        selectTrack(track.id, true);
                        setActiveTab('deck');
                      }}
                      onContextMenu={(e) => openTrackContextMenu(track.id, e)}
                      aria-pressed={isActive}
                      aria-label={`Play ${track.title} by ${track.artist}`}
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      className={
                        isActive
                          ? 'flex h-[28px] max-w-[138px] cursor-pointer items-center gap-1.5 rounded-full bg-white pr-2.5 pl-1 text-[11px] font-semibold tracking-[-0.01em] text-[#111112] shadow-[0_6px_16px_rgba(0,0,0,0.2)] transition-transform hover:scale-[1.02] sm:h-[34px] sm:max-w-[196px] sm:gap-2 sm:pr-3.5 sm:pl-1.5 sm:text-[12px]'
                          : 'flex h-[28px] w-[28px] cursor-pointer items-center justify-center gap-1.5 rounded-full bg-white/22 p-0.5 text-left transition-all hover:bg-white/32 sm:h-[32px] sm:w-full sm:min-w-[36px] sm:justify-start sm:pr-2 sm:pl-1'
                      }
                    >
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        className={`h-[22px] w-[22px] shrink-0 rounded-full object-cover sm:h-[26px] sm:w-[26px] ${
                          isActive ? 'ring-1 ring-black/10' : 'ring-1 ring-white/35'
                        }`}
                      />
                      {isActive ? (
                        <>
                          <span className="truncate whitespace-nowrap">{track.title}</span>
                          {isPlaying && (
                            <span
                              aria-hidden="true"
                              className="ml-0.5 flex h-2.5 shrink-0 items-end gap-[2px] sm:h-3"
                            >
                              <span className="animate-eq-1 h-full w-[2px] rounded-full bg-[#FF5D0A]" />
                              <span className="animate-eq-2 h-full w-[2px] rounded-full bg-[#FF5D0A]" />
                              <span className="animate-eq-3 h-full w-[2px] rounded-full bg-[#FF5D0A]" />
                            </span>
                          )}
                        </>
                      ) : (
                        <span className="hidden truncate text-[11px] font-medium text-white/85 xl:inline">
                          {track.title}
                        </span>
                      )}
                    </motion.button>

                    {/* Crisp Hover Tooltip for inactive queue pills (desktop hover only, hidden if context menu open) */}
                    <AnimatePresence>
                      {!isActive && !trackContextMenu && hoveredTrackId === track.id && (
                        <motion.div
                          initial={{ opacity: 0, y: 4 }}
                          animate={{ opacity: 1, y: 0 }}
                          exit={{ opacity: 0, y: 2 }}
                          transition={{ duration: 0.14 }}
                          className="pointer-events-none absolute top-full left-1/2 z-50 mt-2.5 hidden -translate-x-1/2 whitespace-nowrap rounded-xl border border-white/10 bg-[#0E0E0F] px-2.5 py-1.5 text-[11px] text-white shadow-xl sm:block"
                        >
                          <div className="font-semibold text-white">{track.title}</div>
                          <div className="text-[10px] text-white/65">
                            {track.artist} · {formatTime(track.duration)}
                          </div>
                        </motion.div>
                      )}
                    </AnimatePresence>
                  </div>
                );
              })
            )}
          </div>

          {/* Floating Black Live Playhead Pill (01:24) */}
          {queueTracks.length > 0 && (
            <div
              aria-label={`Playback position ${formatTime(currentTime)}`}
              style={{ left: `${playheadPercent}%` }}
              className="pointer-events-none absolute top-0 bottom-0 z-30 flex -translate-x-1/2 flex-col items-center transition-[left] duration-300 ease-linear"
            >
              <span className="-mt-[5px] rounded-full bg-[#0D0D0E] px-1.5 py-[1.5px] text-[8.5px] font-medium tracking-[-0.01em] text-white tabular-nums shadow-[0_3px_10px_rgba(0,0,0,0.3)] whitespace-nowrap sm:-mt-[6px] sm:px-2 sm:py-[2px] sm:text-[9.5px]">
                {formatTime(currentTime)}
              </span>
              <span className="w-[1.5px] flex-1 bg-[#0D0D0E]" />
              <span className="-mb-[2px] h-[5px] w-[5px] rounded-full bg-[#0D0D0E]" />
            </div>
          )}
        </div>

        {/* Right Next-Track Chevron Button Inside Black Capsule */}
        <button
          type="button"
          onClick={playNext}
          title={t('topbar.nextTrack')}
          aria-label={t('topbar.nextTrack')}
          className="flex h-[34px] w-[34px] shrink-0 cursor-pointer items-center justify-center rounded-full bg-[#222225] text-white/90 transition hover:bg-[#323236] hover:text-white active:scale-95 sm:h-[38px] sm:w-[38px]"
        >
          <ChevronRight className="h-4 w-4" />
        </button>
      </div>

      {/* Far-Right Utility Actions: Language Toggle, Theme Toggle & Activity Bell */}
      <div className="flex shrink-0 items-center gap-2">
        {/* 1-Tap EN / VI Language Toggle Pill */}
        <button
          type="button"
          onClick={toggleLanguage}
          title={t('topbar.switchLanguage')}
          aria-label={t('topbar.switchLanguage')}
          className="flex h-[46px] min-w-[46px] cursor-pointer items-center justify-center rounded-full border border-black/[0.04] bg-white px-3 font-display text-[12px] font-extrabold tracking-wider text-[#111112] shadow-[0_2px_12px_rgba(0,0,0,0.05)] transition hover:bg-neutral-50 hover:text-[#FF5D0A] hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] active:scale-95"
        >
          {language.toUpperCase()}
        </button>

        {/* 1-Tap Obsidian Black / Light Studio Theme Toggle */}
        <button
          type="button"
          onClick={toggleTheme}
          title={t('topbar.switchTheme')}
          aria-label={t('topbar.switchTheme')}
          className="flex h-[46px] w-[46px] cursor-pointer items-center justify-center rounded-full border border-black/[0.04] bg-white text-[#111112] shadow-[0_2px_12px_rgba(0,0,0,0.05)] transition hover:bg-neutral-50 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] active:scale-95"
        >
          {settings.theme === 'black' ? (
            <Sun className="h-[19px] w-[19px] stroke-[1.85] text-[#FF7A33]" />
          ) : (
            <Moon className="h-[18px] w-[18px] stroke-[1.85]" />
          )}
        </button>

        {/* White Circular Notification Bell */}
        <div ref={notifRef} className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            aria-label="YOUR MUSIC notifications and downloads"
            aria-expanded={notifOpen}
            className="relative flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-full border border-black/[0.03] bg-white text-[#111112] shadow-[0_2px_12px_rgba(0,0,0,0.05)] transition hover:bg-neutral-50 hover:shadow-[0_6px_18px_rgba(0,0,0,0.08)] sm:h-[46px] sm:w-[46px]"
          >
            <Bell className="h-[18px] w-[18px] stroke-[1.8] sm:h-[19px] sm:w-[19px]" />
            {(unreadNotificationsCount > 0 || activeJobsCount > 0) && (
              <span
                aria-label={`${unreadNotificationsCount} unread notifications`}
                className={`absolute top-[10px] right-[11px] h-[7px] w-[7px] rounded-full bg-[#FF5D0A] ring-[1.5px] ring-white sm:top-[11px] sm:right-[12px] ${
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
                className="fixed top-[68px] right-3 z-50 w-[min(340px,calc(100vw-24px))] rounded-[24px] border border-black/[0.06] bg-white p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.14)] sm:absolute sm:top-full sm:right-0 sm:mt-2.5"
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

                <div className="studio-scroll-light flex max-h-[290px] flex-col gap-1.5">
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
      </div>
      </div>
    </header>
  );
};
