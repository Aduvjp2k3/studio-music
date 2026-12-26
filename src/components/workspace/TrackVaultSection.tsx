import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowUpRight,
  ClipboardPaste,
  Disc3,
  Download,
  FolderSearch,
  Heart,
  Loader2,
  MoreVertical,
  Pause,
  Play,
  Search,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { VAULT_FILTERS } from '../../data/mockData';
import type { StudioTrack, TrackSourceType } from '../../types/studio';

const SOURCE_BADGE: Record<
  TrackSourceType,
  { label: string; className: string; darkClassName: string }
> = {
  youtube: {
    label: 'YT MP3',
    className: 'bg-[#FFEBE4] text-[#D94300]',
    darkClassName: 'bg-[#FF5D0A]/20 text-[#FF884D]',
  },
  tiktok: {
    label: 'TIKTOK MP3',
    className: 'bg-[#FFE8F0] text-[#D11D5C]',
    darkClassName: 'bg-rose-500/20 text-rose-300',
  },
  soundcloud: {
    label: 'SC MP3',
    className: 'bg-[#FFF1E5] text-[#FF5D0A]',
    darkClassName: 'bg-[#FF5D0A]/18 text-[#FF9259]',
  },
  direct: {
    label: 'MP3',
    className: 'bg-[#E5F8D4] text-[#2F6F16]',
    darkClassName: 'bg-emerald-500/18 text-emerald-300',
  },
  upload: {
    label: 'LOCAL',
    className: 'bg-[#EEF2FF] text-[#4338CA]',
    darkClassName: 'bg-indigo-500/20 text-indigo-300',
  },
  device: {
    label: 'DEVICE',
    className: 'bg-[#FFF2E6] text-[#C84A00]',
    darkClassName: 'bg-amber-500/18 text-amber-300',
  },
  demo: {
    label: 'DEMO',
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
    openTrackContextMenu,
    vaultSearch,
    setVaultSearch,
    vaultFilter,
    setVaultFilter,
    pasteFromClipboard,
    uploadLocalFiles,
    isScanningDevice,
    scanDeviceMusic,
    setActiveTab,
    settings,
  } = useStudio();

  const isBlack = settings.theme === 'black';

  const [searchOpen, setSearchOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const uploadInputRef = useRef<HTMLInputElement>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressFiredRef = useRef(false);

  const clearLongPress = () => {
    if (longPressTimerRef.current !== null) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
  };

  // Touch long-press (~450ms) opens the same track context menu as right-click
  const beginLongPress = (trackId: string, e: React.PointerEvent) => {
    if (e.pointerType === 'mouse') return;
    clearLongPress();
    longPressFiredRef.current = false;
    const clientX = e.clientX;
    const clientY = e.clientY;
    longPressTimerRef.current = window.setTimeout(() => {
      longPressFiredRef.current = true;
      longPressTimerRef.current = null;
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

  useEffect(() => {
    if (searchOpen) {
      window.setTimeout(() => searchInputRef.current?.focus(), 50);
    }
  }, [searchOpen]);

  const mp3Count = tracks.filter((t) => t.sourceType !== 'demo').length;
  const favCount = tracks.filter((t) => t.favorite).length;
  const isFiltered = vaultFilter !== 'All' || vaultSearch.trim().length > 0;

  const resetFilters = () => {
    setVaultFilter('All');
    setVaultSearch('');
    setSearchOpen(false);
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

  const countLabel = isFiltered
    ? `${filteredTracks.length} of ${tracks.length} tracks`
    : `${tracks.length} ${tracks.length === 1 ? 'track' : 'tracks'}`;

  return (
    <section
      aria-label="Personal track vault"
      className={`flex min-h-0 flex-1 flex-col overflow-hidden rounded-[26px] border p-3.5 transition-colors sm:p-4 ${
        isBlack
          ? 'border-white/[0.08] bg-[#111114] shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
          : 'border-black/[0.04] bg-white shadow-[0_2px_14px_rgba(17,17,18,0.035)]'
      }`}
    >
      {/* Header + Inline Search + Filter Pills */}
      <div
        className={`flex shrink-0 flex-col gap-2.5 border-b pb-3 ${
          isBlack ? 'border-white/[0.08]' : 'border-black/[0.05]'
        }`}
      >
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-baseline gap-2">
            <h2 className="font-display text-[17px] font-bold leading-none tracking-[-0.025em] text-[#111112]">
              Your Vault
            </h2>
            <button
              type="button"
              onClick={isFiltered ? resetFilters : undefined}
              title={isFiltered ? 'Reset vault filters' : undefined}
              className={`truncate text-[12px] underline underline-offset-[3px] transition-colors ${
                isBlack
                  ? 'text-white/50 decoration-white/25'
                  : 'text-[#9A9AA0] decoration-[#CFCFD5]'
              } ${isFiltered ? 'cursor-pointer hover:text-[#FF5D0A]' : 'cursor-default'}`}
            >
              {countLabel}
            </button>
          </div>

          <div className="flex shrink-0 items-center gap-1">
            {!(searchOpen || vaultSearch.length > 0) && (
              <button
                type="button"
                disabled={isScanningDevice}
                onClick={() => void scanDeviceMusic()}
                aria-label="Scan device for MP3 files"
                title="Scan device for downloaded MP3s"
                className={`inline-flex h-[30px] shrink-0 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[11px] font-semibold transition hover:bg-[#FF5D0A] hover:text-white active:scale-[0.98] disabled:cursor-wait disabled:opacity-75 ${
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
                <span>{isScanningDevice ? 'Scanning…' : 'Scan MP3s'}</span>
              </button>
            )}

            <AnimatePresence initial={false} mode="wait">
              {searchOpen || vaultSearch.length > 0 ? (
                <motion.div
                  key="vault-search-open"
                  initial={{ width: 30, opacity: 0.6 }}
                  animate={{ width: 158, opacity: 1 }}
                  exit={{ width: 30, opacity: 0 }}
                  transition={{ duration: 0.16, ease: 'easeOut' }}
                  className={`flex h-[30px] items-center gap-1.5 overflow-hidden rounded-full border px-2.5 ${
                    isBlack
                      ? 'border-white/10 bg-[#1A1A20]'
                      : 'border-black/[0.08] bg-[#F7F7F9]'
                  }`}
                >
                  <Search
                    className={`h-3 w-3 shrink-0 ${isBlack ? 'text-white/50' : 'text-[#76767E]'}`}
                    strokeWidth={2}
                  />
                  <input
                    ref={searchInputRef}
                    type="text"
                    value={vaultSearch}
                    onChange={(e) => setVaultSearch(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Escape') {
                        setVaultSearch('');
                        setSearchOpen(false);
                      }
                    }}
                    placeholder="Filter vault…"
                    aria-label="Search tracks in vault"
                    className={`w-full min-w-0 bg-transparent text-[11.5px] outline-none ${
                      isBlack
                        ? 'text-white placeholder-white/40'
                        : 'text-[#111112] placeholder-[#A1A1AA]'
                    }`}
                  />
                  <button
                    type="button"
                    onClick={() => {
                      setVaultSearch('');
                      setSearchOpen(false);
                    }}
                    aria-label="Clear vault search"
                    className={`flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-full transition ${
                      isBlack
                        ? 'text-white/50 hover:bg-white/10 hover:text-white'
                        : 'text-[#76767E] hover:bg-black/[0.06] hover:text-[#111112]'
                    }`}
                  >
                    <X className="h-2.5 w-2.5" />
                  </button>
                </motion.div>
              ) : (
                <motion.button
                  key="vault-search-icon"
                  type="button"
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  onClick={() => setSearchOpen(true)}
                  aria-label="Search vault tracks"
                  title="Search vault"
                  className={`flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full transition ${
                    isBlack
                      ? 'text-white/75 hover:bg-white/10 hover:text-white'
                      : 'text-[#27272A] hover:bg-black/[0.05]'
                  }`}
                >
                  <Search className="h-3.5 w-3.5" strokeWidth={2} />
                </motion.button>
              )}
            </AnimatePresence>

            <button
              type="button"
              onClick={() => setActiveTab('vault')}
              aria-label="Open full MP3 Vault view"
              title="Open full MP3 Vault"
              className={`flex h-[30px] w-[30px] cursor-pointer items-center justify-center rounded-full transition ${
                isBlack
                  ? 'bg-[#1B1B22] text-white/80 hover:bg-[#FF5D0A] hover:text-white'
                  : 'bg-[#F5F5F7] text-[#27272A] hover:bg-[#111112] hover:text-white'
              }`}
            >
              <ArrowUpRight className="h-3.5 w-3.5" strokeWidth={2} />
            </button>
          </div>
        </div>

        {/* Filter Pills */}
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
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3 py-[7px] text-[11.5px] leading-none transition-all duration-150 lg:py-[5px] ${
                  active
                    ? isBlack
                      ? 'bg-[#FF5D0A] font-medium text-white shadow-[0_3px_12px_rgba(255,93,10,0.34)]'
                      : 'bg-[#111112] font-medium text-white shadow-[0_3px_10px_rgba(17,17,18,0.16)]'
                    : isBlack
                      ? 'bg-[#1A1A20] font-normal text-white/65 hover:bg-[#23232C] hover:text-white'
                      : 'bg-[#F5F5F7] font-normal text-[#52525B] hover:bg-[#EBEBEF] hover:text-[#111112]'
                }`}
              >
                <span>{filter}</span>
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
      </div>

      <input
        ref={uploadInputRef}
        type="file"
        multiple
        accept="audio/*,.mp3,.wav,.m4a,.ogg,.flac"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) void uploadLocalFiles(e.target.files);
          e.target.value = '';
        }}
        className="hidden"
      />

      {/* Scrollable Track Rows */}
      <div className="studio-scroll-light -mx-1.5 max-h-[380px] min-h-0 flex-1 space-y-1.5 overflow-y-auto px-1.5 pt-2.5 lg:max-h-none">
        {filteredTracks.length === 0 ? (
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
                Your Vault is ready
              </p>
              <p className="mt-1 max-w-[260px] text-[11.5px] leading-relaxed text-white/55">
                Scan your device for downloaded MP3s, upload audio files, or paste a music link.
              </p>
              <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  disabled={isScanningDevice}
                  onClick={() => void scanDeviceMusic()}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full bg-[#FF5D0A] px-4 text-[12px] font-semibold text-white shadow-[0_6px_16px_rgba(255,93,10,0.35)] transition hover:bg-[#FF6C1F] active:scale-[0.98] disabled:cursor-wait disabled:opacity-80"
                >
                  {isScanningDevice ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={2.2} />
                  ) : (
                    <FolderSearch className="h-3.5 w-3.5" strokeWidth={2.2} />
                  )}
                  <span>{isScanningDevice ? 'Scanning…' : 'Scan Device MP3s'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => uploadInputRef.current?.click()}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-white/12 bg-white/10 px-3.5 text-[12px] font-semibold text-white transition hover:bg-white/18 active:scale-[0.98]"
                >
                  <UploadCloud className="h-3.5 w-3.5" strokeWidth={2.2} />
                  <span>Upload MP3</span>
                </button>
                <button
                  type="button"
                  onClick={() => void pasteFromClipboard()}
                  className="inline-flex min-h-[40px] cursor-pointer items-center gap-1.5 rounded-full border border-white/12 bg-white/10 px-3.5 text-[12px] font-semibold text-white transition hover:bg-white/18 active:scale-[0.98]"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" strokeWidth={2.1} />
                  <span>Paste Link</span>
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
                <Disc3 className="h-5 w-5" />
              </span>
              <p className="mt-2.5 font-display text-[13.5px] font-semibold text-[#111112]">
                {vaultFilter === 'MP3s'
                  ? 'No downloaded MP3s yet'
                  : vaultFilter === 'Favorites'
                    ? 'No favorite tracks yet'
                    : 'No tracks match your filter'}
              </p>
              <p className="mt-1 max-w-[250px] text-[11.5px] leading-relaxed text-[#76767E]">
                {vaultFilter === 'MP3s'
                  ? 'Paste a YouTube, SoundCloud, or .mp3 link above, or drop audio files right in.'
                  : vaultFilter === 'Favorites'
                    ? 'Tap the heart on any track to pin it here.'
                    : 'Try a different search or clear your filters.'}
              </p>
              <div className="mt-3 flex flex-wrap items-center justify-center gap-2">
                {vaultFilter === 'MP3s' && (
                  <button
                    type="button"
                    onClick={() => void pasteFromClipboard()}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#FF5D0A] px-3.5 py-1.5 text-[11.5px] font-semibold text-white shadow-[0_6px_14px_rgba(255,93,10,0.28)] transition hover:bg-[#E84900]"
                  >
                    <ClipboardPaste className="h-3.5 w-3.5" />
                    <span>Paste Link</span>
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
                    Show all tracks
                  </button>
                )}
              </div>
            </div>
          )        ) : (
          filteredTracks.map((track) => {
            const isCurrent = track.id === currentTrackId;
            const isSpinning = isCurrent && isPlaying;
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
                  if (e.pointerType !== 'mouse' && Math.abs(e.movementY) + Math.abs(e.movementX) > 6) {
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
                className={`group flex cursor-pointer touch-pan-y items-center gap-2 rounded-[17px] p-2 transition-all duration-150 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[#FF5D0A] sm:gap-2.5 ${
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
                    onError={(e) => {
                      if (!e.currentTarget.dataset.fallbackApplied) {
                        e.currentTarget.dataset.fallbackApplied = '1';
                        e.currentTarget.src = './assets/artwork-cover.png';
                      }
                    }}
                    className={`h-full w-full object-cover transition-transform duration-300 ${
                      isSpinning ? 'scale-105' : 'group-hover:scale-105'
                    }`}
                  />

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
                    <span
                      className={`shrink-0 rounded-full px-1.5 py-[2px] text-[9px] font-bold uppercase tracking-wider ${
                        isBlack ? sourceMeta.darkClassName : sourceMeta.className
                      }`}
                    >
                      {sourceMeta.label}
                    </span>
                  </div>

                  <div className="mt-0.5 flex items-center gap-1.5 text-[11px] text-[#76767E]">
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
                    <span className={isBlack ? 'text-white/25' : 'text-[#C4C4CA]'}>·</span>
                    <span className="shrink-0 tabular-nums">{formatDuration(track.duration)}</span>
                  </div>
                </div>

                {/* Row Action Buttons */}
                <div className="flex shrink-0 items-center gap-1">
                  {/* Quick Play/Pause indicator on active row hover */}
                  {isSpinning && (
                    <span
                      aria-hidden="true"
                      className="hidden h-7 w-7 items-center justify-center rounded-full bg-[#FF5D0A]/12 text-[#FF5D0A] group-hover:flex"
                    >
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    </span>
                  )}

                  {/* Favorite Heart */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void toggleFavorite(track.id);
                    }}
                    aria-label={
                      track.favorite
                        ? `Remove ${track.title} from favorites`
                        : `Favorite ${track.title}`
                    }
                    title={track.favorite ? 'Remove from favorites' : 'Add to favorites'}
                    className={`flex h-7 w-7 cursor-pointer items-center justify-center rounded-full transition ${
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

                  {/* 1-Click Save .mp3 for Downloaded / Uploaded Tracks */}
                  {canDownload && track.downloadUrl && (
                    <a
                      href={track.downloadUrl}
                      download={`${toSafeFilename(track.title)}.mp3`}
                      onClick={(e) => e.stopPropagation()}
                      aria-label={`Download ${track.title} as MP3`}
                      title="Save .mp3"
                      className={`flex h-7 w-7 items-center justify-center rounded-full text-white shadow-xs transition hover:scale-105 hover:bg-[#FF5D0A] ${
                        isBlack ? 'bg-white/14' : 'bg-[#111112]'
                      }`}
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={2.1} />
                    </a>
                  )}

                  {/* Universal Delete Button (desktop; touch users use the ⋮ menu / long-press) */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      void deleteTrack(track.id);
                    }}
                    aria-label={`Remove ${track.title}`}
                    title="Remove track"
                    className={`hidden h-7 w-7 cursor-pointer items-center justify-center rounded-full transition lg:flex ${
                      isBlack
                        ? 'text-white/45 hover:bg-red-500/15 hover:text-red-400'
                        : 'text-[#A1A1AA] hover:bg-[#FDE2DD] hover:text-[#C44536]'
                    } ${
                      track.sourceType === 'demo'
                        ? 'opacity-0 focus-visible:opacity-100 group-hover:opacity-100'
                        : 'opacity-80 group-hover:opacity-100'
                    }`}
                  >
                    <Trash2 className="h-3.5 w-3.5" strokeWidth={2} />
                  </button>

                  {/* Touch-friendly ⋮ track menu trigger (Remove Track, Favorite, Save .MP3) */}
                  <button
                    type="button"
                    onPointerDown={(e) => e.stopPropagation()}
                    onClick={(e) => openTrackContextMenu(track.id, e)}
                    aria-label={`More actions for ${track.title}`}
                    title="More actions"
                    className={`flex h-9 w-9 cursor-pointer items-center justify-center rounded-full transition lg:h-7 lg:w-7 lg:opacity-0 lg:focus-visible:opacity-100 lg:group-hover:opacity-100 ${
                      isBlack
                        ? 'text-white/55 hover:bg-white/10 hover:text-white lg:text-white/45'
                        : 'text-[#76767E] hover:bg-black/[0.06] hover:text-[#111112] lg:text-[#B4B4BC]'
                    }`}
                  >
                    <MoreVertical className="h-4 w-4 lg:h-3.5 lg:w-3.5" strokeWidth={2} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </section>
  );
};
