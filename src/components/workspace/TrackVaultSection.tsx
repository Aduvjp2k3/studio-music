import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowUpRight,
  ClipboardPaste,
  Disc3,
  Download,
  Film,
  FolderSearch,
  Globe,
  Heart,
  ListMusic,
  ListPlus,
  ListStart,
  Loader2,
  MoreVertical,
  Music,
  Pause,
  Play,
  Search,
  Sparkles,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { VAULT_FILTERS } from '../../data/mockData';
import type { StudioTrack, TrackSourceType, VaultFilter, VaultMode } from '../../types/studio';
import type { TranslationKey } from '../../i18n/translations';
import { VaultPlaylistsPanel } from './VaultPlaylistsPanel';
import { VaultSmartMixesPanel } from './VaultSmartMixesPanel';
import { OnlineMusicSearchPanel } from './OnlineMusicSearchPanel';

const FILTER_LABEL_KEY: Record<VaultFilter, TranslationKey> = {
  All: 'vault.filterAll',
  MP3s: 'vault.filterMp3s',
  Videos: 'vault.filterVideos',
  Favorites: 'vault.filterFavorites',
};

const SOURCE_BADGE: Record<
  TrackSourceType,
  { label: string; shortLabel: string; className: string; darkClassName: string }
> = {
  youtube: {
    label: 'YT',
    shortLabel: 'YT',
    className: 'bg-[#FFEBE4] text-[#D94300]',
    darkClassName: 'bg-[#FF5D0A]/20 text-[#FF884D]',
  },
  tiktok: {
    label: 'TIKTOK',
    shortLabel: 'TT',
    className: 'bg-[#FFE8F0] text-[#D11D5C]',
    darkClassName: 'bg-rose-500/20 text-rose-300',
  },
  soundcloud: {
    label: 'SC',
    shortLabel: 'SC',
    className: 'bg-[#FFF1E5] text-[#FF5D0A]',
    darkClassName: 'bg-[#FF5D0A]/18 text-[#FF9259]',
  },
  direct: {
    label: 'DIRECT',
    shortLabel: 'URL',
    className: 'bg-[#E5F8D4] text-[#2F6F16]',
    darkClassName: 'bg-emerald-500/18 text-emerald-300',
  },
  upload: {
    label: 'LOCAL',
    shortLabel: 'LOCAL',
    className: 'bg-[#EEF2FF] text-[#4338CA]',
    darkClassName: 'bg-indigo-500/20 text-indigo-300',
  },
  device: {
    label: 'DEVICE',
    shortLabel: 'DEV',
    className: 'bg-[#FFF2E6] text-[#C84A00]',
    darkClassName: 'bg-amber-500/18 text-amber-300',
  },
  online: {
    label: 'ONLINE',
    shortLabel: 'WEB',
    className: 'bg-[#E6F8FC] text-[#0E7490]',
    darkClassName: 'bg-cyan-500/20 text-cyan-300',
  },
  demo: {
    label: 'DEMO',
    shortLabel: 'DEMO',
    className: 'bg-[#F2F2F5] text-[#52525B]',
    darkClassName: 'bg-white/10 text-white/70',
  },
};

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

