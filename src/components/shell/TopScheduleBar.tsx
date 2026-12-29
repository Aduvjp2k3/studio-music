import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Bell,
  Check,
  Download,
  Moon,
  Settings,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Upload,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { NotificationItem } from '../../types/studio';
import { DynamicIslandBar } from './DynamicIslandBar';

const NOTIF_ICON: Record<NotificationItem['type'], React.ReactNode> = {
  download: <Download className="h-3.5 w-3.5 text-[#FF5D0A]" />,
  upload: <Upload className="h-3.5 w-3.5 text-[#3B82F6]" />,
  fx: <SlidersHorizontal className="h-3.5 w-3.5 text-[#357A19]" />,
  system: <Sparkles className="h-3.5 w-3.5 text-[#111112]" />,
};

export const TopScheduleBar: React.FC = () => {
  const {
    tracks,
    selectTrack,
    isPlaying,
    dsp,
    downloadJobs,
    backendHealth,
    activeTab,
    setActiveTab,
    notifications,
    unreadNotificationsCount,
    markAllNotificationsRead,
    markNotificationRead,
    settings,
    toggleTheme,
    toggleLiquidGlass,
    language,
    toggleLanguage,
    isStandalonePwa,
    triggerInstallPwa,
    t,
  } = useStudio();

  const [notifOpen, setNotifOpen] = useState(false);
  const [vinylHovered, setVinylHovered] = useState(false);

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

  const activeJobsCount = useMemo(
    () =>
      downloadJobs.filter(
        (j) => j.status === 'queued' || j.status === 'fetching' || j.status === 'converting',
      ).length,
    [downloadJobs],
  );

  const shouldSpin = isPlaying || vinylHovered;
  const spinDurationSec = (4.2 / Math.max(0.55, Math.min(1.45, dsp.speed))).toFixed(2);

  const engineLabel = backendHealth.checking
    ? t('downloader.checking')
    : backendHealth.isOnDeviceNative
      ? t('downloader.onDeviceReady')
      : backendHealth.ok
        ? backendHealth.capabilities.ytDlp
          ? t('downloader.ytDlpReady')
          : t('downloader.directReady')
        : t('downloader.browserVaultReady');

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

      {/* Desktop (lg+): Single Unified ~60px Studio Header Bar */}
      <div className="hidden h-[60px] w-full items-center justify-between gap-4 lg:flex">
        {/* Left: Iconic Y●UR MUSIC Wordmark + Compact Live Engine & Vault Status Pill */}
        <div className="flex min-w-0 items-center gap-5">
          <button
            type="button"
            onClick={() => setActiveTab('deck')}
            onMouseEnter={() => setVinylHovered(true)}
            onMouseLeave={() => setVinylHovered(false)}
            aria-label="YOUR MUSIC Personal Music Deck"
            className="group flex shrink-0 cursor-pointer items-center whitespace-nowrap select-none"
          >
            <span className="font-display text-[32px] leading-none font-extrabold tracking-[-0.04em] text-[#111112] xl:text-[36px]">
              Y
            </span>
            <svg
              viewBox="0 0 44 44"
              style={shouldSpin ? { animationDuration: `${spinDurationSec}s` } : undefined}
              className={`mx-[1px] -mb-[1px] h-[29px] w-[29px] shrink-0 xl:h-[32px] xl:w-[32px] ${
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
            <span className="font-display text-[32px] leading-none font-extrabold tracking-[-0.04em] text-[#111112] xl:text-[36px]">
              UR MUSIC
            </span>
          </button>

          {/* Compact Live Engine Status + Total Vault Count Pill */}
          <div className="flex h-[38px] items-center gap-2.5 rounded-full border border-black/[0.06] bg-white px-3.5 text-xs shadow-[0_2px_10px_rgba(0,0,0,0.04)]">
            <button
              type="button"
              onClick={() => setActiveTab('downloader')}
              className="flex cursor-pointer items-center gap-2 font-semibold text-[#111112] transition hover:text-[#FF5D0A]"
            >
              <span
                className={`h-2 w-2 shrink-0 rounded-full ${
                  backendHealth.ok
                    ? 'bg-[#357A19] shadow-[0_0_8px_rgba(53,122,25,0.45)]'
                    : 'bg-[#FF5D0A] shadow-[0_0_8px_rgba(255,93,10,0.4)]'
                }`}
              />
              <span className="whitespace-nowrap">{engineLabel}</span>
            </button>

            <span className="h-3.5 w-[1px] bg-black/10" aria-hidden="true" />

            <button
              type="button"
              onClick={() => setActiveTab('vault')}
              className="cursor-pointer font-medium text-[#76767E] tabular-nums whitespace-nowrap transition hover:text-[#111112]"
            >
              <strong className="font-semibold text-[#111112]">{tracks.length}</strong>{' '}
              {tracks.length === 1 ? t('vault.track') : t('vault.tracks')}
            </button>
          </div>
        </div>

        {/* Right: Install App, Liquid Glass, EN/VI, Theme Toggle, Notification Bell, Settings Gear */}
        <div className="flex shrink-0 items-center gap-2">
          {!isStandalonePwa && (
            <button
              type="button"
              onClick={() => void triggerInstallPwa()}
              className="liquid-glass-btn inline-flex h-[42px] cursor-pointer items-center gap-2 rounded-full border border-black/[0.06] bg-white px-3.5 text-[12.5px] font-semibold text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition hover:border-[#FF5D0A]/50 hover:text-[#FF5D0A]"
            >
              <Smartphone className="h-3.5 w-3.5 text-[#FF5D0A]" />
              <span className="whitespace-nowrap">{t('header.installApp')}</span>
            </button>
          )}

          {/* 1-Tap Liquid Glass Buttons Toggle */}
          <button
            type="button"
            onClick={toggleLiquidGlass}
            title={t('settings.liquidGlassTitle')}
            aria-label={t('settings.liquidGlassTitle')}
            aria-pressed={settings.liquidGlass}
            className={`inline-flex h-[42px] cursor-pointer items-center gap-1.5 rounded-full border px-3 text-[12px] font-semibold shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition active:scale-95 ${
              settings.liquidGlass
                ? 'liquid-glass-accent border-[#FF5D0A]/60 bg-[#FF5D0A] text-white'
                : 'liquid-glass-btn border-black/[0.06] bg-white text-[#111112] hover:bg-neutral-50 hover:text-[#FF5D0A]'
            }`}
          >
            <Sparkles className="h-3.5 w-3.5 shrink-0" />
            <span className="hidden whitespace-nowrap xl:inline">Glass</span>
          </button>

          {/* 1-Tap EN / VI Language Switcher */}
          <button
            type="button"
            onClick={toggleLanguage}
            title={t('topbar.switchLanguage')}
            aria-label={t('topbar.switchLanguage')}
            className="liquid-glass-btn flex h-[42px] min-w-[42px] cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white px-3 font-display text-[12px] font-extrabold tracking-wider text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition hover:bg-neutral-50 hover:text-[#FF5D0A] active:scale-95"
          >
            {language.toUpperCase()}
          </button>

          {/* 1-Tap Obsidian Black / Light Studio Theme Toggle */}
          <button
            type="button"
            onClick={toggleTheme}
            title={t('topbar.switchTheme')}
            aria-label={t('topbar.switchTheme')}
            className="liquid-glass-btn flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition hover:bg-neutral-50 active:scale-95"
          >
            {settings.theme === 'black' ? (
              <Sun className="h-[18px] w-[18px] stroke-[1.85] text-[#FF7A33]" />
            ) : (
              <Moon className="h-[17px] w-[17px] stroke-[1.85]" />
            )}
          </button>

          {/* Notification Bell + Popover */}
          <div ref={notifRef} className="relative">
            <button
              type="button"
              onClick={() => setNotifOpen((o) => !o)}
              aria-label={t('topbar.notifications')}
              aria-expanded={notifOpen}
              className="liquid-glass-btn relative flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition hover:bg-neutral-50 active:scale-95"
            >
              <Bell className="h-[18px] w-[18px] stroke-[1.8]" />
              {(unreadNotificationsCount > 0 || activeJobsCount > 0) && (
                <span
                  aria-label={`${unreadNotificationsCount} unread notifications`}
                  className={`absolute top-[10px] right-[11px] h-[7px] w-[7px] rounded-full bg-[#FF5D0A] ring-[1.5px] ring-white ${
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
                  className="absolute top-full right-0 z-50 mt-2.5 w-[340px] rounded-[24px] border border-black/[0.06] bg-white p-3.5 shadow-[0_24px_60px_rgba(0,0,0,0.14)]"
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
                        {activeJobsCount} download{activeJobsCount > 1 ? 's' : ''} in progress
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

          {/* Settings / Preferences Gear Button */}
          <button
            type="button"
            onClick={() => setActiveTab(activeTab === 'settings' ? 'deck' : 'settings')}
            title={t('header.prefs')}
            aria-label={t('header.prefs')}
            aria-pressed={activeTab === 'settings'}
            className={`flex h-[42px] w-[42px] cursor-pointer items-center justify-center rounded-full border shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition active:scale-95 ${
              activeTab === 'settings'
                ? 'liquid-glass-accent border-[#FF5D0A] bg-[#FF5D0A] text-white shadow-[0_6px_18px_rgba(255,93,10,0.35)]'
                : 'liquid-glass-btn border-black/[0.06] bg-white text-[#111112] hover:bg-neutral-50 hover:text-[#FF5D0A]'
            }`}
          >
            <Settings className="h-[18px] w-[18px] stroke-[1.8]" />
          </button>
        </div>
      </div>
    </header>
  );
};
