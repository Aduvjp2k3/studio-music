import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Check,
  Download,
  Moon,
  SlidersHorizontal,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { NotificationItem } from '../../types/studio';
import { InstallPwaModal } from './InstallPwaModal';

const NOTIF_ICON: Record<NotificationItem['type'], React.ReactNode> = {
  download: <Download className="h-3.5 w-3.5 text-[#FF5D0A]" />,
  upload: <Upload className="h-3.5 w-3.5 text-[#3B82F6]" />,
  fx: <SlidersHorizontal className="h-3.5 w-3.5 text-[#357A19]" />,
  system: <Sparkles className="h-3.5 w-3.5 text-[#111112]" />,
};

export const StudioHeader: React.FC = () => {
  const {
    isPlaying,
    dsp,
    downloadJobs,
    selectTrack,
    setActiveTab,
    settings,
    toggleTheme,
    toggleLiquidGlass,
    language,
    toggleLanguage,
    notifications,
    unreadNotificationsCount,
    markAllNotificationsRead,
    markNotificationRead,
    t,
  } = useStudio();

  const [vinylHovered, setVinylHovered] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (notifRef.current && !notifRef.current.contains(e.target as Node)) {
        setNotifOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setNotifOpen(false);
    };
    document.addEventListener('mousedown', onOutside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onOutside);
      document.removeEventListener('keydown', onKey);
    };
  }, []);

  const shouldSpin = isPlaying || vinylHovered;
  const spinDurationSec = (4.2 / Math.max(0.55, Math.min(1.45, dsp.speed))).toFixed(2);

  const activeJobsCount = useMemo(
    () =>
      downloadJobs.filter(
        (j) => j.status === 'queued' || j.status === 'fetching' || j.status === 'converting',
      ).length,
    [downloadJobs],
  );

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
    <>
      {/* Ultra-compact Mobile Top Bar (< lg only; desktop lg+ uses TopScheduleBar) */}
      <header className="relative z-40 flex h-[48px] w-full items-center justify-between gap-2.5 lg:hidden">
        {/* Left: YOUR MUSIC Wordmark with Real-Time Spinning Vinyl O */}
        <button
          type="button"
          onClick={() => setActiveTab('deck')}
          onMouseEnter={() => setVinylHovered(true)}
          onMouseLeave={() => setVinylHovered(false)}
          aria-label="YOUR MUSIC Personal Music Deck"
          className="group flex shrink-0 cursor-pointer items-center whitespace-nowrap select-none"
        >
          <span className="font-display text-[22px] leading-none font-extrabold tracking-[-0.04em] text-[#111112] sm:text-[26px]">
            Y
          </span>
          {/* Custom SVG Orange Vinyl Record "O" — syncs speed to live playback & DSP speed */}
          <svg
            viewBox="0 0 44 44"
            style={shouldSpin ? { animationDuration: `${spinDurationSec}s` } : undefined}
            className={`mx-[1px] -mb-[1px] h-[20px] w-[20px] shrink-0 sm:h-[24px] sm:w-[24px] ${
              shouldSpin ? 'animate-vinyl-spin' : ''
            }`}
            aria-hidden="true"
          >
            <circle cx="22" cy="22" r="21.2" fill="#FF5D0A" />
            <circle cx="22" cy="22" r="16.4" fill="#111112" />
            <circle
              cx="22"
              cy="22"
              r="13.5"
              fill="none"
              stroke="rgba(255,255,255,0.14)"
              strokeWidth="0.7"
            />
            <circle
              cx="22"
              cy="22"
              r="10.6"
              fill="none"
              stroke="rgba(255,255,255,0.1)"
              strokeWidth="0.65"
            />
            <path
              d="M11.8 11.8 A14.4 14.4 0 0 1 22 7.6"
              fill="none"
              stroke="rgba(255,255,255,0.36)"
              strokeWidth="1.2"
              strokeLinecap="round"
            />
            <path
              d="M32.2 32.2 A14.4 14.4 0 0 1 22 36.4"
              fill="none"
              stroke="rgba(255,255,255,0.22)"
              strokeWidth="1.1"
              strokeLinecap="round"
            />
            <circle cx="22" cy="22" r="6.3" fill="#FF5D0A" />
            <circle cx="22" cy="22" r="2.2" fill="#111112" />
          </svg>
          <span className="font-display text-[22px] leading-none font-extrabold tracking-[-0.04em] text-[#111112] sm:text-[26px]">
            UR MUSIC
          </span>
        </button>

        {/* Right: Compact Liquid Glass + EN/VI + Theme Toggle + Notification Bell */}
        <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleLiquidGlass}
            title={t('settings.liquidGlassTitle')}
            aria-label={t('settings.liquidGlassTitle')}
            aria-pressed={settings.liquidGlass}
            className={`flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition active:scale-95 touch-manipulation ${
              settings.liquidGlass
                ? 'liquid-glass-accent border-[#FF5D0A]/60 bg-[#FF5D0A] text-white'
                : 'liquid-glass-btn border-black/[0.06] bg-white text-[#111112] hover:bg-neutral-50 hover:text-[#FF5D0A]'
            }`}
          >
            <Sparkles className="h-[15px] w-[15px]" />
          </button>

          <button
            type="button"
            onClick={toggleLanguage}
            title={t('topbar.switchLanguage')}
            aria-label={t('topbar.switchLanguage')}
            className="liquid-glass-btn flex h-9 min-w-[36px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white px-2.5 font-display text-[11px] font-extrabold tracking-wider text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition hover:bg-neutral-50 hover:text-[#FF5D0A] active:scale-95 touch-manipulation"
          >
            {language.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={t('topbar.switchTheme')}
            aria-label={t('topbar.switchTheme')}
            className="liquid-glass-btn flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition hover:bg-neutral-50 active:scale-95 touch-manipulation"
          >
            {settings.theme === 'black' ? (
              <Sun className="h-[15px] w-[15px] text-[#FF7A33]" />
            ) : (
              <Moon className="h-[15px] w-[15px]" />
            )}
          </button>

          {/* Notification Bell + Viewport-Safe Activity Popover */}
          <div ref={notifRef} className="relative shrink-0">
            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label="YOUR MUSIC notifications and downloads"
              aria-expanded={notifOpen}
              className="liquid-glass-btn relative flex h-9 w-9 cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition hover:bg-neutral-50 active:scale-95 touch-manipulation"
            >
              <Bell className="h-[16px] w-[16px] stroke-[1.85]" />
              {(unreadNotificationsCount > 0 || activeJobsCount > 0) && (
                <span
                  aria-label={`${unreadNotificationsCount} unread notifications`}
                  className={`absolute top-[7px] right-[8px] h-[7px] w-[7px] rounded-full bg-[#FF5D0A] ring-[1.5px] ring-white ${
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
                  className="fixed top-[calc(env(safe-area-inset-top,0px)+60px)] right-3 z-50 w-[min(340px,calc(100vw-24px))] rounded-[24px] border border-black/[0.06] bg-white p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.16)]"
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
                            <span className="shrink-0 text-[10.5px] text-[#8E8E96]">
                              {item.time}
                            </span>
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
      </header>

      {/* Mobile PWA Install Instructions & Share Link Modal (always mounted for desktop & mobile) */}
      <InstallPwaModal />
    </>
  );
};
