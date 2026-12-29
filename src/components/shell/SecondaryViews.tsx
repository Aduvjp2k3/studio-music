import React, { useEffect, useMemo, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import {
  ArrowLeft,
  ClipboardPaste,
  Disc3,
  Download,
  Film,
  FolderSearch,
  Globe,
  Heart,
  ListMusic,
  Loader2,
  Maximize2,
  Moon,
  MoreVertical,
  Music,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Smartphone,
  Sparkles,
  Sun,
  Trash2,
  Upload,
  Volume2,
  VolumeX,
  Zap,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { DSP_PRESET_ORDER, VAULT_FILTERS, VISUALIZER_MODES } from '../../data/mockData';
import type { TranslationKey } from '../../i18n/translations';
import type { DspPresetName, StudioSettings, StudioTrack, VaultFilter, VaultMode, VisualizerMode } from '../../types/studio';
import { VaultPlaylistsPanel } from '../workspace/VaultPlaylistsPanel';
import { VaultSmartMixesPanel } from '../workspace/VaultSmartMixesPanel';
import { OnlineMusicSearchPanel } from '../workspace/OnlineMusicSearchPanel';

const VAULT_FILTER_KEY: Record<VaultFilter, TranslationKey> = {
  All: 'vault.filterAll',
  MP3s: 'vault.filterMp3s',
  Videos: 'vault.filterVideos',
  Favorites: 'vault.filterFavorites',
};

const VIZ_LABEL_KEY: Record<VisualizerMode, TranslationKey> = {
  vinyl: 'deck.vizVinyl',
  oscilloscope: 'deck.vizOscilloscope',
  spectrum3d: 'deck.vizSpectrum3d',
  orbital: 'deck.vizOrbital',
};

const PRESET_KEY: Record<Exclude<DspPresetName, 'Custom'>, TranslationKey> = {
  Original: 'fx.presetOriginal',
  'Slowed + Reverb': 'fx.presetSlowedReverb',
  'Club Bass': 'fx.presetClubBass',
  'Lo-Fi Tape': 'fx.presetLoFiTape',
  'Vocal Air': 'fx.presetVocalAir',
  'Max Boost': 'fx.presetMaxBoost',
};

function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) return '0:00';
  const total = Math.floor(sec);
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function formatBytes(bytes?: number): string {
  if (!bytes || bytes <= 0) return 'Master';
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

const SOURCE_BADGE: Record<StudioTrack['sourceType'], { label: string; style: string }> = {
  youtube: { label: 'YT MP3', style: 'bg-[#FFF0E8] text-[#FF5D0A]' },
  tiktok: { label: 'TIKTOK MP3', style: 'bg-[#FFE8F0] text-[#E11D48]' },
  soundcloud: { label: 'SC MP3', style: 'bg-[#FFF0E8] text-[#E84900]' },
  direct: { label: 'DIRECT', style: 'bg-[#EEF2FF] text-[#3B5BDB]' },
  upload: { label: 'LOCAL', style: 'bg-[#DDF7C8] text-[#357A19]' },
  device: { label: 'DEVICE', style: 'bg-[#FFF0E8] text-[#FF5D0A]' },
  online: { label: 'ONLINE', style: 'bg-[#E6F8FC] text-[#0E7490]' },
  demo: { label: 'DEMO', style: 'bg-[#F4F4F5] text-[#52525B]' },
};

const BackToDeckButton: React.FC<{ onClick: () => void; label: string }> = ({
  onClick,
  label,
}) => (
  <button
    type="button"
    onClick={onClick}
    className="liquid-glass-btn inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.06] bg-white px-3.5 text-xs font-semibold text-[#111112] shadow-xs transition hover:bg-[#0E0E0F] hover:text-white touch-manipulation sm:h-9"
  >
    <ArrowLeft className="h-3.5 w-3.5" />
    <span>{label}</span>
  </button>
);

/* ============================================================================
 * 1. MP3 VAULT VIEW
 * ============================================================================ */
const VaultView: React.FC = () => {
  const {
    tracks,
    filteredTracks,
    currentTrackId,
    isPlaying,
    togglePlay,
    selectTrack,
    toggleFavorite,
    deleteTrack,
    uploadLocalFiles,
    pasteFromClipboard,
    vaultSearch,
    setVaultSearch,
    vaultFilter,
    setVaultFilter,
    vaultMode,
    setVaultMode,
    playlists,
    setActiveTab,
    openTrackContextMenu,
    isScanningDevice,
    scanDeviceMusic,
    t,
  } = useStudio();

  const [sortBy, setSortBy] = useState<'newest' | 'title' | 'bpm' | 'duration'>('newest');
  const fileInputRef = useRef<HTMLInputElement>(null);

  const sortedTracks = useMemo(() => {
    const copy = [...filteredTracks];
    if (sortBy === 'title') return copy.sort((a, b) => a.title.localeCompare(b.title));
    if (sortBy === 'bpm') return copy.sort((a, b) => (b.bpm ?? 0) - (a.bpm ?? 0));
    if (sortBy === 'duration') return copy.sort((a, b) => b.duration - a.duration);
    return copy;
  }, [filteredTracks, sortBy]);

  const vaultModeTabs: { id: VaultMode; label: string; count?: number; icon: React.ReactNode }[] = [
    { id: 'tracks', label: t('vault.modeTracks'), count: tracks.length, icon: <Music className="h-3.5 w-3.5" /> },
    { id: 'playlists', label: t('vault.modePlaylists'), count: playlists.length, icon: <ListMusic className="h-3.5 w-3.5" /> },
    { id: 'mixes', label: t('vault.modeMixes'), icon: <Sparkles className="h-3.5 w-3.5" /> },
    { id: 'online', label: t('vault.modeOnline'), icon: <Globe className="h-3.5 w-3.5" /> },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-1 flex-col gap-4 pb-4"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.mp4,.webm,.mov,.m4v"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void uploadLocalFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BackToDeckButton onClick={() => setActiveTab('deck')} label={t('nav.backToDeck')} />
          <div>
            <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[#111112]">
              {t('vault.fullTitle')}
            </h2>
            <p className="text-xs text-[#76767E]">
              {tracks.length} {tracks.length === 1 ? t('vault.track') : t('vault.tracks')}
            </p>
          </div>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <div className="relative min-w-0 flex-1 sm:flex-none">
            <Search className="pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2 text-[#8E8E96]" />
            <input
              type="text"
              value={vaultSearch}
              onChange={(e) => setVaultSearch(e.target.value)}
              placeholder={t('vault.searchPlaceholder')}
              className="h-10 w-full rounded-full border border-black/[0.06] bg-white pr-3 pl-8 text-xs text-[#111112] outline-none transition focus:border-[#FF5D0A] sm:h-9 sm:w-[200px]"
            />
          </div>

          <select
            aria-label="Sort vault tracks"
            value={sortBy}
            onChange={(e) => setSortBy(e.target.value as typeof sortBy)}
            className="h-10 cursor-pointer rounded-full border border-black/[0.06] bg-white px-3.5 text-xs font-medium text-[#111112] outline-none sm:h-9"
          >
            <option value="newest">{t('vault.sortNewest')}</option>
            <option value="title">{t('vault.sortTitle')}</option>
            <option value="bpm">{t('vault.sortBpm')}</option>
            <option value="duration">Duration</option>
          </select>

          <button
            type="button"
            disabled={isScanningDevice}
            onClick={() => void scanDeviceMusic()}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#0E0E0F] px-3.5 text-xs font-semibold text-white shadow-xs transition hover:bg-[#FF5D0A] disabled:opacity-60 sm:h-9"
          >
            {isScanningDevice ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <FolderSearch className="h-3.5 w-3.5 text-[#FF6A1A]" />
            )}
            <span>{isScanningDevice ? t('deck.scanning') : t('deck.scanDevice')}</span>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.06] bg-white px-3.5 text-xs font-semibold text-[#111112] transition hover:bg-[#F4F4F5] sm:h-9"
          >
            <Upload className="h-3.5 w-3.5" />
            <span>{t('vault.uploadMp3')}</span>
          </button>

          <button
            type="button"
            onClick={() => void pasteFromClipboard()}
            className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#FF5D0A] px-4 text-xs font-semibold text-white shadow-[0_8px_18px_rgba(255,93,10,0.28)] transition hover:bg-[#E84900] sm:h-9"
          >
            <ClipboardPaste className="h-3.5 w-3.5" />
            <span>{t('topbar.pasteLink')}</span>
          </button>
        </div>
      </div>

      {/* Vault Mode Switcher (Tracks | Playlists | Smart Mixes) + Filter Pills */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="Vault sections"
          className="inline-flex items-center gap-1 rounded-full border border-black/[0.06] bg-[#F4F4F6] p-1"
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
                className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition ${
                  active
                    ? 'liquid-glass-accent bg-[#0E0E0F] text-white shadow-xs'
                    : 'text-[#52525B] hover:text-[#111112]'
                }`}
              >
                {tab.icon}
                <span>{tab.label}</span>
                {typeof tab.count === 'number' && tab.count > 0 && (
                  <span
                    className={`rounded-full px-1.5 py-[1px] text-[10px] font-bold tabular-nums ${
                      active ? 'bg-white/20 text-white' : 'bg-white text-[#76767E]'
                    }`}
                  >
                    {tab.count}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {vaultMode === 'tracks' && (
          <div className="studio-scroll-x flex items-center gap-2 pb-0.5">
            {VAULT_FILTERS.map((f) => {
              const active = vaultFilter === f;
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => setVaultFilter(f)}
                  className={`inline-flex h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-3.5 text-xs font-semibold transition sm:h-8 ${
                    active
                      ? 'liquid-glass-accent bg-[#0E0E0F] text-white shadow-xs'
                      : 'liquid-glass-btn border border-black/[0.05] bg-white text-[#52525B] hover:text-[#111112]'
                  }`}
                >
                  {f === 'Videos' && <Film className="h-3 w-3" />}
                  <span>{t(VAULT_FILTER_KEY[f])}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {/* Vault Body: Online | Playlists | Smart Mixes | Track Rows */}
      {vaultMode === 'online' ? (
        <OnlineMusicSearchPanel />
      ) : vaultMode === 'playlists' ? (
        <div className="rounded-[26px] border border-black/[0.04] bg-white p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
          <VaultPlaylistsPanel />
        </div>
      ) : vaultMode === 'mixes' ? (
        <div className="rounded-[26px] border border-black/[0.04] bg-white p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
          <VaultSmartMixesPanel />
        </div>
      ) : (
      <div className="flex flex-col gap-2.5">
        {sortedTracks.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[24px] border border-dashed border-black/10 bg-white/80 px-4 py-14 text-center">
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0E0E0F] text-[#FF6A1A] shadow-md">
              <Disc3 className="h-6 w-6" />
            </div>
            <p className="mt-3 font-display text-sm font-bold text-[#111112]">
              {tracks.length === 0 ? t('vault.emptyTitle') : t('vault.noMatches')}
            </p>
            <p className="mt-1 max-w-xs text-xs text-[#76767E]">
              {t('vault.emptySubtitle')}
            </p>
            {tracks.length === 0 && (
              <div className="mt-4 flex flex-wrap items-center justify-center gap-2.5">
                <button
                  type="button"
                  disabled={isScanningDevice}
                  onClick={() => void scanDeviceMusic()}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#FF5D0A] px-4 text-xs font-semibold text-white shadow-[0_8px_18px_rgba(255,93,10,0.28)] transition hover:bg-[#E84900] disabled:opacity-65"
                >
                  {isScanningDevice ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <FolderSearch className="h-3.5 w-3.5" />
                  )}
                  <span>{isScanningDevice ? t('deck.scanning') : t('deck.scanDevice')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#0E0E0F] px-4 text-xs font-semibold text-white transition hover:bg-[#1E1E24]"
                >
                  <Upload className="h-3.5 w-3.5 text-[#FF6A1A]" />
                  <span>{t('vault.uploadMp3')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => void pasteFromClipboard()}
                  className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-4 text-xs font-semibold text-[#111112] transition hover:border-[#FF5D0A] hover:text-[#FF5D0A]"
                >
                  <ClipboardPaste className="h-3.5 w-3.5 text-[#FF5D0A]" />
                  <span>{t('topbar.pasteLink')}</span>
                </button>
              </div>
            )}
          </div>
        ) : (
          sortedTracks.map((track) => {
            const isCurrent = track.id === currentTrackId;
            const isTrackPlaying = isCurrent && isPlaying;
            const badge = SOURCE_BADGE[track.sourceType];
            const miniPeaks = track.peaks.filter((_, i) => i % 2 === 0);

            return (
              <div
                key={track.id}
                onContextMenu={(e) => openTrackContextMenu(track.id, e)}
                className={`group flex flex-wrap items-center gap-3.5 rounded-[22px] border p-3 transition sm:flex-nowrap ${
                  isCurrent
                    ? 'border-[#FF5D0A]/35 bg-[#FFF9F6] shadow-[0_10px_26px_rgba(255,93,10,0.08)]'
                    : 'border-black/[0.04] bg-white shadow-[0_2px_12px_rgba(0,0,0,0.03)] hover:shadow-[0_10px_24px_rgba(0,0,0,0.06)]'
                }`}
              >
                {/* Cover Art + Play/Pause Overlay */}
                <button
                  type="button"
                  onClick={() => (isCurrent ? togglePlay() : selectTrack(track.id, true))}
                  aria-label={isTrackPlaying ? `Pause ${track.title}` : `Play ${track.title}`}
                  className="relative h-13 w-13 shrink-0 cursor-pointer overflow-hidden rounded-[15px] bg-[#141416]"
                >
                  <img
                    src={track.coverUrl}
                    alt={track.title}
                    loading="lazy"
                    decoding="async"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-105"
                  />
                  <span
                    className={`absolute inset-0 flex items-center justify-center bg-black/45 text-white transition ${
                      isCurrent ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isTrackPlaying ? (
                      <Pause className="h-4 w-4 fill-current" />
                    ) : (
                      <Play className="ml-0.5 h-4 w-4 fill-current" />
                    )}
                  </span>
                </button>

                {/* Title, Artist & Source */}
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <h3 className="truncate font-display text-[14.5px] font-bold text-[#111112]">
                      {track.title}
                    </h3>
                    <span
                      className={`shrink-0 rounded-full px-2 py-[2px] text-[10px] font-bold tracking-wide ${badge.style}`}
                    >
                      {badge.label}
                    </span>
                  </div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-[#76767E]">
                    <span className="truncate">{track.artist}</span>
                    <span>·</span>
                    <span>{track.folder || track.genre}</span>
                    <span>·</span>
                    <span className="tabular-nums">{formatBytes(track.sizeBytes)}</span>
                  </div>
                </div>

                {/* Mini Peak Waveform Preview */}
                <div
                  aria-hidden="true"
                  className="hidden h-8 w-[150px] shrink-0 items-center gap-[2px] xl:flex"
                >
                  {miniPeaks.map((peak, idx) => (
                    <span
                      key={idx}
                      style={{ height: `${Math.max(18, Math.round(peak * 100))}%` }}
                      className={`w-[2.5px] rounded-full transition-colors ${
                        isCurrent ? 'bg-[#FF5D0A]' : 'bg-black/15 group-hover:bg-black/30'
                      }`}
                    />
                  ))}
                </div>

                {/* BPM & Duration */}
                <div className="hidden w-[92px] shrink-0 text-right md:block">
                  <div className="text-xs font-semibold text-[#111112] tabular-nums">
                    {formatTime(track.duration)}
                  </div>
                  <div className="text-[11px] text-[#8E8E96] tabular-nums">
                    {track.bpm && track.bpm > 0 ? `${track.bpm} BPM` : '-- BPM'}
                  </div>
                </div>

                {/* Actions */}
                <div className="flex w-full shrink-0 items-center justify-end gap-1.5 sm:w-auto">
                  <button
                    type="button"
                    onClick={() => void toggleFavorite(track.id)}
                    aria-label={track.favorite ? 'Remove favorite' : 'Favorite track'}
                    className={`flex h-10 w-10 cursor-pointer items-center justify-center rounded-full transition sm:h-9 sm:w-9 ${
                      track.favorite
                        ? 'bg-[#FFF0E8] text-[#FF5D0A]'
                        : 'bg-[#F4F4F5] text-[#76767E] hover:text-[#111112]'
                    }`}
                  >
                    <Heart className={`h-4 w-4 ${track.favorite ? 'fill-current' : ''}`} />
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      selectTrack(track.id, true);
                      setActiveTab('deck');
                    }}
                    className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full bg-[#0E0E0F] px-3.5 text-xs font-semibold text-white transition hover:bg-[#FF5D0A] sm:h-9"
                  >
                    <Disc3 className="h-3.5 w-3.5" />
                    <span>Spin</span>
                  </button>

                  {track.downloadUrl && (
                    <a
                      href={track.downloadUrl}
                      download={`${track.title}.${track.mediaKind === 'video' ? 'mp4' : 'mp3'}`}
                      title={track.mediaKind === 'video' ? t('menu.saveVideo') : 'Save .mp3 to device'}
                      className="liquid-glass-btn inline-flex h-10 items-center gap-1 rounded-full border border-black/[0.08] bg-white px-3 text-xs font-semibold text-[#111112] transition hover:border-[#FF5D0A] hover:text-[#FF5D0A] sm:h-9"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span className="hidden sm:inline">
                        {track.mediaKind === 'video' ? '.mp4' : '.mp3'}
                      </span>
                    </a>
                  )}

                  <button
                    type="button"
                    onClick={() => void deleteTrack(track.id)}
                    aria-label={`Remove ${track.title}`}
                    title="Remove track"
                    className="hidden h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-[#F4F4F5] text-[#76767E] transition hover:bg-[#FDE2DD] hover:text-[#C44536] sm:flex"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>

                  <button
                    type="button"
                    onClick={(e) => openTrackContextMenu(track.id, e)}
                    aria-label={`More options for ${track.title}`}
                    title="Track options"
                    className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[#F4F4F5] text-[#52525B] transition hover:bg-[#E4E4E7] hover:text-[#111112] sm:h-9 sm:w-9 lg:opacity-70 lg:hover:opacity-100"
                  >
                    <MoreVertical className="h-4 w-4" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
      )}
    </motion.div>
  );
};

/* ============================================================================
 * 2. CLIPBOARD MP3 DOWNLOADER VIEW (Batch Paste + Engine Diagnostics + Queue)
 * ============================================================================ */
const DownloaderView: React.FC = () => {
  const {
    downloadJobs,
    downloadFormat,
    setDownloadFormat,
    startClipboardDownload,
    pasteFromClipboard,
    uploadLocalFiles,
    backendHealth,
    refreshBackend,
    isUpdatingExtractor,
    updateNativeExtractor,
    selectTrack,
    setActiveTab,
    pushToast,
    openTrackContextMenu,
    t,
  } = useStudio();

  const [batchText, setBatchText] = useState('');
  const [dragging, setDragging] = useState(false);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleBatchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const lines = batchText
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => /^https?:\/\//i.test(l));

    if (lines.length === 0) {
      pushToast('Enter at least one valid http(s) URL (one per line)', 'warning');
      return;
    }

    lines.forEach((url) => {
      void startClipboardDownload(url);
    });
    setBatchText('');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
      void uploadLocalFiles(e.dataTransfer.files);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-1 flex-col gap-4 pb-4"
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.mp4,.webm,.mov,.m4v"
        multiple
        className="hidden"
        onChange={(e) => {
          if (e.target.files && e.target.files.length > 0) {
            void uploadLocalFiles(e.target.files);
            e.target.value = '';
          }
        }}
      />

      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BackToDeckButton onClick={() => setActiveTab('deck')} label={t('nav.backToDeck')} />
          <div>
            <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[#111112]">
              {t('downloader.batchTitle')}
            </h2>
            <p className="text-xs text-[#76767E]">
              {t('downloader.batchSubtitle')}
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void refreshBackend()}
          className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.06] bg-white px-3.5 text-xs font-semibold text-[#111112] transition hover:bg-[#F4F4F5]"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${backendHealth.checking ? 'animate-spin' : ''}`} />
          <span>Refresh Engine</span>
        </button>
      </div>

      {/* Main 2-Column Layout */}
      <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.25fr)_minmax(340px,1fr)]">
        {/* Left: Online Music Search + Batch Link Paste + Drag & Drop Upload */}
        <div className="flex flex-col gap-4">
          <OnlineMusicSearchPanel />

          <form
            onSubmit={handleBatchSubmit}
            className="rounded-[24px] border border-black/[0.04] bg-white p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]"
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="font-display text-[15.5px] font-bold text-[#111112]">
                  Batch Clipboard Link Queue
                </h3>
                <p className="text-xs text-[#76767E]">
                  Paste one or multiple URLs below (or hit Ctrl+V anywhere in YOUR MUSIC)
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center rounded-full border border-black/[0.08] bg-[#F4F4F6] p-0.5">
                  <button
                    type="button"
                    onClick={() => setDownloadFormat('audio')}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                      downloadFormat === 'audio'
                        ? 'liquid-glass-accent bg-[#FF5D0A] text-white'
                        : 'text-[#52525B] hover:text-[#111112]'
                    }`}
                  >
                    <Music className="h-3.5 w-3.5" />
                    <span>{t('downloader.formatAudio')}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setDownloadFormat('video')}
                    className={`inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full px-3 text-xs font-semibold transition ${
                      downloadFormat === 'video'
                        ? 'liquid-glass-accent bg-[#FF5D0A] text-white'
                        : 'text-[#52525B] hover:text-[#111112]'
                    }`}
                  >
                    <Film className="h-3.5 w-3.5" />
                    <span>{t('downloader.formatVideo')}</span>
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => void pasteFromClipboard()}
                  className="liquid-glass-btn inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#FFF0E8] px-3.5 text-xs font-semibold text-[#FF5D0A] transition hover:bg-[#FF5D0A] hover:text-white"
                >
                  <ClipboardPaste className="h-3.5 w-3.5" />
                  <span>Instant Clipboard Grab</span>
                </button>
              </div>
            </div>

            <textarea
              rows={4}
              value={batchText}
              onChange={(e) => setBatchText(e.target.value)}
              placeholder={
                'https://www.youtube.com/watch?v=...\nhttps://youtube.com/shorts/...\nhttps://www.tiktok.com/@artist/video/...\nhttps://soundcloud.com/...'
              }
              className="w-full rounded-2xl border border-black/10 bg-[#F7F7F8] p-3.5 font-mono text-xs text-[#111112] outline-none transition focus:border-[#FF5D0A]"
            />

            <div className="mt-3 flex items-center justify-between gap-3">
              <span className="text-[11.5px] text-[#76767E]">
                {downloadFormat === 'video'
                  ? 'HD MP4 video edits with live DSP Deck & Cinema Stage playback'
                  : 'Automatic ID3 tags, embedded cover art & instant turntable load'}
              </span>
              <button
                type="submit"
                className="liquid-glass-accent inline-flex h-10 cursor-pointer items-center gap-2 rounded-full bg-[#0E0E0F] px-5 text-xs font-semibold text-white shadow-sm transition hover:bg-[#FF5D0A]"
              >
                <Download className="h-3.5 w-3.5" />
                <span>{downloadFormat === 'video' ? t('downloader.getVideo') : t('downloader.batchButton')}</span>
              </button>
            </div>
          </form>

          {/* Drag & Drop Local Audio Zone */}
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={handleDrop}
            onClick={() => fileInputRef.current?.click()}
            role="button"
            tabIndex={0}
            onKeyDown={(e) => {
              if (e.key === 'Enter' || e.key === ' ') fileInputRef.current?.click();
            }}
            className={`flex cursor-pointer flex-col items-center justify-center rounded-[24px] border-2 border-dashed p-8 text-center transition ${
              dragging
                ? 'border-[#FF5D0A] bg-[#FFF5EF]'
                : 'border-black/12 bg-white hover:border-[#FF5D0A]/50 hover:bg-[#FAFAFB]'
            }`}
          >
            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-[#0E0E0F] text-white shadow-md">
              <Upload className="h-5 w-5" />
            </div>
            <h3 className="mt-3 font-display text-[15px] font-bold text-[#111112]">
              Drop local .mp3, .wav, .flac, or .mp4 video edits
            </h3>
            <p className="mt-1 text-xs text-[#76767E]">
              Click to browse audio &amp; video edits — persisted offline in your Vault &amp; routed through the DSP Deck
            </p>
          </div>
        </div>

        {/* Right: Engine Diagnostics + Active Download Queue */}
        <div className="flex flex-col gap-4">
          {/* Dark Hardware Engine Diagnostics Card */}
          <div className="rounded-[24px] bg-[#0D0D0E] p-5 text-white shadow-[0_14px_34px_rgba(0,0,0,0.18)]">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <h3 className="font-display text-[15px] font-bold text-white">
                  {backendHealth.isOnDeviceNative
                    ? t('downloader.onDeviceEngine')
                    : t('downloader.engineDiag')}
                </h3>
                <p className="text-[11px] text-white/50">
                  {backendHealth.isOnDeviceNative
                    ? 'Standalone Android extraction · Zero PC required'
                    : '127.0.0.1:3001 · /api proxy'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {backendHealth.isOnDeviceNative && (
                  <button
                    type="button"
                    disabled={isUpdatingExtractor}
                    onClick={() => void updateNativeExtractor()}
                    className="inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-semibold text-white transition hover:bg-[#FF5D0A] disabled:opacity-60"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${isUpdatingExtractor ? 'animate-spin' : ''}`}
                    />
                    <span>
                      {isUpdatingExtractor
                        ? t('downloader.updatingYtDlp')
                        : t('downloader.updateYtDlp')}
                    </span>
                  </button>
                )}
                <span
                  className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                    backendHealth.ok
                      ? 'bg-[#DDF7C8]/15 text-[#9BE868]'
                      : 'bg-[#FFF0E8]/15 text-[#FF9966]'
                  }`}
                >
                  <span
                    className={`h-2 w-2 rounded-full ${
                      backendHealth.ok ? 'bg-[#9BE868]' : 'bg-[#FF9966]'
                    }`}
                  />
                  {backendHealth.isOnDeviceNative
                    ? t('downloader.onDeviceReadyBadge')
                    : backendHealth.ok
                      ? 'Online'
                      : t('header.kpiBrowserVault')}
                </span>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-2.5">
              {[
                {
                  name: 'yt-dlp Extractor',
                  ok: backendHealth.ok && backendHealth.capabilities.ytDlp,
                  detail: backendHealth.ytDlpVersion || 'Not detected',
                },
                {
                  name: 'ffmpeg 320k MP3',
                  ok: backendHealth.ok && backendHealth.capabilities.ffmpeg,
                  detail: backendHealth.capabilities.ffmpeg ? 'libmp3lame ready' : 'Unavailable',
                },
                {
                  name: 'Direct Audio Stream',
                  ok: backendHealth.ok && backendHealth.capabilities.directAudio,
                  detail: 'HTTP 206 Range + CORS',
                },
                {
                  name: 'Saved Vault Files',
                  ok: backendHealth.ok,
                  detail: `${backendHealth.trackCount ?? 0} on disk`,
                },
              ].map((item) => (
                <div
                  key={item.name}
                  className="rounded-2xl border border-white/[0.06] bg-white/[0.04] p-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11.5px] font-semibold text-white/90">{item.name}</span>
                    <span
                      className={`h-2 w-2 rounded-full ${
                        item.ok ? 'bg-[#FF5D0A] shadow-[0_0_8px_#FF5D0A]' : 'bg-white/20'
                      }`}
                    />
                  </div>
                  <div className="mt-1 truncate text-[10.5px] text-white/50">{item.detail}</div>
                </div>
              ))}
            </div>
          </div>

          {/* Live Download Queue */}
          <div className="flex flex-1 flex-col rounded-[24px] border border-black/[0.04] bg-white p-5 shadow-[0_2px_14px_rgba(0,0,0,0.03)]">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="font-display text-[15px] font-bold text-[#111112]">
                {t('downloader.queueTitle')} ({downloadJobs.length})
              </h3>
              <span className="text-[11px] text-[#76767E]">Live</span>
            </div>

            {downloadJobs.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-2xl bg-[#F7F7F8] px-4 py-10 text-center">
                <Download className="h-6 w-6 text-[#A1A1AA]" />
                <p className="mt-2 text-xs font-semibold text-[#52525B]">
                  {t('downloader.queueEmpty')}
                </p>
              </div>
            ) : (
              <div className="studio-scroll-light flex max-h-[300px] flex-col gap-2.5">
                {downloadJobs.map((job) => (
                  <div
                    key={job.id}
                    onContextMenu={(e) => {
                      if (job.track) openTrackContextMenu(job.track.id, e);
                    }}
                    className="rounded-2xl border border-black/[0.05] bg-[#FAFAFB] p-3"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate text-xs font-semibold text-[#111112]">
                        {job.title || job.url}
                      </span>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          job.status === 'done'
                            ? 'bg-[#DDF7C8] text-[#357A19]'
                            : job.status === 'error'
                              ? 'bg-[#FDE2DD] text-[#C44536]'
                              : 'bg-[#FFF0E8] text-[#FF5D0A]'
                        }`}
                      >
                        {job.status}
                      </span>
                    </div>

                    <div className="mt-1.5 flex items-center justify-between text-[11px] text-[#76767E]">
                      <span className="truncate">{job.error || job.stage}</span>
                      <span className="tabular-nums font-medium">{Math.round(job.progress)}%</span>
                    </div>

                    <div className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-black/[0.07]">
                      <div
                        style={{ width: `${Math.min(100, Math.max(4, job.progress))}%` }}
                        className={`h-full rounded-full transition-all duration-300 ${
                          job.status === 'error'
                            ? 'bg-[#C44536]'
                            : job.status === 'done'
                              ? 'bg-[#357A19]'
                              : 'bg-[#FF5D0A]'
                        }`}
                      />
                    </div>

                    {job.status === 'done' && job.track && (
                      <div className="mt-2.5 flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => {
                            selectTrack(job.track!.id, true);
                            setActiveTab('deck');
                          }}
                          className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full bg-[#0E0E0F] px-3 text-[11px] font-semibold text-white transition hover:bg-[#FF5D0A] sm:h-7"
                        >
                          <Disc3 className="h-3 w-3" />
                          <span>Spin</span>
                        </button>
                        {job.track.downloadUrl && (
                          <a
                            href={job.track.downloadUrl}
                            download={`${job.track.title}.mp3`}
                            className="inline-flex h-8 items-center gap-1 rounded-full border border-black/10 bg-white px-3 text-[11px] font-semibold text-[#111112] transition hover:border-[#FF5D0A] hover:text-[#FF5D0A] sm:h-7"
                          >
                            <Download className="h-3 w-3" />
                            <span>Save .mp3</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={(e) => job.track && openTrackContextMenu(job.track.id, e)}
                          aria-label={`Track options for ${job.track.title}`}
                          className="ml-auto flex h-8 w-8 cursor-pointer items-center justify-center rounded-full bg-black/[0.06] text-[#52525B] transition hover:bg-black/10 sm:h-7 sm:w-7"
                        >
                          <MoreVertical className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

/* ============================================================================
 * 3. FX & MASTERING CONSOLE VIEW (Real-time 60fps Canvas + Full DSP Rack)
 * ============================================================================ */
const FxMasteringView: React.FC = () => {
  const {
    currentTrack,
    isPlaying,
    togglePlay,
    playPrev,
    playNext,
    volume,
    setVolume,
    muted,
    toggleMute,
    loopA,
    loopB,
    clearLoop,
    dsp,
    updateDsp,
    applyDspPreset,
    visualizerMode,
    setVisualizerMode,
    setStageModeOpen,
    audioEngine,
    setActiveTab,
    openTrackContextMenu,
    t,
  } = useStudio();

  const spectrumCanvasRef = useRef<HTMLCanvasElement>(null);

  // 60fps real-time spectrum & stereo VU monitor reading audioEngine directly
  useEffect(() => {
    let rafId = 0;
    const render = () => {
      const canvas = spectrumCanvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d');
        if (ctx) {
          const dpr = Math.min(window.devicePixelRatio || 1, 2);
          const width = canvas.clientWidth;
          const height = canvas.clientHeight;
          if (canvas.width !== Math.floor(width * dpr) || canvas.height !== Math.floor(height * dpr)) {
            canvas.width = Math.floor(width * dpr);
            canvas.height = Math.floor(height * dpr);
          }
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
          ctx.clearRect(0, 0, width, height);

          const metrics = audioEngine.getRealtimeMetrics();
          const barCount = 48;
          const gap = 4;
          const barW = Math.max(2, (width - gap * (barCount - 1)) / barCount);

          // Subtle grid lines
          ctx.strokeStyle = 'rgba(255,255,255,0.06)';
          ctx.lineWidth = 1;
          for (let g = 1; g <= 3; g++) {
            const y = (height / 4) * g;
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(width, y);
            ctx.stroke();
          }

          for (let i = 0; i < barCount; i++) {
            const binIdx = Math.min(metrics.bins.length - 1, Math.floor((i / barCount) * 84));
            const raw = metrics.bins[binIdx] / 255;
            const barH = Math.max(4, raw * (height - 10));
            const x = i * (barW + gap);
            const y = height - barH;

            const grad = ctx.createLinearGradient(0, height, 0, y);
            grad.addColorStop(0, '#FF5D0A');
            grad.addColorStop(0.65, '#FF8740');
            grad.addColorStop(1, '#FFD3B5');

            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.roundRect(x, y, barW, barH, [4, 4, 1, 1]);
            ctx.fill();
          }
        }
      }
      rafId = window.requestAnimationFrame(render);
    };
    rafId = window.requestAnimationFrame(render);
    return () => window.cancelAnimationFrame(rafId);
  }, [audioEngine]);

  const sliders: {
    key: 'low' | 'mid' | 'high' | 'reverb' | 'warmth' | 'speed' | 'boost';
    label: string;
    sublabel: string;
    min: number;
    max: number;
    step: number;
    defaultValue: number;
    format: (v: number) => string;
    accent?: boolean;
  }[] = [
    {
      key: 'low',
      label: 'LOW SHELF',
      sublabel: '100 Hz Sub',
      min: -12,
      max: 12,
      step: 0.5,
      defaultValue: 0,
      format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`,
    },
    {
      key: 'mid',
      label: 'MID PEAK',
      sublabel: '1 kHz Presence',
      min: -12,
      max: 12,
      step: 0.5,
      defaultValue: 0,
      format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`,
    },
    {
      key: 'high',
      label: 'HIGH SHELF',
      sublabel: '8 kHz Air',
      min: -12,
      max: 12,
      step: 0.5,
      defaultValue: 0,
      format: (v) => `${v > 0 ? '+' : ''}${v.toFixed(1)} dB`,
    },
    {
      key: 'reverb',
      label: 'HALL REVERB',
      sublabel: 'Convolver Hall',
      min: 0,
      max: 1,
      step: 0.02,
      defaultValue: 0.14,
      format: (v) => `${Math.round(v * 100)}%`,
    },
    {
      key: 'warmth',
      label: 'TAPE WARMTH',
      sublabel: 'Analog Saturation',
      min: 0,
      max: 1,
      step: 0.02,
      defaultValue: 0.16,
      format: (v) => `${Math.round(v * 100)}%`,
    },
    {
      key: 'speed',
      label: 'VINYL SPEED',
      sublabel: 'Pitch & Tempo',
      min: 0.55,
      max: 1.45,
      step: 0.01,
      defaultValue: 1.0,
      format: (v) => `${v.toFixed(2)}×`,
    },
    {
      key: 'boost',
      label: 'VOLUME BOOST',
      sublabel: 'Anti-Clip Limiter · 100–300%',
      min: 100,
      max: 300,
      step: 5,
      defaultValue: 100,
      format: (v) => `${Math.round(v)}%`,
      accent: true,
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-1 flex-col gap-4 pb-4"
    >
      {/* Toolbar */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BackToDeckButton onClick={() => setActiveTab('deck')} label={t('nav.backToDeck')} />
          <div>
            <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[#111112]">
              {t('fx.consoleTitle')}
            </h2>
            <p className="text-xs text-[#76767E]">
              {t('fx.consoleSubtitle')}
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => applyDspPreset('Original')}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.06] bg-white px-3.5 text-xs font-semibold text-[#111112] transition hover:bg-[#F4F4F5]"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            <span>{t('fx.resetAll')}</span>
          </button>
          <button
            type="button"
            onClick={() => setStageModeOpen(true)}
            className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full bg-[#0E0E0F] px-4 text-xs font-semibold text-white transition hover:bg-[#FF5D0A]"
          >
            <Maximize2 className="h-3.5 w-3.5" />
            <span>{t('deck.stage')}</span>
          </button>
        </div>
      </div>

      {/* Anodized Dark Hardware Mastering Rack */}
      <div className="studio-hardware-chassis rounded-[28px] p-5 text-white">
        {/* Top Monitor Strip + Transport */}
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/[0.07] pb-4">
          {currentTrack ? (
            <div
              onContextMenu={(e) => openTrackContextMenu(currentTrack.id, e)}
              className="flex items-center gap-3"
            >
              <img
                src={currentTrack.coverUrl}
                alt={currentTrack.title}
                loading="lazy"
                decoding="async"
                className="h-12 w-12 rounded-2xl object-cover ring-1 ring-white/15"
              />
              <div>
                <div className="flex items-center gap-2">
                  <span className="font-display text-base font-bold text-white">
                    {currentTrack.title}
                  </span>
                  <span className="rounded-full bg-[#FF5D0A]/20 px-2 py-0.5 text-[10px] font-semibold text-[#FF7A33]">
                    {dsp.preset}
                  </span>
                </div>
                <div className="text-xs text-white/55 tabular-nums">
                  {currentTrack.artist} · {formatTime(currentTrack.duration)} ·{' '}
                  {currentTrack.bpm && currentTrack.bpm > 0
                    ? `${Math.round(currentTrack.bpm * dsp.speed)} BPM`
                    : '-- BPM'}
                </div>
              </div>
            </div>
          ) : (
            <div className="flex items-center gap-3">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-white/[0.06] text-white/40">
                <Disc3 className="h-5 w-5" />
              </div>
              <div>
                <div className="font-display text-base font-bold text-white/80">
                  {t('fx.noTrackLoaded')}
                </div>
                <div className="text-xs text-white/45">
                  {t('deck.emptySubtitle')}
                </div>
              </div>
            </div>
          )}

          <div className="flex items-center gap-2">
            {(loopA !== null || loopB !== null) && (
              <button
                type="button"
                onClick={clearLoop}
                className="rounded-full bg-[#FF5D0A]/20 px-3 py-1.5 text-[11px] font-semibold text-[#FF7A33] transition hover:bg-[#FF5D0A]/30 cursor-pointer"
              >
                Clear A–B Loop
              </button>
            )}
            <button
              type="button"
              onClick={playPrev}
              aria-label="Previous track"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white/85 transition hover:bg-white/15"
            >
              <SkipBack className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={togglePlay}
              aria-label={isPlaying ? 'Pause' : 'Play'}
              className="flex h-10 w-10 cursor-pointer items-center justify-center rounded-full bg-[#FF5D0A] text-white shadow-[0_0_20px_rgba(255,93,10,0.45)] transition hover:bg-[#FF6A1A]"
            >
              {isPlaying ? (
                <Pause className="h-4 w-4 fill-current" />
              ) : (
                <Play className="ml-0.5 h-4 w-4 fill-current" />
              )}
            </button>
            <button
              type="button"
              onClick={playNext}
              aria-label="Next track"
              className="flex h-9 w-9 cursor-pointer items-center justify-center rounded-full bg-white/[0.08] text-white/85 transition hover:bg-white/15"
            >
              <SkipForward className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* Live 60fps Spectrum Analyzer Well */}
        <div className="studio-hardware-well mt-4 rounded-2xl p-3">
          <div className="mb-2 flex items-center justify-between text-[10.5px] font-semibold tracking-wider text-white/45 uppercase">
            <span className="flex items-center gap-1.5">
              <SlidersHorizontal className="h-3 w-3 text-[#FF5D0A]" />
              Live FFT Master Bus
            </span>
            <span>Web Audio 32-bit Float DSP</span>
          </div>
          <canvas ref={spectrumCanvasRef} className="h-[112px] w-full block" />
        </div>

        {/* Presets & Vinyl Crackle LED */}
        <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:justify-between">
          <div className="studio-scroll-x flex items-center gap-2 pb-0.5 sm:flex-wrap">
            {DSP_PRESET_ORDER.map((preset) => {
              const active = dsp.preset === preset;
              return (
                <button
                  key={preset}
                  type="button"
                  onClick={() => applyDspPreset(preset)}
                  className={`h-9 shrink-0 cursor-pointer rounded-full px-3.5 text-xs font-semibold transition sm:h-8 ${
                    active
                      ? 'bg-[#FF5D0A] text-white shadow-[0_0_18px_rgba(255,93,10,0.45)]'
                      : 'bg-white/[0.07] text-white/75 hover:bg-white/14 hover:text-white'
                  }`}
                >
                  {t(PRESET_KEY[preset])}
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => updateDsp({ vinylCrackle: !dsp.vinylCrackle })}
            className={`inline-flex h-8 cursor-pointer items-center gap-2 rounded-full border px-3.5 text-xs font-semibold transition ${
              dsp.vinylCrackle
                ? 'border-[#FF5D0A]/60 bg-[#FF5D0A]/20 text-[#FF8547]'
                : 'border-white/10 bg-white/[0.05] text-white/65 hover:text-white'
            }`}
          >
            <span
              className={`h-2 w-2 rounded-full ${
                dsp.vinylCrackle ? 'bg-[#FF5D0A] shadow-[0_0_8px_#FF5D0A]' : 'bg-white/30'
              }`}
            />
            <span>{t('fx.crackle')}</span>
          </button>
        </div>

        {/* Master Volume Control Strip (accessible on both mobile & desktop FX console) */}
        <div className="mt-4 rounded-2xl border border-white/[0.08] bg-white/[0.045] p-3.5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2.5">
              <button
                type="button"
                onClick={toggleMute}
                aria-label={muted || volume === 0 ? 'Unmute audio' : 'Mute audio'}
                className={`flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full transition ${
                  muted || volume === 0
                    ? 'bg-white/10 text-white/55 hover:bg-white/15 hover:text-white'
                    : 'bg-[#FF5D0A]/20 text-[#FF7A33] hover:bg-[#FF5D0A]/30'
                }`}
              >
                {muted || volume === 0 ? (
                  <VolumeX className="h-4 w-4" />
                ) : (
                  <Volume2 className="h-4 w-4" />
                )}
              </button>
              <div>
                <div className="text-[11px] font-bold tracking-wider text-white/90 uppercase">
                  {t('fx.masterVolume')}
                </div>
                <div className="text-[10.5px] text-white/45">
                  {muted || volume === 0 ? 'Muted' : 'Main Output Gain · 0–100%'}
                </div>
              </div>
            </div>
            <span className="rounded-lg bg-black/50 px-2.5 py-1 font-mono text-xs font-semibold text-[#FF7A33] tabular-nums">
              {muted ? '0%' : `${Math.round(volume * 100)}%`}
            </span>
          </div>
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={muted ? 0 : volume}
            onChange={(e) => setVolume(Number(e.target.value))}
            aria-label={t('fx.masterVolume')}
            className="studio-range mt-3 w-full"
          />
        </div>

        {/* 7 Precision DSP Channel Strips (incl. 100%–300% Volume Boost with Anti-Clip Limiter) */}
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {sliders.map((s) => {
            const val = dsp[s.key];
            const isBoostHot = s.accent && val > 100;
            return (
              <div
                key={s.key}
                className={`rounded-2xl border p-3.5 transition ${
                  s.accent
                    ? isBoostHot
                      ? 'border-[#FF5D0A]/50 bg-[#FF5D0A]/12 shadow-[0_0_24px_rgba(255,93,10,0.16)] sm:col-span-2 lg:col-span-3'
                      : 'border-white/[0.08] bg-white/[0.045] sm:col-span-2 lg:col-span-3'
                    : 'border-white/[0.06] bg-white/[0.035]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2 text-[11px] font-bold tracking-wider text-white/90">
                      {s.accent && <Zap className="h-3.5 w-3.5 text-[#FF6A1A]" />}
                      <span>{s.accent ? t('fx.volumeBoost') : s.label}</span>
                      {s.accent && (
                        <span className="rounded-full bg-[#FF5D0A]/20 px-2 py-[1px] text-[9.5px] font-semibold tracking-normal text-[#FF8547]">
                          {t('fx.antiClipLimiter')}
                        </span>
                      )}
                    </div>
                    <div className="text-[10.5px] text-white/45">{s.sublabel}</div>
                  </div>
                  <button
                    type="button"
                    onDoubleClick={() => updateDsp({ [s.key]: s.defaultValue })}
                    title="Double-click to reset"
                    className={`rounded-lg px-2.5 py-1 font-mono text-xs font-semibold tabular-nums ${
                      isBoostHot
                        ? 'bg-[#FF5D0A] text-white shadow-[0_0_12px_rgba(255,93,10,0.45)]'
                        : 'bg-black/50 text-[#FF7A33]'
                    }`}
                  >
                    {s.format(val)}
                  </button>
                </div>
                <input
                  type="range"
                  min={s.min}
                  max={s.max}
                  step={s.step}
                  value={val}
                  onChange={(e) => updateDsp({ [s.key]: Number(e.target.value) })}
                  aria-label={s.label}
                  className="studio-range mt-3 w-full"
                />
              </div>
            );
          })}
        </div>

        {/* Visualizer Mode Sync Bar */}
        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.07] pt-4">
          <span className="flex items-center gap-1.5 text-xs font-medium text-white/60">
            <Sparkles className="h-3.5 w-3.5 text-[#FF5D0A]" />
            Active Deck Visualizer Mode
          </span>
          <div className="flex flex-wrap items-center gap-1.5">
            {VISUALIZER_MODES.map((m) => {
              const active = visualizerMode === m.id;
              return (
                <button
                  key={m.id}
                  type="button"
                  onClick={() => setVisualizerMode(m.id)}
                  className={`h-8 cursor-pointer rounded-full px-3 text-xs font-semibold transition ${
                    active
                      ? 'bg-white text-[#111112]'
                      : 'bg-white/[0.07] text-white/70 hover:bg-white/14 hover:text-white'
                  }`}
                >
                  {t(VIZ_LABEL_KEY[m.id])}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </motion.div>
  );
};

/* ============================================================================
 * 4. STUDIO SETTINGS VIEW
 * ============================================================================ */
const SettingsView: React.FC = () => {
  const {
    settings,
    updateSettings,
    toggleLiquidGlass,
    visualizerMode,
    setVisualizerMode,
    backendHealth,
    refreshBackend,
    isUpdatingExtractor,
    updateNativeExtractor,
    appVersion,
    updateInfo,
    checkForUpdates,
    setActiveTab,
    pushToast,
    language,
    setLanguage,
    t,
  } = useStudio();

  const [apiUrlInput, setApiUrlInput] = useState(settings.apiBaseUrl);
  const [testingBackend, setTestingBackend] = useState(false);

  useEffect(() => {
    setApiUrlInput(settings.apiBaseUrl);
  }, [settings.apiBaseUrl]);

  const handleSaveAndTestBackend = async (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = apiUrlInput.trim().replace(/\/+$/, '');
    updateSettings({ apiBaseUrl: cleaned });
    setTestingBackend(true);
    const health = await refreshBackend(cleaned);
    setTestingBackend(false);
    if (health.ok) {
      pushToast(
        health.capabilities.ytDlp
          ? `Connected to YOUR MUSIC MP3 backend (yt-dlp ${health.ytDlpVersion ?? 'ready'})`
          : 'Connected to YOUR MUSIC companion backend',
        'success',
      );
    } else {
      pushToast(
        cleaned
          ? 'Saved URL, but server did not respond — staying in Browser Vault PWA mode'
          : 'Using Static PWA Browser Vault mode (run "npm run server" locally for YouTube MP3s)',
        'info',
      );
    }
  };

  const qualityOptions: StudioSettings['downloadQuality'][] = [
    '320kbps MP3 (Best)',
    '256kbps MP3',
    '192kbps MP3 (Fast)',
  ];

  const toggles: {
    label: string;
    description: string;
    checked: boolean;
    onChange: () => void;
    desktopOnly?: boolean;
  }[] = [
    {
      label: t('settings.ambientGlow'),
      description: 'YOUR MUSIC warm orange edge glow',
      checked: settings.ambientGlow,
      onChange: () => updateSettings({ ambientGlow: !settings.ambientGlow }),
    },
    {
      label: t('settings.autoPaste'),
      description: 'Ctrl+V',
      checked: settings.autoPasteClipboard,
      onChange: () => updateSettings({ autoPasteClipboard: !settings.autoPasteClipboard }),
    },
    {
      label: t('settings.autoPlay'),
      description: t('nav.deck'),
      checked: settings.autoPlayDownloaded,
      onChange: () => updateSettings({ autoPlayDownloaded: !settings.autoPlayDownloaded }),
    },
    {
      label: t('settings.navLabels'),
      description: t('nav.expandRail'),
      checked: settings.navExpanded,
      onChange: () => updateSettings({ navExpanded: !settings.navExpanded }),
      desktopOnly: true,
    },
  ];

  return (
    <motion.div
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.2 }}
      className="flex flex-1 flex-col gap-4 pb-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <BackToDeckButton onClick={() => setActiveTab('deck')} label={t('nav.backToDeck')} />
          <div>
            <h2 className="font-display text-[22px] font-bold tracking-[-0.02em] text-[#111112]">
              {t('settings.title')}
            </h2>
            <p className="text-xs text-[#76767E]">
              {t('settings.subtitle')}
            </p>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
        {/* Left Column: Theme + Language + Workspace Behavior + App Version & Updates */}
        <div className="flex flex-col gap-4">
          {/* Theme & Language Paired Row */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            {/* Theme Appearance Switcher Card */}
            <div className="flex flex-col justify-between rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_2px_14px_rgba(0,0,0,0.03)] sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  {settings.theme === 'black' ? (
                    <Moon className="h-4 w-4 text-[#FF5D0A]" />
                  ) : (
                    <Sun className="h-4 w-4 text-[#FF5D0A]" />
                  )}
                  <h3 className="font-display text-[14.5px] font-bold text-[#111112]">
                    {t('settings.themeTitle')}
                  </h3>
                </div>
              </div>
              <div className="mt-3.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => updateSettings({ theme: 'light' })}
                  aria-pressed={settings.theme === 'light'}
                  className={`flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition ${
                    settings.theme === 'light'
                      ? 'bg-[#FF5D0A] text-white shadow-[0_6px_16px_rgba(255,93,10,0.3)]'
                      : 'bg-[#F4F4F5] text-[#76767E] hover:text-[#111112]'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t('settings.themeLight')}</span>
                </button>
                <button
                  type="button"
                  onClick={() => updateSettings({ theme: 'black' })}
                  aria-pressed={settings.theme === 'black'}
                  className={`flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-full px-2 text-xs font-semibold transition ${
                    settings.theme === 'black'
                      ? 'bg-[#FF5D0A] text-white shadow-[0_6px_16px_rgba(255,93,10,0.3)]'
                      : 'bg-[#F4F4F5] text-[#76767E] hover:text-[#111112]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5 shrink-0" />
                  <span className="truncate">{t('settings.themeBlack')}</span>
                </button>
              </div>
            </div>

            {/* Language Switcher Card (English / Tiếng Việt) */}
            <div className="flex flex-col justify-between rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_2px_14px_rgba(0,0,0,0.03)] sm:p-5">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#FF5D0A]" />
                  <h3 className="font-display text-[14.5px] font-bold text-[#111112]">
                    {t('settings.languageTitle')}
                  </h3>
                </div>
              </div>
              <div className="mt-3.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setLanguage('en')}
                  aria-pressed={language === 'en'}
                  className={`flex h-10 cursor-pointer items-center justify-center rounded-full px-2 text-xs font-semibold transition ${
                    language === 'en'
                      ? 'bg-[#FF5D0A] text-white shadow-[0_6px_16px_rgba(255,93,10,0.3)]'
                      : 'bg-[#F4F4F5] text-[#76767E] hover:text-[#111112]'
                  }`}
                >
                  {t('settings.languageEn')}
                </button>
                <button
                  type="button"
                  onClick={() => setLanguage('vi')}
                  aria-pressed={language === 'vi'}
                  className={`flex h-10 cursor-pointer items-center justify-center rounded-full px-2 text-xs font-semibold transition ${
                    language === 'vi'
                      ? 'liquid-glass-accent bg-[#FF5D0A] text-white shadow-[0_6px_16px_rgba(255,93,10,0.3)]'
                      : 'liquid-glass-btn bg-[#F4F4F5] text-[#76767E] hover:text-[#111112]'
                  }`}
                >
                  {t('settings.languageVi')}
                </button>
              </div>
            </div>
          </div>

          {/* Liquid Glass Buttons Appearance Card */}
          <div className="flex flex-col gap-3 rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_2px_14px_rgba(0,0,0,0.03)] sm:p-5">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <Sparkles className="h-4 w-4 text-[#FF5D0A]" />
                  <h3 className="font-display text-[15px] font-bold text-[#111112]">
                    {t('settings.liquidGlassTitle')}
                  </h3>
                </div>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[#76767E]">
                  {t('settings.liquidGlassSubtitle')}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={settings.liquidGlass}
                aria-label={t('settings.liquidGlassTitle')}
                onClick={toggleLiquidGlass}
                className={`relative mt-0.5 h-7 w-12 shrink-0 cursor-pointer rounded-full transition-colors touch-manipulation ${
                  settings.liquidGlass ? 'bg-[#FF5D0A]' : 'bg-[#E4E4E7]'
                }`}
              >
                <span
                  className={`absolute top-0.5 left-0.5 h-6 w-6 rounded-full bg-white shadow-xs transition-transform ${
                    settings.liquidGlass ? 'translate-x-5' : 'translate-x-0'
                  }`}
                />
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={toggleLiquidGlass}
                className={`inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full px-4 text-xs font-semibold transition touch-manipulation ${
                  settings.liquidGlass
                    ? 'liquid-glass-accent bg-[#FF5D0A] text-white'
                    : 'liquid-glass-btn border border-black/[0.08] bg-[#F4F4F5] text-[#111112]'
                }`}
              >
                <Sparkles className="h-3.5 w-3.5" />
                <span>
                  {settings.liquidGlass ? t('settings.liquidGlassOn') : t('settings.liquidGlassOff')}
                </span>
              </button>
              <span className="liquid-glass-btn inline-flex h-9 items-center rounded-full border border-black/[0.08] bg-[#F4F4F5] px-3.5 text-[11px] font-medium text-[#52525B]">
                {settings.theme === 'black' ? t('settings.themeBlack') : t('settings.themeLight')}
              </span>
            </div>
          </div>

          {/* Workspace & Clipboard Behavior Card */}
          <div className="flex flex-col rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_2px_14px_rgba(0,0,0,0.03)] sm:p-6">
            <div className="flex items-center gap-2 border-b border-black/[0.06] pb-4">
              <SlidersHorizontal className="h-4 w-4 text-[#FF5D0A]" />
              <div>
                <h3 className="font-display text-[15.5px] font-bold text-[#111112]">
                  {t('settings.behaviorTitle')}
                </h3>
              </div>
            </div>

            <div className="mt-2 divide-y divide-black/[0.05]">
              {toggles.map((item) => (
                <div
                  key={item.label}
                  className={`${item.desktopOnly ? 'hidden lg:flex' : 'flex'} items-center justify-between gap-4 py-4`}
                >
                  <div>
                    <div className="text-[13.5px] font-semibold text-[#111112]">{item.label}</div>
                    <div className="mt-0.5 text-[11.5px] text-[#76767E]">{item.description}</div>
                  </div>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={item.checked}
                    onClick={item.onChange}
                    className={`relative h-6 w-11 shrink-0 cursor-pointer rounded-full transition-colors ${
                      item.checked ? 'bg-[#FF5D0A]' : 'bg-[#E4E4E7]'
                    }`}
                  >
                    <span
                      className={`absolute top-0.5 left-0.5 h-5 w-5 rounded-full bg-white shadow-xs transition-transform ${
                        item.checked ? 'translate-x-5' : 'translate-x-0'
                      }`}
                    />
                  </button>
                </div>
              ))}
            </div>
          </div>

          {/* App Version & Updates Card */}
          <div className="flex flex-col rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_2px_14px_rgba(0,0,0,0.03)] sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Smartphone className="h-4 w-4 text-[#FF5D0A]" />
                <h3 className="font-display text-[15.5px] font-bold text-[#111112]">
                  {t('settings.updatesTitle')}
                </h3>
              </div>
              <span
                className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                  updateInfo.hasUpdate
                    ? 'bg-[#FFF0E8] text-[#FF5D0A]'
                    : updateInfo.checking
                      ? 'bg-[#F4F4F5] text-[#52525B]'
                      : updateInfo.error
                        ? 'bg-[#FEF3C7] text-[#B45309]'
                        : 'bg-[#DDF7C8] text-[#357A19]'
                }`}
              >
                {updateInfo.hasUpdate
                  ? `${t('settings.updateAvailable')} · v${updateInfo.latestVersion}`
                  : updateInfo.checking
                    ? t('settings.checkingUpdates')
                    : updateInfo.error
                      ? t('settings.updateCheckFailed')
                      : t('settings.upToDate')}
              </span>
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2.5 text-xs text-[#76767E]">
              <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F4F5] px-3 py-1 font-mono text-[11.5px] font-semibold text-[#111112]">
                v{appVersion}
              </span>
              {!updateInfo.error && updateInfo.latestVersion && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-[#F4F4F5] px-3 py-1 font-mono text-[11.5px] font-medium text-[#52525B]">
                  → v{updateInfo.latestVersion}
                </span>
              )}
            </div>

            <p className="mt-2.5 text-[11.5px] leading-relaxed text-[#76767E]">
              {t('settings.inPlaceHint')}
            </p>

            <div className="mt-4 flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                disabled={updateInfo.checking}
                onClick={() => void checkForUpdates(true)}
                className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border border-black/[0.08] bg-white px-4 text-xs font-semibold text-[#111112] transition hover:border-[#FF5D0A] hover:text-[#FF5D0A] disabled:opacity-60"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${updateInfo.checking ? 'animate-spin' : ''}`} />
                <span>
                  {updateInfo.checking ? t('settings.checkingUpdates') : t('settings.checkUpdates')}
                </span>
              </button>

              {updateInfo.hasUpdate ? (
                <a
                  href={updateInfo.apkUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full bg-[#FF5D0A] px-4 text-xs font-semibold text-white shadow-[0_8px_18px_rgba(255,93,10,0.3)] transition hover:bg-[#E84900]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('settings.downloadUpdateApk')}</span>
                </a>
              ) : updateInfo.error ? (
                <a
                  href={updateInfo.releaseUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-10 items-center gap-1.5 rounded-full border border-black/[0.08] bg-[#F4F4F5] px-4 text-xs font-semibold text-[#111112] transition hover:border-[#FF5D0A] hover:text-[#FF5D0A]"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>{t('settings.viewReleases')}</span>
                </a>
              ) : null}
            </div>
          </div>
        </div>

        {/* Right Card: Audio Extraction & Default Deck Visualizer */}
        <div className="flex flex-col justify-between gap-5 rounded-[24px] border border-black/[0.04] bg-white p-4 shadow-[0_2px_14px_rgba(0,0,0,0.03)] sm:p-6">
          <div className="space-y-6">
            <div>
              <div className="flex items-center gap-2">
                <Volume2 className="h-4 w-4 text-[#FF5D0A]" />
                <h3 className="font-display text-[15.5px] font-bold text-[#111112]">
                  {t('settings.qualityTitle')}
                </h3>
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {qualityOptions.map((opt) => {
                  const active = settings.downloadQuality === opt;
                  return (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => {
                        updateSettings({ downloadQuality: opt });
                        pushToast(`${t('settings.qualityTitle')}: ${opt}`, 'info');
                      }}
                      className={`flex cursor-pointer items-center gap-1.5 rounded-full px-3.5 py-2 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#FF5D0A] text-white shadow-[0_6px_16px_rgba(255,93,10,0.28)]'
                          : 'bg-[#F4F4F5] text-[#52525B] hover:text-[#111112]'
                      }`}
                    >
                      <Disc3 className="h-3.5 w-3.5" />
                      <span>{opt}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="border-t border-black/[0.06] pt-5">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-[#FF5D0A]" />
                <h3 className="font-display text-[15.5px] font-bold text-[#111112]">
                  {t('settings.visualizerTitle')}
                </h3>
              </div>
              <div className="mt-3.5 flex flex-wrap gap-2">
                {VISUALIZER_MODES.map((m) => {
                  const active = visualizerMode === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setVisualizerMode(m.id);
                        pushToast(t(VIZ_LABEL_KEY[m.id]), 'info');
                      }}
                      className={`h-9 cursor-pointer rounded-full px-3.5 text-xs font-semibold transition ${
                        active
                          ? 'bg-[#0E0E0F] text-white shadow-xs'
                          : 'bg-[#F4F4F5] text-[#52525B] hover:text-[#111112]'
                      }`}
                    >
                      {t(VIZ_LABEL_KEY[m.id])}
                    </button>
                  );
                })}
              </div>
            </div>
            <div className="border-t border-black/[0.06] pt-5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <Globe className="h-4 w-4 text-[#FF5D0A]" />
                  <h3 className="font-display text-[15.5px] font-bold text-[#111112]">
                    {t('settings.backendTitle')}
                  </h3>
                </div>
                <span
                  className={`rounded-full px-2.5 py-0.5 text-[10.5px] font-semibold ${
                    backendHealth.ok
                      ? 'bg-[#DDF7C8] text-[#357A19]'
                      : 'bg-[#FFF0E8] text-[#FF5D0A]'
                  }`}
                >
                  {backendHealth.isOnDeviceNative
                    ? t('downloader.onDeviceReadyBadge')
                    : backendHealth.ok
                      ? t('header.kpiMp3Ready')
                      : t('header.kpiBrowserVault')}
                </span>
              </div>
              <p className="mt-1 text-[11.5px] leading-relaxed text-[#76767E]">
                {t('settings.backendHint')}
              </p>

              <form
                onSubmit={(e) => void handleSaveAndTestBackend(e)}
                className="mt-3 flex flex-col gap-2 sm:flex-row sm:items-center"
              >
                <input
                  type="text"
                  value={apiUrlInput}
                  onChange={(e) => setApiUrlInput(e.target.value)}
                  placeholder="https://your-studio-server.example.com"
                  aria-label={t('settings.backendTitle')}
                  className="h-10 min-w-0 flex-1 rounded-xl border border-black/10 bg-[#F7F7F8] px-3 font-mono text-xs text-[#111112] outline-none transition focus:border-[#FF5D0A]"
                />
                <button
                  type="submit"
                  disabled={testingBackend}
                  className="inline-flex h-10 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-full bg-[#0E0E0F] px-4 text-xs font-semibold text-white transition hover:bg-[#FF5D0A] disabled:opacity-60"
                >
                  <RefreshCw className={`h-3.5 w-3.5 ${testingBackend ? 'animate-spin' : ''}`} />
                  <span>{testingBackend ? t('settings.checkingUpdates') : t('settings.saveAndTest')}</span>
                </button>
              </form>
            </div>
          </div>

          {/* Compact Hardware Engine Strip */}
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0D0D0E] px-4 py-3.5 text-white">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <span
                  className={`h-2 w-2 shrink-0 rounded-full ${
                    backendHealth.ok ? 'bg-[#9BE868]' : 'bg-[#FF8A4C]'
                  }`}
                />
                <span className="truncate">
                  {backendHealth.isOnDeviceNative
                    ? 'On-Device MP3 Engine · Built-in yt-dlp + ffmpeg'
                    : backendHealth.ok
                      ? 'Companion MP3 Engine Online'
                      : 'Browser Vault PWA Mode Active'}
                </span>
              </div>
              <div className="mt-0.5 truncate text-[11px] text-white/55">
                {backendHealth.isOnDeviceNative
                  ? `On-Device Ready · yt-dlp ${backendHealth.ytDlpVersion ?? 'built-in'} · YouTube, Shorts & TikTok MP3`
                  : backendHealth.ok
                    ? `yt-dlp ${backendHealth.ytDlpVersion ?? 'ready'} · ffmpeg ${
                        backendHealth.capabilities.ffmpeg ? '320k MP3' : 'off'
                      } · ${backendHealth.trackCount ?? 0} saved tracks`
                    : 'Local MP3/WAV uploads & direct .mp3 URLs ready · Optional server for YT/SC'}
              </div>
            </div>
            <div className="flex shrink-0 items-center gap-2">
              {backendHealth.isOnDeviceNative && (
                <button
                  type="button"
                  disabled={isUpdatingExtractor}
                  onClick={() => void updateNativeExtractor()}
                  className="inline-flex h-8 cursor-pointer items-center gap-1.5 rounded-full bg-[#FF5D0A] px-3 text-[11px] font-semibold text-white transition hover:bg-[#FF6A1A] disabled:opacity-60"
                >
                  <RefreshCw
                    className={`h-3 w-3 ${isUpdatingExtractor ? 'animate-spin' : ''}`}
                  />
                  <span>{isUpdatingExtractor ? 'Updating...' : 'Update yt-dlp'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void refreshBackend()}
                className="inline-flex h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-white/10 px-3 text-[11px] font-semibold text-white transition hover:bg-white/20"
              >
                <RefreshCw
                  className={`h-3 w-3 ${backendHealth.checking ? 'animate-spin' : ''}`}
                />
                <span>Check</span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </motion.div>
  );
};

export const SecondaryViews: React.FC = () => {
  const { activeTab } = useStudio();

  if (activeTab === 'vault') return <VaultView />;
  if (activeTab === 'downloader') return <DownloaderView />;
  if (activeTab === 'fx') return <FxMasteringView />;
  if (activeTab === 'settings') return <SettingsView />;
  return null;
};