function toSafeFilename(title: string): string {
  const cleaned = title.replace(/[<>:"/\\|?*]+/g, '').trim();
  return cleaned || 'your-music-track';
}

export const TrackVaultSection: React.FC = () => {
  const {
    tracks,
    filteredTracks,
    currentTrackId,
    isPlaying,
    selectTrack,
    togglePlay,
    toggleFavorite,
    deleteTrack,
    playTrackNext,
    openPlaylistPicker,
    openTrackContextMenu,
    vaultSearch,
    setVaultSearch,
    vaultSearchInputRef,
    vaultFilter,
    setVaultFilter,
    vaultMode,
    setVaultMode,
    playlists,
    pasteFromClipboard,
    uploadLocalFiles,
    isScanningDevice,
    scanDeviceMusic,
    setActiveTab,
    settings,
    t,
  } = useStudio();

  const isBlack = settings.theme === 'black';

  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);

  useEffect(() => {
    if (!confirmDeleteId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setConfirmDeleteId(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [confirmDeleteId]);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    touchStartRef.current = null;
  };

  useEffect(() => {
    const onScroll = () => clearLongPress();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => {
      window.removeEventListener('scroll', onScroll);
      clearLongPress();
    };
  }, []);

  // Touch long-press (~450ms) opens the same track context menu as right-click
  const beginLongPress = (trackId: string, e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    clearLongPress();
    longPressFiredRef.current = false;
    const clientX = e.clientX;
    const clientY = e.clientY;
    touchStartRef.current = { x: clientX, y: clientY };
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      longPressTimerRef.current = null;
      touchStartRef.current = null;
      if (typeof navigator.vibrate === 'function') navigator.vibrate(12);
      const synthetic = {
        preventDefault: () => undefined,
        stopPropagation: () => undefined,
        clientX,
        clientY,
      } as unknown as React.MouseEvent;
      openTrackContextMenu(trackId, synthetic);
    }, 450);
  };

  const mp3Count = tracks.filter((t) => t.sourceType !== 'demo' && t.mediaKind !== 'video').length;
  const videoCount = tracks.filter((t) => t.mediaKind === 'video').length;
  const favCount = tracks.filter((t) => t.favorite).length;
  const isFiltered = vaultFilter !== 'All' || vaultSearch.trim().length > 0;

  const resetFilters = () => {
    setVaultFilter('All');
    setVaultSearch('');
  };

  const handleRowActivate = (track: StudioTrack) => {
    if (longPressFiredRef.current) {
      longPressFiredRef.current = false;
      return;
    }
    if (track.id === currentTrackId) {
      togglePlay();
    } else {
      selectTrack(track.id, true);
    }
  };

  const trackUnit = tracks.length === 1 ? t('vault.track') : t('vault.tracks');
  const countLabel = isFiltered
    ? `${filteredTracks.length} / ${tracks.length} ${trackUnit}`
    : `${tracks.length} ${trackUnit}`;

  const vaultModeTabs: { id: VaultMode; label: string; count?: number; icon: React.ReactNode }[] = [
    { id: 'tracks', label: t('vault.modeTracks'), count: tracks.length, icon: <Music className="h-3 w-3 shrink-0" /> },
    { id: 'playlists', label: t('vault.modePlaylists'), count: playlists.length, icon: <ListMusic className="h-3 w-3 shrink-0" /> },
    { id: 'mixes', label: t('vault.modeMixes'), icon: <Sparkles className="h-3 w-3 shrink-0" /> },
    { id: 'online', label: t('vault.modeOnline'), icon: <Globe className="h-3 w-3 shrink-0" /> },
  ];

  return (
    <section
      aria-label="Personal track vault"
      className={`flex flex-col overflow-visible rounded-[26px] border p-3.5 transition-colors sm:p-4 lg:min-h-0 lg:flex-1 lg:overflow-hidden ${
        isBlack
          ? 'border-white/[0.08] bg-[#111114] shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
          : 'border-black/[0.04] bg-white shadow-[0_2px_14px_rgba(17,17,18,0.035)]'
      }`}
    >
      {/* Header + Vault Mode Switcher + Search + Filter Pills */}
      <div
        className={`flex shrink-0 flex-col gap-2.5 border-b pb-3 ${
          isBlack ? 'border-white/[0.08]' : 'border-black/[0.05]'
        }`}
      >
        {/* Mobile/Tablet Header (< lg): Row 1 = Your Vault (N), Row 2 = Mode Switcher, Row 3 = Scan + Search */}
        <div className="flex flex-col gap-2.5 lg:hidden">
          <div className="flex items-baseline justify-between gap-2">
            <h2 className="font-display text-[18px] font-bold leading-none tracking-[-0.025em] text-[#111112]">
              {t('vault.title')}{' '}
              <span
                className={`font-semibold tabular-nums ${
                  isBlack ? 'text-white/50' : 'text-[#8A8A92]'
                }`}
              >
                ({isFiltered ? `${filteredTracks.length}/${tracks.length}` : tracks.length})
              </span>
            </h2>
            {isFiltered && vaultMode === 'tracks' && (
              <button
                type="button"
                onClick={resetFilters}
                className="shrink-0 cursor-pointer text-[11.5px] font-medium text-[#FF5D0A] underline underline-offset-2"
              >
                {t('vault.clearFilters')}
              </button>
            )}
          </div>

          {vaultMode === 'tracks' && (
            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={isScanningDevice}
                onClick={() => void scanDeviceMusic()}
                aria-label={t('deck.scanDevice')}
                title={t('deck.scanDevice')}
                className={`liquid-glass-btn inline-flex h-[36px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[11.5px] font-semibold transition hover:bg-[#FF5D0A] hover:text-white active:scale-[0.98] disabled:cursor-wait disabled:opacity-75 touch-manipulation ${
                  isBlack
                    ? 'border-[#FF5D0A]/30 bg-[#FF5D0A]/15 text-[#FF8547]'
                    : 'border-[#FF5D0A]/20 bg-[#FFF3EB] text-[#D94A00]'
                }`}
              >
                {isScanningDevice ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.2} />
                ) : (
                  <FolderSearch className="h-3.5 w-3.5" strokeWidth={2.2} />
                )}
                <span>{isScanningDevice ? t('deck.scanning') : t('vault.scanMp3s')}</span>
              </button>

              <div
                className={`flex h-[36px] min-w-0 flex-1 items-center gap-1.5 rounded-full border px-3 ${
                  isBlack
                    ? 'border-white/10 bg-[#1A1A20]'
                    : 'border-black/[0.08] bg-[#F7F7F9]'
                }`}
              >
                <Search
                  className={`h-3.5 w-3.5 shrink-0 ${isBlack ? 'text-white/50' : 'text-[#76767E]'}`}
                  strokeWidth={2}
                />
                <input
                  type="text"
                  value={vaultSearch}
                  onChange={(e) => setVaultSearch(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setVaultSearch('');
                    }
                  }}
                  placeholder={t('vault.searchPlaceholder')}
                  aria-label={t('vault.searchPlaceholder')}
                  className={`w-full min-w-0 bg-transparent text-[13px] outline-none ${
                    isBlack
                      ? 'text-white placeholder-white/40'
                      : 'text-[#111112] placeholder-[#A1A1AA]'
                  }`}
                />
                {vaultSearch.length > 0 && (
                  <button
                    type="button"
                    onClick={() => setVaultSearch('')}
                    aria-label="Clear vault search"
                    className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full transition ${
                      isBlack
                        ? 'text-white/55 hover:bg-white/10 hover:text-white'
                        : 'text-[#76767E] hover:bg-black/[0.06] hover:text-[#111112]'
                    }`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Desktop Header (lg+) */}
        <div className="hidden items-center justify-between gap-2 lg:flex">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="truncate font-display text-[17px] font-bold leading-none tracking-[-0.025em] text-[#111112]">
              {t('vault.title')}
            </h2>
            <button
              type="button"
              onClick={isFiltered && vaultMode === 'tracks' ? resetFilters : undefined}
              title={isFiltered && vaultMode === 'tracks' ? t('vault.clearFilters') : undefined}
              className={`shrink-0 text-[12px] underline underline-offset-[3px] transition-colors ${
                isBlack
                  ? 'text-white/50 decoration-white/25'
                  : 'text-[#9A9AA0] decoration-[#CFCFD5]'
              } ${isFiltered && vaultMode === 'tracks' ? 'cursor-pointer hover:text-[#FF5D0A]' : 'cursor-default'}`}
            >
              {countLabel}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            <button
              type="button"
              disabled={isScanningDevice}
              onClick={() => void scanDeviceMusic()}
              aria-label={t('deck.scanDevice')}
              title={t('deck.scanDevice')}
              className={`liquid-glass-btn inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 text-[11px] font-semibold transition hover:bg-[#FF5D0A] hover:text-white active:scale-[0.98] disabled:cursor-wait disabled:opacity-75 ${
                isBlack
                  ? 'border-[#FF5D0A]/30 bg-[#FF5D0A]/15 text-[#FF8547]'
                  : 'border-[#FF5D0A]/20 bg-[#FFF3EB] text-[#D94A00]'
              }`}
            >
              {isScanningDevice ? (
                <Loader2 className="h-3 w-3 animate-spin" strokeWidth={2.2} />
              ) : (
                <FolderSearch className="h-3 w-3" strokeWidth={2.2} />
              )}
              <span>{isScanningDevice ? t('deck.scanning') : t('vault.scanMp3s')}</span>
            </button>

            <button
              type="button"
              onClick={() => setActiveTab('vault')}
              aria-label={t('vault.fullTitle')}
              title={t('vault.fullTitle')}
              className={`liquid-glass-btn flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full transition ${
                isBlack
                  ? 'bg-[#1B1B22] text-white/80 hover:bg-[#FF5D0A] hover:text-white'
                  : 'bg-[#F5F5F7] text-[#27272A] hover:bg-[#111112] hover:text-white'
              }`}
            >
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Unified Vault Mode Switcher: Tracks | Playlists | Mixes | Online */}
        <div
          role="tablist"
          aria-label="Vault library sections"
          className={`grid grid-cols-4 gap-1 rounded-full border p-1 ${
            isBlack
              ? 'border-white/[0.08] bg-[#16161C]'
              : 'border-black/[0.06] bg-[#F4F4F6]'
          }`}
        >
          {vaultModeTabs.map((tab) => {
            const active = vaultMode === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setVaultMode(tab.id)}
                className={`flex min-h-[34px] min-w-0 cursor-pointer items-center justify-center gap-1 rounded-full px-1.5 text-[11px] font-semibold transition active:scale-[0.98] touch-manipulation lg:min-h-[30px] ${
                  active
                    ? isBlack
                      ? 'liquid-glass-accent bg-[#FF5D0A] text-white shadow-[0_3px_12px_rgba(255,93,10,0.34)]'
                      : 'liquid-glass-accent bg-[#111112] text-white shadow-[0_3px_10px_rgba(17,17,18,0.18)]'
                    : isBlack
                      ? 'text-white/65 hover:text-white'
                      : 'text-[#52525B] hover:text-[#111112]'
                }`}
              >
                <span className="hidden min-[430px]:inline-flex">{tab.icon}</span>
                <span className="truncate">{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span
                    className={`hidden shrink-0 rounded-full px-1.5 py-[1px] text-[9.5px] font-bold tabular-nums sm:inline-block ${
                      active
                        ? 'bg-white/20 text-white'
                        : isBlack
                          ? 'bg-white/10 text-white/75'
                          : 'bg-white text-[#76767E]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Desktop Always-Visible Vault Search Input (Ctrl+K focusable) — shown in Tracks mode */}
        {vaultMode === 'tracks' && (
          <div
            className={`hidden h-[34px] items-center gap-2 rounded-xl border px-2.5 transition focus-within:ring-2 focus-within:ring-[#FF5D0A]/55 lg:flex ${
              isBlack
                ? 'border-white/[0.09] bg-[#18181E]'
                : 'border-black/[0.08] bg-[#F7F7F9]'
            }`}
          >
            <Search
              className={`h-3.5 w-3.5 shrink-0 ${isBlack ? 'text-white/45' : 'text-[#76767E]'}`}
              strokeWidth={2}
            />
            <input
              ref={vaultSearchInputRef}
              type="text"
              value={vaultSearch}
              onChange={(e) => setVaultSearch(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setVaultSearch('');
                  e.currentTarget.blur();
                }
              }}
              placeholder={t('vault.searchShortcut')}
              aria-label={t('vault.searchShortcut')}
              className={`w-full min-w-0 bg-transparent text-[12px] outline-none ${
                isBlack
                  ? 'text-white placeholder-white/40'
                  : 'text-[#111112] placeholder-[#9A9AA0]'
              }`}
            />
            {vaultSearch.length > 0 ? (
              <button
                type="button"
                onClick={() => setVaultSearch('')}
                aria-label="Clear vault search"
                className={`flex h-5 w-5 shrink-0 cursor-pointer items-center justify-center rounded-full transition ${
                  isBlack
                    ? 'text-white/55 hover:bg-white/10 hover:text-white'
                    : 'text-[#76767E] hover:bg-black/[0.07] hover:text-[#111112]'
                }`}
              >
                <X className="h-3 w-3" />
              </button>
            ) : (
              <kbd
                className={`shrink-0 rounded-md border px-1.5 py-[1px] font-sans text-[10px] font-semibold leading-tight ${
                  isBlack
                    ? 'border-white/12 bg-white/[0.06] text-white/45'
                    : 'border-black/[0.08] bg-white text-[#8A8A92]'
                }`}
              >
                Ctrl K
              </kbd>
            )}
          </div>
        )}

        {/* Filter Pills (Tracks mode only) */}
        {vaultMode === 'tracks' && (
          <div
            role="tablist"
            aria-label="Filter tracks in vault"
            className="studio-scroll-x flex flex-nowrap items-center gap-1.5 overflow-x-auto sm:flex-wrap sm:overflow-visible"
          >
            {VAULT_FILTERS.map((filter) => {
              const active = vaultFilter === filter;
              const badgeNum =
                filter === 'MP3s' && mp3Count > 0
                  ? mp3Count
                  : filter === 'Videos' && videoCount > 0
                    ? videoCount
                    : filter === 'Favorites' && favCount > 0
                      ? favCount
                      : null;

              return (
                <button
                  key={filter}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setVaultFilter(filter)}
                  className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-[7px] text-[11.5px] leading-none transition-all duration-150 touch-manipulation lg:py-[5px] ${
                    active
                      ? isBlack
                        ? 'liquid-glass-accent bg-[#FF5D0A] font-medium text-white shadow-[0_3px_12px_rgba(255,93,10,0.34)]'
                        : 'liquid-glass-accent bg-[#111112] font-medium text-white shadow-[0_3px_10px_rgba(17,17,18,0.16)]'
                      : isBlack
                        ? 'liquid-glass-btn bg-[#1A1A20] font-normal text-white/65 hover:bg-[#23232C] hover:text-white'
                        : 'liquid-glass-btn bg-[#F5F5F7] font-normal text-[#52525B] hover:bg-[#EBEBEF] hover:text-[#111112]'
                  }`}
                >
                  {filter === 'Videos' && <Film className="h-3 w-3 shrink-0" />}
                  <span>{t(FILTER_LABEL_KEY[filter])}</span>
                  {badgeNum !== null && (
                    <span
                      className={`rounded-full px-1.5 py-[1px] text-[9.5px] font-semibold tabular-nums ${
                        active
                          ? 'bg-white/20 text-white'
                          : isBlack
                            ? 'bg-white/10 text-white/80'
                            : 'bg-white text-[#76767E]'
                      }`}
                    >
                      {badgeNum}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        )}
      </div>

      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.flac,.mp4,.webm,.mov,.m4v"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) void uploadLocalFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Main Scrollable Body: Tracks | Playlists | Smart Mixes | Online */}
      <div className="mobile-smooth-scroll -mx-1.5 space-y-1.5 overflow-visible px-1.5 pt-2.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:[scrollbar-width:thin]">
        {vaultMode === 'online' ? (
          <OnlineMusicSearchPanel compact />
        ) : vaultMode === 'playlists' ? (
          <VaultPlaylistsPanel compact />
        ) : vaultMode === 'mixes' ? (
          <VaultSmartMixesPanel compact />
        ) : filteredTracks.length === 0 ? (
          tracks.length === 0 ? (
            <div
              className={`flex h-full min-h-[190px] flex-col items-center justify-center rounded-[20px] px-5 py-6 text-center shadow-[inset_0_1px_0_rgba(255,255,255,0.06)] ${
                isBlack ? 'border border-white/[0.07] bg-[#0A0A0D]' : 'bg-[#0E0E10]'
              }`}
            >
              <span className="relative flex h-12 w-12 items-center justify-center rounded-full bg-[#17171A] ring-2 ring-[#FF5D0A]/70">
                <span className="absolute inset-[7px] rounded-full border border-white/10" />
                <Disc3 className="h-5 w-5 text-[#FF5D0A]" />
              </span>
              <p className="mt-3 font-display text-[14px] font-semibold text-white">
                {t('vault.emptyTitle')}
              </p>
              <p className="mt-1 max-w-[260px] text-[11.5px] leading-relaxed text-white/55">
                {t('vault.emptySubtitle')}
              </p>
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={isScanningDevice}
                  onClick={() => void scanDeviceMusic()}
                  className="liquid-glass-accent inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full bg-[#FF5D0A] px-4 text-[12px] font-semibold text-white shadow-[0_6px_16px_rgba(255,93,10,0.35)] transition hover:bg-[#FF6C1F] active:scale-[0.98] disabled:cursor-wait disabled:opacity-80 touch-manipulation"
                >
                  {isScanningDevice ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.2} />
                  ) : (
                    <FolderSearch className="h-3.5 w-3.5" strokeWidth={2.2} />
                  )}
                  <span>{isScanningDevice ? t('deck.scanning') : t('deck.scanDevice')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="liquid-glass-dark inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-white/12 bg-white/10 px-3.5 text-[12px] font-semibold text-white transition hover:bg-white/18 active:scale-[0.98] touch-manipulation"
                >
                  <UploadCloud className="h-3.5 w-3.5" strokeWidth={2.2} />
                  <span>{t('vault.uploadMp3')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void pasteFromClipboard()}
                  className="liquid-glass-dark inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-white/12 bg-white/10 px-3.5 text-[12px] font-semibold text-white transition hover:bg-white/18 active:scale-[0.98] touch-manipulation"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" strokeWidth={2.1} />
                  <span>{t('deck.pasteLink')}</span>
                </button>
              </div>
            </div>
          ) : (
            <div
              className={`flex h-full min-h-[168px] flex-col items-center justify-center rounded-[20px] border border-dashed px-5 py-6 text-center ${
                isBlack
                  ? 'border-white/[0.1] bg-[#16161B]'
                  : 'border-black/[0.09] bg-[#FAFAFB]'
              }`}
            >
              <span
                className={`flex h-10 w-10 items-center justify-center rounded-2xl ${
                  isBlack ? 'bg-[#FF5D0A]/15 text-[#FF7A33]' : 'bg-[#FFF2EA] text-[#FF5D0A]'
                }`}
              >
                {vaultFilter === 'Videos' ? (
                  <Film className="h-5 w-5" />
                ) : (
                  <Disc3 className="h-5 w-5" />
                )}
              </span>
              <p className="mt-2.5 font-display text-[13.5px] font-semibold text-[#111112]">
                {t('vault.noMatches')}
              </p>
              <p className="mt-1 max-w-[250px] text-[11.5px] leading-relaxed text-[#76767E]">
                {t('vault.emptySubtitle')}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {(vaultFilter === 'MP3s' || vaultFilter === 'Videos') && (
                  <button
                    type="button"
                    onClick={() => uploadInputRef.current?.click()}
                    className="liquid-glass-accent inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FF5D0A] px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-[0_6px_14px_rgba(255,93,10,0.28)] transition hover:bg-[#E84900]"
                  >
                    <UploadCloud className="h-3.5 w-3.5" />
                    <span>{t('vault.uploadMp3')}</span>
                  </button>
                )}
                {isFiltered && (
                  <button
                    type="button"
                    onClick={resetFilters}
                    className={`cursor-pointer rounded-full px-3.5 py-1.5 text-[11.5px] font-medium transition ${
                      isBlack
                        ? 'bg-white text-[#0B0B0D] hover:bg-white/90'
                        : 'bg-[#111112] text-white hover:bg-[#27272A]'
                    }`}
                  >
                    {t('vault.clearFilters')}
                  </button>
                )}
              </div>
            </div>
          )
        ) : (
          filteredTracks.map((track) => {
            const isCurrent = track.id === currentTrackId;
            const isSpinning = isCurrent && isPlaying;
            const isVideo = track.mediaKind === 'video';
            const sourceMeta = SOURCE_BADGE[track.sourceType];
            const canDownload =
              track.sourceType !== 'demo' &&
              track.sourceType !== 'device' &&
              Boolean(track.downloadUrl);

            return (
              <div
                key={track.id}
                role="button"
                tabIndex={0}
                onClick={() => handleRowActivate(track)}
                onContextMenu={(e) => openTrackContextMenu(track.id, e)}
                onPointerDown={(e) => beginLongPress(track.id, e)}
                onPointerUp={clearLongPress}
                onPointerLeave={clearLongPress}
                onPointerCancel={clearLongPress}
                onPointerMove={(e) => {
                  const start = touchStartRef.current;
                  if (
                    e.pointerType !== 'mouse' &&
                    start &&
                    Math.hypot(e.clientX - start.x, e.clientY - start.y) > 8
                  ) {
                    clearLongPress();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    handleRowActivate(track);
                  }
                }}
                aria-label={`${isSpinning ? 'Pause' : 'Play'} ${track.title} by ${track.artist}`}
                className={`group flex cursor-pointer select-none touch-pan-y items-center gap-2 rounded-[17px] p-2 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#FF5D0A] sm:gap-2.5 ${
                  isCurrent
                    ? isBlack
                      ? 'bg-[#FF5D0A]/12 ring-1 ring-[#FF5D0A]/40 shadow-[0_4px_16px_rgba(255,93,10,0.14)]'
                      : 'bg-[#FFF5EF] ring-1 ring-[#FF5D0A]/30 shadow-[0_4px_14px_rgba(255,93,10,0.08)]'
                    : isBlack
                      ? 'bg-transparent hover:bg-white/[0.05]'
                      : 'bg-transparent hover:bg-[#F6F6F8]'
                }`}
              >
                {/* Cover Art Thumbnail + Live Animated Equalizer Overlay */}
                <div
                  className={`relative h-[44px] w-[44px] shrink-0 overflow-hidden rounded-[12px] bg-[#16161A] ring-1 ${
                    isBlack ? 'ring-white/10' : 'ring-black/[0.08]'
                  }`}
                >
                  <img
                    key={track.coverUrl}
                    src={track.coverUrl}
                    alt={track.title}
                    draggable={false}
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      if (!e.currentTarget.dataset.fallbackApplied) {
                        e.currentTarget.dataset.fallbackApplied = '1';
                        e.currentTarget.src = './assets/artwork-cover.webp';
                      }
                    }}
                    className={`h-full w-full object-cover transition-transform duration-300 ${
                      isSpinning ? 'scale-105' : 'group-hover:scale-105'
                    }`}
                  />

                  {isVideo && (
                    <span
                      title="Video Edit"
                      className="absolute right-0.5 bottom-0.5 flex h-4 w-4 items-center justify-center rounded-md bg-black/75 text-[#FF8547] ring-1 ring-white/15"
                    >
                      <Film className="h-2.5 w-2.5" />
                    </span>
                  )}

                  {isSpinning ? (
                    <div className="absolute inset-0 flex items-center justify-center gap-[3px] bg-black/52 backdrop-blur-[1px]">
                      <span className="animate-eq-1 h-4 w-[3px] rounded-full bg-[#FF5D0A]" />
                      <span className="animate-eq-2 h-4 w-[3px] rounded-full bg-[#FF5D0A]" />
                      <span className="animate-eq-3 h-4 w-[3px] rounded-full bg-[#FF5D0A]" />
                    </div>
                  ) : (
                    <div
                      className={`absolute inset-0 flex items-center justify-center bg-black/42 transition-opacity duration-150 ${
                        isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      <Play className="h-4 w-4 translate-x-[1px] fill-white text-white" />
                    </div>
                  )}
                </div>

                {/* Track Title, Source Badge, Artist & Meta */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-1.5">
                    <p
                      className={`truncate font-display text-[13.5px] font-semibold leading-snug tracking-[-0.015em] ${
                        isCurrent ? 'text-[#FF5D0A]' : 'text-[#111112]'
                      }`}
                    >
                      {track.title}
                    </p>
                    {isVideo && (
                      <span
                        className={`hidden shrink-0 items-center gap-0.5 rounded-full px-1.5 py-[2px] text-[9px] font-bold uppercase tracking-wider lg:inline-flex ${
                          isBlack
                            ? 'bg-[#FF5D0A]/22 text-[#FF9259]'
                            : 'bg-[#FFF0E8] text-[#D94300]'
                        }`}
                      >
                        <Film className="h-2.5 w-2.5" />
                        MP4
                      </span>
                    )}
                    <span
                      className={`hidden shrink-0 rounded-full px-1.5 py-[2px] text-[9px] font-bold uppercase tracking-wider lg:inline-flex ${
                        isBlack ? sourceMeta.darkClassName : sourceMeta.className
                      }`}
                    >
                      {sourceMeta.label}
                    </span>
                  </div>

                  {/* Mobile Line 2 (< lg): Artist · Duration + ONE compact badge */}
                  <div className="mt-0.5 flex items-center gap-1.5 text-[11.5px] text-[#76767E] lg:hidden">
                    <span className="min-w-0 truncate">{track.artist}</span>
                    <span className={isBlack ? 'text-white/25' : 'text-[#C4C4CA]'}>·</span>
                    <span className="shrink-0 tabular-nums">{formatDuration(track.duration)}</span>
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-[1px] text-[9px] font-bold uppercase tracking-wider ${
                        isVideo
                          ? isBlack
                            ? 'bg-[#FF5D0A]/22 text-[#FF9259]'
                            : 'bg-[#FFF0E8] text-[#D94300]'
                          : isBlack
                            ? sourceMeta.darkClassName
                            : sourceMeta.className
                      }`}
                    >
                      {isVideo ? 'MP4' : sourceMeta.shortLabel}
                    </span>
                  </div>

                  {/* Desktop Line 2 (lg+) */}
                  <div className="mt-0.5 hidden items-center gap-1.5 text-[11px] text-[#76767E] lg:flex">
                    <span className="truncate">{track.artist}</span>
                    {track.folder && (
                      <>
                        <span className={isBlack ? 'text-white/25' : 'text-[#C4C4CA]'}>·</span>
                        <span
                          className={`max-w-[96px] truncate rounded px-1.5 py-[0.5px] text-[10px] font-medium ${
                            isBlack
                              ? 'bg-white/[0.08] text-white/70'
                              : 'bg-[#F3F3F5] text-[#52525B]'
                          }`}
                        >
                          {track.folder}
                        </span>
                      </>
                    )}
                    {track.bpm && track.bpm > 0 ? (
                      <>
                        <span
                          className={`${track.folder ? 'hidden sm:inline' : ''} ${
                            isBlack ? 'text-white/25' : 'text-[#C4C4CA]'
                          }`}
                        >
                          ·
                        </span>
                        <span
                          className={`shrink-0 tabular-nums ${track.folder ? 'hidden sm:inline' : ''}`}
                        >
                          {track.bpm} BPM
                        </span>
                      </>
                    ) : null}
                    <span className={isBlack ? 'text-white/25' : 'text-[#C4C4CA]'}>·</span>
                    <span className="shrink-0 tabular-nums">{formatDuration(track.duration)}</span>
                  </div>
                </div>

                {/* Row Action Buttons (or Inline Delete Confirmation) */}
                {confirmDeleteId === track.id ? (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-1 ${
                      isBlack
                        ? 'border-red-500/30 bg-[#1B1214]'
                        : 'border-[#C44536]/25 bg-[#FFF5F4]'
                    }`}
                  >
                    <span
                      className={`hidden pl-1 text-[10.5px] font-medium sm:inline ${
                        isBlack ? 'text-red-200' : 'text-[#9F2E22]'
                      }`}
                    >
                      {t('vault.confirmDeleteTitle')}
                    </span>
                    <button
                      type="button"
                      onClick={() => setConfirmDeleteId(null)}
                      className={`cursor-pointer rounded-full px-2 py-0.5 text-[10.5px] font-medium transition ${
                        isBlack
                          ? 'bg-white/10 text-white/80 hover:bg-white/20'
                          : 'bg-black/[0.06] text-[#3F3F46] hover:bg-black/[0.12]'
                      }`}
                    >
                      {t('vault.cancel')}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteId(null);
                        void deleteTrack(track.id);
                      }}
                      className="cursor-pointer rounded-full bg-[#E53935] px-2.5 py-0.5 text-[10.5px] font-semibold text-white transition hover:bg-[#C62828]"
                    >
                      {t('vault.confirmDeleteAction')}
                    </button>
                  </div>
                ) : (
                  <div className="flex shrink-0 items-center gap-0.5">
                    {/* Quick Play/Pause indicator on active row hover */}
                    {isSpinning && (
                      <span
                        aria-hidden="true"
                        className="hidden h-7 w-7 items-center justify-center rounded-full bg-[#FF5D0A]/12 text-[#FF5D0A] group-hover:flex"
                      >
                        <Pause className="h-3.5 w-3.5 fill-current" />
                      </span>
                    )}

                    {/* Quick Play Next (desktop hover) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        playTrackNext(track.id);
                      }}
                      aria-label={t('menu.playNext')}
                      title={t('menu.playNext')}
                      className={`hidden h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all lg:flex lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 ${
                        isBlack
                          ? 'text-white/50 hover:bg-white/10 hover:text-[#FF8547]'
                          : 'text-[#8A8A92] hover:bg-[#FFF0E8] hover:text-[#FF5D0A]'
                      }`}
                    >
                      <ListStart className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>

                    {/* Quick Add to Playlist (desktop hover) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        openPlaylistPicker(track.id);
                      }}
                      aria-label={t('menu.addToPlaylist')}
                      title={t('menu.addToPlaylist')}
                      className={`hidden h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all lg:flex lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 ${
                        isBlack
                          ? 'text-white/50 hover:bg-white/10 hover:text-white'
                          : 'text-[#8A8A92] hover:bg-black/[0.06] hover:text-[#111112]'
                      }`}
                    >
                      <ListPlus className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>

                    {/* Favorite Heart (desktop always visible; mobile lives in ⋮ Bottom Action Sheet) */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        void toggleFavorite(track.id);
                      }}
                      aria-label={
                        track.favorite ? t('menu.removeFavorite') : t('menu.favorite')
                      }
                      title={track.favorite ? t('menu.removeFavorite') : t('menu.favorite')}
                      className={`hidden h-7 w-7 cursor-pointer items-center justify-center rounded-full transition lg:flex ${
                        track.favorite
                          ? 'text-[#FF5D0A] hover:bg-[#FF5D0A]/15'
                          : isBlack
                            ? 'text-white/40 hover:bg-white/10 hover:text-white'
                            : 'text-[#B4B4BC] hover:bg-black/[0.05] hover:text-[#111112]'
                      }`}
                    >
                      <Heart
                        className={`h-3.5 w-3.5 ${track.favorite ? 'fill-[#FF5D0A]' : ''}`}
                        strokeWidth={2}
                      />
                    </button>

                    {/* 1-Click Save .mp3/.mp4 (desktop hover) */}
                    {canDownload && track.downloadUrl && (
                      <a
                        href={track.downloadUrl}
                        download={`${toSafeFilename(track.title)}.${isVideo ? 'mp4' : 'mp3'}`}
                        onClick={(e) => e.stopPropagation()}
                        aria-label={isVideo ? t('menu.saveVideo') : t('menu.saveMp3')}
                        title={isVideo ? t('menu.saveVideo') : t('menu.saveMp3')}
                        className={`hidden h-7 w-7 items-center justify-center rounded-full text-white shadow-xs transition-all hover:scale-105 hover:bg-[#FF5D0A] lg:flex lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 ${
                          isBlack ? 'bg-white/14' : 'bg-[#111112]'
                        }`}
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={2.1} />
                      </a>
                    )}

                    {/* Desktop Delete Button */}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        setConfirmDeleteId(track.id);
                      }}
                      aria-label={t('menu.removeTrack')}
                      title={t('menu.removeTrack')}
                      className={`hidden h-7 w-7 cursor-pointer items-center justify-center rounded-full transition-all lg:flex lg:opacity-0 lg:group-hover:opacity-100 lg:group-focus-within:opacity-100 ${
                        isBlack
                          ? 'text-white/45 hover:bg-red-500/15 hover:text-red-400'
                          : 'text-[#A1A1AA] hover:bg-[#FDE2DD] hover:text-[#C44536]'
                      }`}
                    >
                      <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                    </button>

                    {/* Touch-friendly ⋮ track menu trigger */}
                    <button
                      type="button"
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={(e) => openTrackContextMenu(track.id, e)}
                      aria-label={`More actions for ${track.title}`}
                      title="More actions"
                      className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition touch-manipulation lg:h-7 lg:w-7 lg:opacity-0 lg:group-focus-within:opacity-100 lg:group-hover:opacity-100 ${
                        isBlack
                          ? 'text-white/55 hover:bg-white/10 hover:text-white lg:text-white/45'
                          : 'text-[#76767E] hover:bg-black/[0.06] hover:text-[#111112] lg:text-[#B4B4BC]'
                      }`}
                    >
                      <MoreVertical className="h-4 w-4 lg:h-3.5 lg:w-3.5" strokeWidth={2} />
                    </button>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
