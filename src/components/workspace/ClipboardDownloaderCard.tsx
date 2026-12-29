import React, { useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  AlertCircle,
  ArrowDownToLine,
  CheckCircle2,
  ClipboardPaste,
  Download,
  Film,
  Link2,
  Loader2,
  Music,
  Play,
  RefreshCw,
  RotateCcw,
  UploadCloud,
  X,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { DownloadJob } from '../../types/studio';

function formatShortUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    const host = parsed.hostname.replace(/^www\./, '');
    const path = parsed.pathname.length > 22 ? `${parsed.pathname.slice(0, 22)}…` : parsed.pathname;
    return `${host}${path === '/' ? '' : path}`;
  } catch {
    return raw.length > 34 ? `${raw.slice(0, 34)}…` : raw;
  }
}

function toSafeFilename(title: string): string {
  const cleaned = title.replace(/[<>:"/\\|?*]+/g, '').trim();
  return cleaned || 'your-music-track';
}

export const ClipboardDownloaderCard: React.FC = () => {
  const {
    tracks,
    backendHealth,
    refreshBackend,
    downloadJobs,
    downloadFormat,
    setDownloadFormat,
    startClipboardDownload,
    pasteFromClipboard,
    uploadLocalFiles,
    selectTrack,
    openTrackContextMenu,
    openOnlineSearch,
    settings,
    language,
    t,
  } = useStudio();

  const isBlack = settings.theme === 'black';

  const [urlInput, setUrlInput] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const [windowDragActive, setWindowDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const dragDepthRef = useRef(0);
  const windowDragDepthRef = useRef(0);

  // Desktop window-level drag-and-drop overlay when dragging audio files over the app
  useEffect(() => {
    const hasFiles = (e: DragEvent) =>
      Array.from(e.dataTransfer?.types ?? []).includes('Files');

    const onWindowDragEnter = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      windowDragDepthRef.current += 1;
      setWindowDragActive(true);
    };

    const onWindowDragOver = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
    };

    const onWindowDragLeave = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      windowDragDepthRef.current = Math.max(0, windowDragDepthRef.current - 1);
      if (windowDragDepthRef.current === 0) {
        setWindowDragActive(false);
      }
    };

    const onWindowDrop = (e: DragEvent) => {
      if (!hasFiles(e)) return;
      e.preventDefault();
      windowDragDepthRef.current = 0;
      setWindowDragActive(false);
      if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
        void handleFilesSelected(e.dataTransfer.files);
      }
    };

    window.addEventListener('dragenter', onWindowDragEnter);
    window.addEventListener('dragover', onWindowDragOver);
    window.addEventListener('dragleave', onWindowDragLeave);
    window.addEventListener('drop', onWindowDrop);
    return () => {
      window.removeEventListener('dragenter', onWindowDragEnter);
      window.removeEventListener('dragover', onWindowDragOver);
      window.removeEventListener('dragleave', onWindowDragLeave);
      window.removeEventListener('drop', onWindowDrop);
    };
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = urlInput.trim();
    if (!trimmed || submitting) return;
    if (!/^https?:\/\//i.test(trimmed) && !/^ytsearch\d*:/i.test(trimmed)) {
      openOnlineSearch(trimmed);
      setUrlInput('');
      return;
    }
    setSubmitting(true);
    try {
      await startClipboardDownload(trimmed);
      setUrlInput('');
    } finally {
      setSubmitting(false);
    }
  };

  const handleFilesSelected = async (files: FileList | File[] | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      await uploadLocalFiles(files);
    } finally {
      setUploading(false);
      if (fileInputRef.current) {
        fileInputRef.current.value = '';
      }
    }
  };

  const handleDragEnter = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    setDragActive(true);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setDragActive(false);
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setDragActive(false);
    void handleFilesSelected(e.dataTransfer.files);
  };

  const engineStatus = (() => {
    if (backendHealth.checking) {
      return {
        label: t('downloader.checking'),
        dotClass: 'bg-[#A1A1AA]',
        pillClass: isBlack
          ? 'bg-[#1A1A20] text-white/60 border-white/[0.08]'
          : 'bg-[#F4F4F6] text-[#76767E] border-black/[0.05]',
        title: t('downloader.checking'),
      };
    }
    if (backendHealth.ok && backendHealth.capabilities.ytDlp) {
      return {
        label: backendHealth.isOnDeviceNative
          ? t('downloader.onDeviceReady')
          : t('downloader.ytDlpReady'),
        dotClass: isBlack ? 'bg-emerald-400' : 'bg-[#357A19]',
        pillClass: isBlack
          ? 'bg-emerald-500/15 text-emerald-300 border-emerald-400/25'
          : 'bg-[#E4F8D2] text-[#2F6D15] border-[#357A19]/15',
        title: `${backendHealth.isOnDeviceNative ? 'Built-in on-device ' : ''}yt-dlp ${
          backendHealth.ytDlpVersion ?? 'installed'
        } · ${
          backendHealth.capabilities.ffmpeg ? '320kbps MP3 via ffmpeg' : 'Audio stream ready'
        }`,
      };
    }
    if (backendHealth.ok) {
      return {
        label: t('downloader.directReady'),
        dotClass: 'bg-[#FF5D0A]',
        pillClass: isBlack
          ? 'bg-[#FF5D0A]/15 text-[#FF884D] border-[#FF5D0A]/30'
          : 'bg-[#FFF3EC] text-[#D94A00] border-[#FF5D0A]/20',
        title: t('downloader.directReady'),
      };
    }
    return {
      label: t('downloader.browserVaultReady'),
      dotClass: isBlack ? 'bg-amber-400' : 'bg-[#E8A33A]',
      pillClass: isBlack
        ? 'bg-amber-500/15 text-amber-300 border-amber-400/25'
        : 'bg-[#FFF6E8] text-[#9A5B0B] border-[#E8A33A]/30',
      title: t('downloader.browserModeHint'),
    };
  })();

  const recentJobs: DownloadJob[] = downloadJobs.slice(0, 4);
  const offlineMode = !backendHealth.checking && !backendHealth.ok;

  return (
    <>
      {/* Desktop-only full-window drag-and-drop overlay (appears only while dragging files) */}
      <AnimatePresence>
        {windowDragActive && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.14 }}
            className="pointer-events-none fixed inset-0 z-[75] hidden items-center justify-center bg-[#09090B]/75 p-8 backdrop-blur-md lg:flex"
          >
            <div className="flex w-full max-w-[460px] flex-col items-center justify-center rounded-[30px] border-2 border-dashed border-[#FF5D0A] bg-[#111115]/95 px-8 py-10 text-center shadow-[0_24px_64px_rgba(0,0,0,0.6)]">
              <span className="flex h-14 w-14 items-center justify-center rounded-2xl bg-[#FF5D0A]/20 text-[#FF5D0A] ring-1 ring-[#FF5D0A]/40">
                <UploadCloud className="h-7 w-7" strokeWidth={2} />
              </span>
              <p className="mt-4 font-display text-[19px] font-bold tracking-[-0.02em] text-white">
                {t('downloader.dropOverlayTitle')}
              </p>
              <p className="mt-1.5 text-[12.5px] font-medium text-white/60">
                {t('downloader.dropOverlaySub')}
              </p>
            </div>
          </motion.div>
        )}
      </AnimatePresence>

      <section
        aria-label="Clipboard to MP3 downloader"
        className={`flex shrink-0 flex-col gap-3 rounded-[26px] border p-3.5 transition-colors sm:p-4 lg:gap-2.5 lg:rounded-[22px] lg:p-2.5 ${
          isBlack
            ? 'border-white/[0.08] bg-[#111114] shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
            : 'border-black/[0.04] bg-white shadow-[0_2px_14px_rgba(17,17,18,0.035)]'
        }`}
      >
        {/* Header Row (mobile/tablet only; desktop uses compact single-row URL bar) */}
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1.5 lg:hidden">
        <div className="flex shrink-0 items-center gap-2">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-xl ${
              isBlack ? 'bg-[#FF5D0A]/15 text-[#FF7A33]' : 'bg-[#FFF2EA] text-[#FF5D0A]'
            }`}
          >
            <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={2.2} />
          </span>
          <h2 className="whitespace-nowrap font-display text-[17px] font-bold leading-none tracking-[-0.025em] text-[#111112]">
            {t('downloader.title')}
          </h2>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            onClick={() => void refreshBackend()}
            title={engineStatus.title}
            className={`inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold leading-none transition hover:brightness-95 ${engineStatus.pillClass}`}
          >
            {backendHealth.checking ? (
              <RefreshCw className="h-2.5 w-2.5 animate-spin" />
            ) : (
              <span
                className={`h-1.5 w-1.5 rounded-full ${engineStatus.dotClass} ${
                  backendHealth.ok ? 'animate-pulse' : ''
                }`}
              />
            )}
            <span>{engineStatus.label}</span>
          </button>

          <span
            title={t('downloader.ctrlVBadge')}
            className={`hidden items-center gap-1 rounded-full border px-2 py-1 text-[10px] font-medium leading-none xl:inline-flex ${
              isBlack
                ? 'border-white/[0.08] bg-[#1A1A20] text-white/55'
                : 'border-black/[0.06] bg-[#F7F7F8] text-[#76767E]'
            }`}
          >
            <kbd className={`font-sans font-semibold ${isBlack ? 'text-white/90' : 'text-[#111112]'}`}>
              {t('downloader.ctrlVBadge')}
            </kbd>
          </span>
        </div>
      </div>

      {/* Dark-Accented URL Input Bar + Inline Audio MP3 / Video MP4 Format Switcher */}
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className={`flex flex-wrap items-center gap-1.5 rounded-[18px] p-1.5 pl-2.5 ring-1 transition focus-within:ring-2 focus-within:ring-[#FF5D0A]/80 sm:flex-nowrap ${
          isBlack
            ? 'bg-[#070709] shadow-[inset_0_2px_8px_rgba(0,0,0,0.65)] ring-white/[0.09]'
            : 'bg-[#101012] shadow-[inset_0_1px_0_rgba(255,255,255,0.06),0_8px_20px_rgba(12,12,14,0.12)] ring-black/15'
        }`}
      >
        {/* Compact MP3 / MP4 Format Toggle */}
        <div
          role="group"
          aria-label="Download format"
          className="flex shrink-0 items-center rounded-xl border border-white/10 bg-white/[0.05] p-0.5"
        >
          <button
            type="button"
            onClick={() => setDownloadFormat('audio')}
            aria-pressed={downloadFormat === 'audio'}
            title={t('downloader.formatAudio')}
            className={`inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-lg px-1.5 text-[10px] font-bold transition touch-manipulation ${
              downloadFormat === 'audio'
                ? 'liquid-glass-accent bg-[#FF5D0A] text-white'
                : 'text-white/55 hover:text-white'
            }`}
          >
            <Music className="h-2.5 w-2.5" />
            <span>MP3</span>
          </button>
          <button
            type="button"
            onClick={() => setDownloadFormat('video')}
            aria-pressed={downloadFormat === 'video'}
            title={t('downloader.formatVideo')}
            className={`inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-lg px-1.5 text-[10px] font-bold transition touch-manipulation ${
              downloadFormat === 'video'
                ? 'liquid-glass-accent bg-[#FF5D0A] text-white'
                : 'text-white/55 hover:text-white'
            }`}
          >
            <Film className="h-2.5 w-2.5" />
            <span>MP4</span>
          </button>
        </div>

        <div className="flex min-h-[40px] min-w-0 flex-1 items-center gap-1.5 sm:min-h-0">
          <Link2 className="hidden h-3.5 w-3.5 shrink-0 text-white/40 sm:block xl:block" strokeWidth={2} />
          <input
            type="text"
            inputMode="url"
            autoComplete="off"
            spellCheck={false}
            value={urlInput}
            onChange={(e) => setUrlInput(e.target.value)}
            placeholder={t('downloader.placeholder')}
            aria-label={t('downloader.placeholder')}
            className="w-full min-w-0 bg-transparent text-[16px] text-white placeholder-white/40 outline-none sm:text-[12px]"
          />

          {urlInput.length > 0 && (
            <button
              type="button"
              onClick={() => setUrlInput('')}
              aria-label="Clear URL input"
              className="flex h-7 w-7 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white sm:h-6 sm:w-6"
            >
              <X className="h-3 w-3" />
            </button>
          )}
        </div>

        {/* Mobile/Tablet Paste + Get MP3/MP4 buttons */}
        <button
          type="button"
          onClick={() => void pasteFromClipboard()}
          title={t('downloader.paste')}
          className="liquid-glass-accent flex h-[42px] flex-1 shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#FF5D0A] px-3 text-[12px] font-semibold text-white shadow-[0_4px_12px_rgba(255,93,10,0.4)] transition hover:bg-[#FF6C1F] active:scale-[0.98] touch-manipulation sm:h-[32px] sm:flex-none sm:px-2.5 sm:text-[11.5px] lg:hidden"
        >
          <ClipboardPaste className="h-3.5 w-3.5" strokeWidth={2.1} />
          <span>{t('downloader.paste')}</span>
        </button>

        <button
          type="submit"
          disabled={!urlInput.trim() || submitting}
          className="liquid-glass-dark flex h-[42px] flex-1 shrink-0 cursor-pointer items-center justify-center gap-1 rounded-xl border border-white/12 bg-white/10 px-3 text-[12px] font-semibold text-white transition hover:bg-white/18 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40 touch-manipulation sm:h-[32px] sm:flex-none sm:px-2.5 sm:text-[11.5px] lg:hidden"
        >
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5D0A]" />
          ) : (
            <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={2} />
          )}
          <span>{downloadFormat === 'video' ? t('downloader.getVideo') : t('downloader.getMp3')}</span>
        </button>

        {/* Desktop compact controls: upload button + vibrant orange Get MP3/MP4 */}
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          title={t('vault.uploadMp3')}
          aria-label={t('vault.uploadMp3')}
          className="liquid-glass-dark hidden h-[32px] w-[32px] shrink-0 cursor-pointer items-center justify-center rounded-xl border border-white/10 bg-white/[0.08] text-white/80 transition hover:bg-white/16 hover:text-white active:scale-[0.97] lg:flex"
        >
          {uploading ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-[#FF5D0A]" />
          ) : (
            <UploadCloud className="h-3.5 w-3.5" strokeWidth={2} />
          )}
        </button>

        <button
          type="submit"
          disabled={!urlInput.trim() || submitting}
          className="liquid-glass-accent hidden h-[32px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-[#FF5D0A] px-3 text-[11.5px] font-semibold text-white shadow-[0_4px_12px_rgba(255,93,10,0.4)] transition hover:bg-[#FF6C1F] active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-45 lg:flex"
        >
          {submitting ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={2.1} />
          )}
          <span>{downloadFormat === 'video' ? t('downloader.getVideo') : t('downloader.getMp3')}</span>
        </button>
      </form>

      {/* Hidden file input (shared across mobile drop strip & desktop upload button) */}
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="audio/*,video/*,.mp3,.wav,.m4a,.ogg,.flac,.aac,.webm,.mp4,.mov,.m4v"
        onChange={(e) => void handleFilesSelected(e.target.files)}
        className="hidden"
      />

      {/* Compact Local Drag & Drop Strip (mobile/tablet only; desktop uses window drag overlay + upload icon) */}
      <div
        role="button"
        tabIndex={0}
        onClick={() => fileInputRef.current?.click()}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            fileInputRef.current?.click();
          }
        }}
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        aria-label="Drop MP3, WAV, or MP4 video files here or click to browse"
        className={`flex min-h-[44px] cursor-pointer items-center justify-between gap-2.5 rounded-[16px] border border-dashed px-3 py-2 transition-all duration-150 touch-manipulation lg:hidden ${
          dragActive
            ? isBlack
              ? 'scale-[1.005] border-[#FF5D0A] bg-[#FF5D0A]/15 ring-2 ring-[#FF5D0A]/25'
              : 'scale-[1.005] border-[#FF5D0A] bg-[#FFF2EA] ring-2 ring-[#FF5D0A]/20'
            : offlineMode
              ? isBlack
                ? 'border-[#FF5D0A]/40 bg-[#181414] hover:border-[#FF5D0A]/75 hover:bg-[#1E1715]'
                : 'border-[#FF5D0A]/50 bg-[#FFF6F0] hover:border-[#FF5D0A] hover:bg-[#FFF1E8]'
              : isBlack
                ? 'border-white/[0.12] bg-[#17171C] hover:border-[#FF5D0A]/55 hover:bg-[#1C1919]'
                : 'border-black/[0.11] bg-[#F8F8FA] hover:border-[#FF5D0A]/45 hover:bg-[#FFF8F4]'
        }`}
      >

        <div className="flex min-w-0 items-center gap-2.5">
          <span
            className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
              dragActive
                ? 'bg-[#FF5D0A] text-white'
                : isBlack
                  ? 'bg-[#FF5D0A]/15 text-[#FF7A33]'
                  : 'bg-[#FFF0E6] text-[#FF5D0A]'
            }`}
          >
            {uploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <UploadCloud className="h-3.5 w-3.5" strokeWidth={2} />
            )}
          </span>
          <p className={`truncate text-[12.5px] font-medium ${isBlack ? 'text-white/85' : 'text-[#18181B]'}`}>
            {dragActive ? (
              <span className="font-semibold text-[#FF5D0A]">
                {language === 'vi' ? 'Thả để thêm vào Kho nhạc' : 'Release to import into Vault'}
              </span>
            ) : uploading ? (
              <span className={`font-medium ${isBlack ? 'text-white' : 'text-[#111112]'}`}>
                {language === 'vi' ? 'Đang nhập tệp nhạc / video…' : 'Importing audio / video…'}
              </span>
            ) : (
              <span>{t('downloader.chooseFromDevice')}</span>
            )}
          </p>
        </div>

        <span
          className={`shrink-0 rounded-full px-2.5 py-1 text-[10.5px] font-semibold ${
            offlineMode
              ? 'bg-[#FF5D0A] text-white shadow-[0_4px_10px_rgba(255,93,10,0.3)]'
              : isBlack
                ? 'hidden bg-[#222229] text-white/55 ring-1 ring-white/[0.08] sm:inline-block'
                : 'hidden bg-white text-[#9A9AA0] ring-1 ring-black/[0.05] sm:inline-block'
          }`}
        >
          {offlineMode ? t('downloader.pickFiles') : 'MP3 · WAV · MP4'}
        </span>
      </div>

      {/* Browser Vault guidance (mobile/tablet only; desktop header shows live status pill) */}
      {offlineMode && (
        <p
          className={`-mt-1 rounded-[14px] px-3 py-2 text-[11px] leading-relaxed lg:hidden ${
            isBlack
              ? 'border border-amber-400/20 bg-[#191611] text-amber-200/80'
              : 'bg-[#FFF8EE] text-[#8A5A14]'
          }`}
        >
          {t('downloader.browserModeHint')}
        </p>
      )}

      {/* Live Active Download Queue Strip */}
      <AnimatePresence initial={false}>
        {recentJobs.length > 0 && (
          <motion.div
            initial={{ opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            className="studio-scroll-light max-h-[132px] space-y-2 overflow-y-auto pr-0.5"
          >
            {recentJobs.map((job) => {
              const isWorking =
                job.status === 'queued' ||
                job.status === 'fetching' ||
                job.status === 'converting';
              const liveTrack = job.track
                ? tracks.find((t) => t.id === job.track!.id)
                : undefined;
              const isDone = job.status === 'done' && Boolean(liveTrack);
              const isRemoved = job.status === 'done' && Boolean(job.track) && !liveTrack;
              const isError = job.status === 'error';
              const coverThumb = liveTrack?.coverUrl || job.track?.coverUrl || job.thumbnail;
              const pct = Math.max(4, Math.min(100, Math.round(job.progress)));
              const isVideoJob = liveTrack?.mediaKind === 'video' || job.format === 'video';

              return (
                <div
                  key={job.id}
                  onContextMenu={
                    liveTrack ? (e) => openTrackContextMenu(liveTrack.id, e) : undefined
                  }
                  className={`rounded-[15px] border p-2.5 transition ${
                    isError
                      ? isBlack
                        ? 'border-red-400/25 bg-red-500/10'
                        : 'border-[#C44536]/20 bg-[#FFF7F6]'
                      : isDone
                        ? isBlack
                          ? 'border-emerald-400/25 bg-emerald-500/10'
                          : 'border-[#357A19]/15 bg-[#F8FBF6]'
                        : isBlack
                          ? 'border-white/[0.08] bg-[#17171C]'
                          : 'border-black/[0.05] bg-[#F8F8FA]'
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    {/* Thumbnail or Status Icon */}
                    {coverThumb ? (
                      <img
                        src={coverThumb}
                        alt={job.title || 'Track artwork'}
                        loading="lazy"
                        decoding="async"
                        onError={(e) => {
                          if (!e.currentTarget.dataset.fallbackApplied) {
                            e.currentTarget.dataset.fallbackApplied = '1';
                            e.currentTarget.src = './assets/artwork-cover.webp';
                          }
                        }}
                        className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-black/[0.08]"
                      />
                    ) : (
                      <span
                        className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg ${
                          isError
                            ? isBlack
                              ? 'bg-red-500/20 text-red-300'
                              : 'bg-[#FDE2DD] text-[#C44536]'
                            : isDone
                              ? isBlack
                                ? 'bg-emerald-500/20 text-emerald-300'
                                : 'bg-[#DDF7C8] text-[#357A19]'
                              : isBlack
                                ? 'bg-[#FF5D0A]/20 text-[#FF7A33]'
                                : 'bg-[#FFF1E8] text-[#FF5D0A]'
                        }`}
                      >
                        {isWorking ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : isDone ? (
                          <CheckCircle2 className="h-4 w-4" />
                        ) : (
                          <AlertCircle className="h-4 w-4" />
                        )}
                      </span>
                    )}

                    {/* Title & Stage */}
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-display text-[12px] font-semibold leading-tight text-[#111112]">
                        {job.track?.title || job.title || formatShortUrl(job.url)}
                      </p>
                      <p
                        className={`mt-0.5 truncate text-[10.5px] leading-tight ${
                          isError
                            ? isBlack
                              ? 'text-red-300'
                              : 'text-[#C44536]'
                            : 'text-[#76767E]'
                        }`}
                      >
                        {isError
                          ? job.error || job.stage
                          : isRemoved
                            ? t('downloader.removedFromVault')
                            : isDone
                              ? `${liveTrack?.artist || (language === 'vi' ? 'Đã nhập' : 'Imported')} · ${
                                  language === 'vi' ? 'Sẵn sàng' : 'Ready'
                                }`
                              : job.stage}
                      </p>
                    </div>

                    {/* Right Actions */}
                    <div className="flex shrink-0 items-center gap-1.5">
                      {isWorking && (
                        <span
                          className={`rounded-full px-2 py-0.5 text-[10.5px] font-bold tabular-nums ${
                            isBlack
                              ? 'bg-[#FF5D0A]/20 text-[#FF8547]'
                              : 'bg-[#FFF1E8] text-[#FF5D0A]'
                          }`}
                        >
                          {pct}%
                        </span>
                      )}

                      {isDone && liveTrack && (
                        <>
                          <button
                            type="button"
                            onClick={() => selectTrack(liveTrack.id, true)}
                            className="liquid-glass-accent inline-flex cursor-pointer items-center gap-1 rounded-full bg-[#FF5D0A] px-2.5 py-1 text-[10.5px] font-semibold text-white shadow-[0_4px_10px_rgba(255,93,10,0.28)] transition hover:bg-[#E84900]"
                          >
                            <Play className="h-2.5 w-2.5 fill-current" />
                            <span>{t('downloader.spin')}</span>
                          </button>
                          {liveTrack.downloadUrl && (
                            <a
                              href={liveTrack.downloadUrl}
                              download={`${toSafeFilename(liveTrack.title)}.${isVideoJob ? 'mp4' : 'mp3'}`}
                              className={`inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-[10.5px] font-semibold text-white transition ${
                                isBlack
                                  ? 'bg-white/15 hover:bg-white/25'
                                  : 'bg-[#111112] hover:bg-[#27272A]'
                              }`}
                            >
                              <Download className="h-2.5 w-2.5" />
                              <span>{isVideoJob ? '.MP4' : t('downloader.saveMp3')}</span>
                            </a>
                          )}
                        </>
                      )}

                      {(isError || isRemoved) && (
                        <button
                          type="button"
                          onClick={() => void startClipboardDownload(job.url)}
                          className={`inline-flex cursor-pointer items-center gap-1 rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition ${
                            isBlack
                              ? 'border-white/15 bg-white/10 text-white hover:bg-[#FF5D0A] hover:border-[#FF5D0A]'
                              : 'border-black/10 bg-white text-[#111112] hover:bg-[#111112] hover:text-white'
                          }`}
                        >
                          <RotateCcw className="h-2.5 w-2.5" />
                          <span>{isRemoved ? t('downloader.reget') : t('downloader.retry')}</span>
                        </button>
                      )}
                    </div>
                  </div>

                  {/* Real-time Progress Bar */}
                  {isWorking && (
                    <div
                      className={`mt-2 h-[4px] w-full overflow-hidden rounded-full ${
                        isBlack ? 'bg-white/10' : 'bg-black/[0.07]'
                      }`}
                    >
                      <div
                        className="h-full rounded-full bg-gradient-to-r from-[#FF5D0A] to-[#FF8A3D] transition-all duration-300"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  )}
                </div>
              );
            })}
          </motion.div>
        )}
      </AnimatePresence>
      </section>
    </>
  );
};
