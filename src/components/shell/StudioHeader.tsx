import React, { useEffect, useMemo, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ChevronDown,
  ClipboardPaste,
  Download,
  FolderSearch,
  Loader2,
  Maximize2,
  Moon,
  Plus,
  Smartphone,
  Sun,
  Upload,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { TranslationKey } from '../../i18n/translations';
import type { DspPresetName } from '../../types/studio';
import { InstallPwaModal } from './InstallPwaModal';

const PRESET_LABEL_KEY: Partial<Record<DspPresetName, TranslationKey>> = {
  Original: 'fx.presetOriginal',
  'Slowed + Reverb': 'fx.presetSlowedReverb',
  'Club Bass': 'fx.presetClubBass',
  'Lo-Fi Tape': 'fx.presetLoFiTape',
  'Vocal Air': 'fx.presetVocalAir',
  'Max Boost': 'fx.presetMaxBoost',
};

export const StudioHeader: React.FC = () => {
  const {
    tracks,
    currentTrack,
    isPlaying,
    dsp,
    downloadJobs,
    backendHealth,
    pasteFromClipboard,
    uploadLocalFiles,
    setStageModeOpen,
    setActiveTab,
    isStandalonePwa,
    triggerInstallPwa,
    isScanningDevice,
    scanDeviceMusic,
    settings,
    toggleTheme,
    language,
    toggleLanguage,
    t,
  } = useStudio();

  const [menuOpen, setMenuOpen] = useState(false);
  const [vinylHovered, setVinylHovered] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onOutside = (e: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target as Node)) {
        setMenuOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false);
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

  const mp3Count = useMemo(
    () => tracks.filter((t) => t.sourceType !== 'demo').length,
    [tracks],
  );
  const favCount = useMemo(
    () => tracks.filter((t) => t.favorite).length,
    [tracks],
  );
  const activeDownloads = useMemo(
    () =>
      downloadJobs.filter(
        (j) => j.status === 'queued' || j.status === 'fetching' || j.status === 'converting',
      ).length,
    [downloadJobs],
  );

  const effectiveBpm = currentTrack ? Math.round(currentTrack.bpm * dsp.speed) : null;

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      void uploadLocalFiles(e.target.files);
      e.target.value = '';
    }
  };

  return (
    <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between sm:gap-4 lg:flex-nowrap">
      {/* Hidden File Input for 1-click Local MP3/WAV Upload */}
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac,.aac"
        multiple
        onChange={handleFileChange}
        className="hidden"
        aria-hidden="true"
      />

      {/* Left Cluster: YOUR MUSIC Wordmark with Real-Time Spinning Vinyl O + Black Paste MP3 Capsule */}
      <div className="flex w-full items-center justify-between gap-2.5 sm:w-auto sm:justify-start sm:gap-5 lg:gap-6">
        <button
          type="button"
          onClick={() => setActiveTab('deck')}
          onMouseEnter={() => setVinylHovered(true)}
          onMouseLeave={() => setVinylHovered(false)}
          aria-label="YOUR MUSIC Personal Music Deck"
          className="group flex shrink-0 cursor-pointer items-center whitespace-nowrap select-none"
        >
          <span className="font-display text-[23px] leading-none font-extrabold tracking-[-0.04em] text-[#111112] sm:text-[34px] lg:text-[42px]">
            Y
          </span>
          {/* Custom SVG Orange Vinyl Record "O" — syncs speed to live playback & DSP speed */}
          <svg
            viewBox="0 0 44 44"
            style={shouldSpin ? { animationDuration: `${spinDurationSec}s` } : undefined}
            className={`mx-[1px] -mb-[1px] h-[21px] w-[21px] shrink-0 sm:h-[31px] sm:w-[31px] lg:h-[37px] lg:w-[37px] ${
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
          <span className="font-display text-[23px] leading-none font-extrabold tracking-[-0.04em] text-[#111112] sm:text-[34px] lg:text-[42px]">
            UR MUSIC
          </span>
        </button>

        {/* Right side of top row on mobile (< lg): 1-tap EN/VI + Theme Toggle + Paste MP3 Dropdown */}
        <div className="flex items-center gap-1.5 sm:gap-2">
          <button
            type="button"
            onClick={toggleLanguage}
            title={t('topbar.switchLanguage')}
            aria-label={t('topbar.switchLanguage')}
            className="flex h-[38px] min-w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white px-2.5 font-display text-[11px] font-extrabold tracking-wider text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition hover:bg-neutral-50 hover:text-[#FF5D0A] active:scale-95 sm:h-[42px] sm:min-w-[42px] sm:text-[11.5px] lg:hidden"
          >
            {language.toUpperCase()}
          </button>

          <button
            type="button"
            onClick={toggleTheme}
            title={t('topbar.switchTheme')}
            aria-label={t('topbar.switchTheme')}
            className="flex h-[38px] w-[38px] shrink-0 cursor-pointer items-center justify-center rounded-full border border-black/[0.06] bg-white text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.05)] transition hover:bg-neutral-50 active:scale-95 sm:h-[42px] sm:w-[42px] lg:hidden"
          >
            {settings.theme === 'black' ? (
              <Sun className="h-[16px] w-[16px] text-[#FF7A33]" />
            ) : (
              <Moon className="h-[15px] w-[15px]" />
            )}
          </button>

          {/* Black "+ Paste MP3 ⌄" Capsule Dropdown Button */}
          <div ref={dropdownRef} className="relative z-30">
            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-haspopup="menu"
              aria-expanded={menuOpen}
              className="flex h-[40px] cursor-pointer items-center gap-1.5 rounded-full bg-[#0E0E0F] pr-3 pl-1.5 text-white shadow-[0_8px_22px_rgba(0,0,0,0.14)] transition hover:bg-[#1B1B1F] active:scale-[0.98] sm:h-[46px] sm:gap-2.5 sm:pr-4"
            >
              <span className="flex h-7 w-7 items-center justify-center rounded-full bg-[#252528] text-white sm:h-8 sm:w-8">
                <Plus className="h-4 w-4 stroke-[2.2]" />
              </span>
              <span className="text-[12.5px] font-medium tracking-[-0.01em] whitespace-nowrap sm:text-[13.5px]">
                {t('header.pasteMp3')}
              </span>
              <ChevronDown
                className={`h-3.5 w-3.5 text-white/75 transition-transform duration-200 ${
                  menuOpen ? 'rotate-180' : ''
                }`}
              />
            </button>

            <AnimatePresence>
              {menuOpen && (
                <motion.div
                  role="menu"
                  initial={{ opacity: 0, y: 8, scale: 0.96 }}
                  animate={{ opacity: 1, y: 0, scale: 1 }}
                  exit={{ opacity: 0, y: 6, scale: 0.96 }}
                  transition={{ duration: 0.16 }}
                  className="absolute top-full right-0 z-50 mt-2.5 w-[min(268px,calc(100vw-32px))] rounded-[22px] border border-white/10 bg-[#111113] p-1.5 text-white shadow-[0_24px_56px_rgba(0,0,0,0.3)] sm:right-auto sm:left-0"
                >
                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      void pasteFromClipboard();
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-[16px] px-2.5 py-2.5 text-left transition hover:bg-white/[0.08]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FF5D0A]/20 text-[#FF6A1A]">
                      <ClipboardPaste className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-white">
                        {t('header.pasteClipboardLink')}
                      </div>
                      <div className="truncate text-[10.5px] text-white/50">
                        {t('header.pasteClipboardDesc')}
                      </div>
                    </div>
                  </button>

                  <button
                    role="menuitem"
                    type="button"
                    disabled={isScanningDevice}
                    onClick={() => {
                      setMenuOpen(false);
                      void scanDeviceMusic();
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-[16px] px-2.5 py-2.5 text-left transition hover:bg-white/[0.08] disabled:opacity-60"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FF5D0A]/20 text-[#FF6A1A]">
                      {isScanningDevice ? (
                        <Loader2 className="h-4 w-4 animate-spin" />
                      ) : (
                        <FolderSearch className="h-4 w-4" />
                      )}
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-white">
                        {isScanningDevice ? t('deck.scanning') : t('header.scanDeviceMp3s')}
                      </div>
                      <div className="truncate text-[10.5px] text-white/50">
                        {t('header.scanDeviceDesc')}
                      </div>
                    </div>
                  </button>

                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      fileInputRef.current?.click();
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-[16px] px-2.5 py-2.5 text-left transition hover:bg-white/[0.08]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[#FF6A1A]">
                      <Upload className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-white">
                        {t('header.uploadLocal')}
                      </div>
                      <div className="truncate text-[10.5px] text-white/50">
                        {t('header.uploadLocalDesc')}
                      </div>
                    </div>
                  </button>

                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setStageModeOpen(true);
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-[16px] px-2.5 py-2.5 text-left transition hover:bg-white/[0.08]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-[#FF6A1A]">
                      <Maximize2 className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-white">
                        {t('header.openCinemaStage')}
                      </div>
                      <div className="truncate text-[10.5px] text-white/50">
                        {t('header.openCinemaDesc')}
                      </div>
                    </div>
                  </button>

                  <button
                    role="menuitem"
                    type="button"
                    onClick={() => {
                      setMenuOpen(false);
                      setActiveTab('downloader');
                    }}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-[16px] px-2.5 py-2.5 text-left transition hover:bg-white/[0.08]"
                  >
                    <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-white/[0.08] text-white/80">
                      <Download className="h-4 w-4" />
                    </span>
                    <div className="min-w-0">
                      <div className="text-[12.5px] font-semibold text-white">
                        {t('header.batchDownloader')}
                      </div>
                      <div className="truncate text-[10.5px] text-white/50">
                        {t('header.batchDownloaderDesc')}
                      </div>
                    </div>
                  </button>

                  {!isStandalonePwa && (
                    <button
                      role="menuitem"
                      type="button"
                      onClick={() => {
                        setMenuOpen(false);
                        void triggerInstallPwa();
                      }}
                      className="flex w-full cursor-pointer items-center gap-3 rounded-[16px] px-2.5 py-2.5 text-left transition hover:bg-white/[0.08]"
                    >
                      <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#FF5D0A]/20 text-[#FF6A1A]">
                        <Smartphone className="h-4 w-4" />
                      </span>
                      <div className="min-w-0">
                        <div className="text-[12.5px] font-semibold text-white">
                          {t('header.installMobile')}
                        </div>
                        <div className="truncate text-[10.5px] text-white/50">
                          {t('header.installMobileDesc')}
                        </div>
                      </div>
                    </button>
                  )}
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>

        {/* Clean Install App Pill (visible on md+ when not running in installed standalone PWA) */}
        {!isStandalonePwa && (
          <button
            type="button"
            onClick={() => void triggerInstallPwa()}
            className="hidden h-[42px] cursor-pointer items-center gap-2 rounded-full border border-black/[0.08] bg-white px-3.5 text-[12.5px] font-semibold text-[#111112] shadow-[0_2px_10px_rgba(0,0,0,0.04)] transition hover:border-[#FF5D0A]/50 hover:text-[#FF5D0A] sm:h-[46px] md:inline-flex"
          >
            <Smartphone className="h-3.5 w-3.5 text-[#FF5D0A]" />
            <span className="whitespace-nowrap">{t('header.installApp')}</span>
          </button>
        )}
      </div>

      {/* Right Cluster: 3 Live Studio KPI Metric Blocks (compact 3-col bar on mobile, airy row on sm+) */}
      <div className="grid w-full grid-cols-3 gap-2 rounded-2xl border border-black/[0.04] bg-white/85 px-3 py-2.5 shadow-[0_2px_10px_rgba(0,0,0,0.03)] sm:flex sm:w-auto sm:flex-wrap sm:items-center sm:gap-8 sm:rounded-none sm:border-0 sm:bg-transparent sm:p-0 sm:shadow-none xl:gap-11">
        {/* KPI 1: Vault Track Count */}
        <button
          type="button"
          onClick={() => setActiveTab('vault')}
          className="group flex min-w-0 cursor-pointer flex-col items-start text-left transition hover:opacity-80 sm:flex-row sm:items-end"
        >
          <div className="flex items-center gap-1.5 sm:contents">
            <span className="font-display text-[22px] leading-none font-medium tracking-[-0.03em] text-[#111112] tabular-nums sm:text-[34px] sm:font-normal lg:text-[37px]">
              {tracks.length}
            </span>
            <span className="inline-flex items-center gap-0.5 rounded-full bg-[#DDF7C8] px-1.5 py-[1.5px] text-[9.5px] font-semibold leading-tight text-[#357A19] tabular-nums sm:order-3 sm:ml-1.5 sm:self-start sm:-mt-1 sm:px-2 sm:py-[2px] sm:text-[10.5px]">
              ★ {favCount}
            </span>
          </div>
          <span className="mt-1 text-[11px] font-normal text-[#8E8E96] transition group-hover:text-[#52525B] sm:order-2 sm:mt-0 sm:ml-2 sm:pb-[3px] sm:text-[13px]">
            {t('header.kpiVault')}
          </span>
        </button>

        {/* KPI 2: Downloaded MP3s */}
        <button
          type="button"
          onClick={() => setActiveTab('downloader')}
          className="group flex min-w-0 cursor-pointer flex-col items-start border-l border-black/[0.06] pl-2.5 text-left transition hover:opacity-80 sm:flex-row sm:items-end sm:border-0 sm:pl-0"
        >
          <div className="flex items-center gap-1.5 sm:contents">
            <span className="font-display text-[22px] leading-none font-medium tracking-[-0.03em] text-[#111112] tabular-nums sm:text-[34px] sm:font-normal lg:text-[37px]">
              {mp3Count}
            </span>
            <span
              className={`inline-flex max-w-full items-center gap-1 truncate rounded-full px-1.5 py-[1.5px] text-[9.5px] font-semibold leading-tight sm:order-3 sm:ml-1.5 sm:self-start sm:-mt-1 sm:px-2 sm:py-[2px] sm:text-[10.5px] ${
                activeDownloads > 0
                  ? 'bg-[#FFF0E8] text-[#FF5D0A]'
                  : backendHealth.ok
                    ? 'bg-[#DDF7C8] text-[#357A19]'
                    : 'bg-[#F4F4F5] text-[#52525B]'
              }`}
            >
              {activeDownloads > 0
                ? `${activeDownloads} live`
                : backendHealth.ok
                  ? t('header.kpiMp3Ready')
                  : t('header.kpiBrowserVault')}
            </span>
          </div>
          <span className="mt-1 text-[11px] font-normal text-[#8E8E96] transition group-hover:text-[#52525B] sm:order-2 sm:mt-0 sm:ml-2 sm:pb-[3px] sm:text-[13px]">
            {t('header.kpiDownloads')}
          </span>
        </button>

        {/* KPI 3: Live BPM / FX Status */}
        <button
          type="button"
          onClick={() => setActiveTab('fx')}
          className="group flex min-w-0 cursor-pointer flex-col items-start border-l border-black/[0.06] pl-2.5 text-left transition hover:opacity-80 sm:flex-row sm:items-end sm:border-0 sm:pl-0"
        >
          <div className="flex items-center gap-1.5 sm:contents">
            <span className="font-display text-[22px] leading-none font-medium tracking-[-0.03em] text-[#111112] tabular-nums sm:text-[34px] sm:font-normal lg:text-[37px]">
              {effectiveBpm ?? '—'}
            </span>
            <span
              className={`inline-flex max-w-full items-center truncate rounded-full px-1.5 py-[1.5px] text-[9.5px] font-semibold leading-tight whitespace-nowrap sm:order-3 sm:ml-1.5 sm:self-start sm:-mt-1 sm:px-2 sm:py-[2px] sm:text-[10.5px] ${
                dsp.preset !== 'Original' || dsp.boost > 100
                  ? 'bg-[#FFF0E8] text-[#FF5D0A]'
                  : settings.theme === 'black'
                    ? 'bg-white/10 text-white/75'
                    : 'bg-[#EBEBED] text-[#52525B]'
              }`}
            >
              {dsp.boost > 100 && dsp.preset === 'Custom'
                ? `${t('fx.knobBoost')} ${dsp.boost}%`
                : PRESET_LABEL_KEY[dsp.preset]
                  ? t(PRESET_LABEL_KEY[dsp.preset]!)
                  : dsp.preset}
            </span>
          </div>
          <span className="mt-1 text-[11px] font-normal text-[#8E8E96] transition group-hover:text-[#52525B] sm:order-2 sm:mt-0 sm:ml-2 sm:pb-[3px] sm:text-[13px]">
            {t('header.kpiBpm')}
          </span>
        </button>
      </div>
      {/* Mobile PWA Install Instructions & Share Link Modal */}
      <InstallPwaModal />
    </div>
  );
};
