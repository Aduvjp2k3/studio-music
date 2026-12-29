import React, { useEffect, useMemo } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowDown,
  ArrowUp,
  Film,
  ListMusic,
  Play,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { StudioTrack } from '../../types/studio';

interface UpNextQueueDrawerProps {
  open: boolean;
  onClose: () => void;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const UpNextQueueDrawer: React.FC<UpNextQueueDrawerProps> = ({ open, onClose }) => {
  const {
    tracks,
    currentTrack,
    isPlaying,
    upNextQueue,
    upcomingContextTrackIds,
    activePlaybackSource,
    moveQueueItem,
    removeQueueItem,
    clearUpNextQueue,
    playQueueItemNow,
    saveQueueAsPlaylist,
    selectTrack,
    t,
  } = useStudio();

  const trackMap = useMemo(() => new Map(tracks.map((tr) => [tr.id, tr])), [tracks]);

  const queuedEntries = useMemo(
    () =>
      upNextQueue
        .map((entry, index) => ({
          entry,
          index,
          track: trackMap.get(entry.trackId) ?? null,
        }))
        .filter((item): item is { entry: typeof item.entry; index: number; track: StudioTrack } =>
          Boolean(item.track),
        ),
    [upNextQueue, trackMap],
  );

  const upcomingTracks = useMemo(
    () =>
      upcomingContextTrackIds
        .map((id) => trackMap.get(id))
        .filter((tr): tr is StudioTrack => Boolean(tr)),
    [upcomingContextTrackIds, trackMap],
  );

  const sourceLabel =
    activePlaybackSource.type === 'vault'
      ? t('queue.vaultSource')
      : activePlaybackSource.label;

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  return (
    <AnimatePresence>
      {open && (
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 12 }}
          transition={{ duration: 0.18, ease: [0.22, 1, 0.36, 1] }}
          role="region"
          aria-label={t('queue.title')}
          className="mt-3 overflow-hidden rounded-[22px] border border-white/10 bg-[#121215] p-3.5 text-white shadow-[0_14px_36px_rgba(0,0,0,0.45)]"
        >
          {/* Drawer Header */}
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2 border-b border-white/10 pb-2.5">
            <div className="flex items-center gap-2">
              <ListMusic className="h-4 w-4 text-[#FF5D0A]" />
              <h4 className="text-[13px] font-bold tracking-[-0.01em] text-white">
                {t('queue.title')}
              </h4>
              {queuedEntries.length > 0 && (
                <span className="text-[11px] font-semibold tabular-nums text-[#FF5D0A]">
                  {queuedEntries.length}
                </span>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {(queuedEntries.length > 0 || currentTrack) && (
                <button
                  type="button"
                  onClick={() => {
                    saveQueueAsPlaylist();
                  }}
                  className="liquid-glass-btn inline-flex h-8 items-center gap-1 rounded-full bg-white/8 px-2.5 text-[11px] font-semibold text-white/85 transition-colors hover:bg-white/15 hover:text-white"
                  title={t('queue.saveAsPlaylist')}
                >
                  <Save className="h-3 w-3" />
                  <span className="whitespace-nowrap">{t('queue.saveAsPlaylist')}</span>
                </button>
              )}
              {queuedEntries.length > 0 && (
                <button
                  type="button"
                  onClick={clearUpNextQueue}
                  className="liquid-glass-btn inline-flex h-8 items-center gap-1 rounded-full bg-white/8 px-2.5 text-[11px] font-semibold text-white/70 transition-colors hover:bg-red-500/20 hover:text-red-300"
                  title={t('queue.clear')}
                >
                  <Trash2 className="h-3 w-3" />
                  <span className="whitespace-nowrap">{t('queue.clear')}</span>
                </button>
              )}
              <button
                type="button"
                onClick={onClose}
                className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-white/8 text-white/75 transition-colors hover:bg-white/15 hover:text-white"
                aria-label={t('queue.close')}
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mobile-smooth-scroll max-h-[300px] space-y-3 overflow-y-auto pr-0.5">
            {/* Now Playing */}
            {currentTrack && (
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                  {t('queue.nowPlaying')}
                </p>
                <div className="flex items-center gap-2.5 rounded-2xl border border-[#FF5D0A]/30 bg-[#FF5D0A]/10 px-2.5 py-2">
                  <img
                    src={currentTrack.coverUrl}
                    alt={currentTrack.title}
                    className="h-9 w-9 shrink-0 rounded-lg object-cover"
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5">
                      <p className="truncate text-[12.5px] font-bold text-white">
                        {currentTrack.title}
                      </p>
                      {currentTrack.mediaKind === 'video' && (
                        <Film className="h-3 w-3 shrink-0 text-[#FF5D0A]" />
                      )}
                    </div>
                    <p className="truncate text-[11px] text-white/60">{currentTrack.artist}</p>
                  </div>
                  <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.12em] text-[#FF5D0A]">
                    {isPlaying ? t('deck.onAir') : formatDuration(currentTrack.duration)}
                  </span>
                </div>
              </div>
            )}

            {/* Manual Up Next Queue */}
            <div>
              <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                {t('queue.upNext')}
              </p>

              {queuedEntries.length === 0 ? (
                <div className="rounded-2xl border border-dashed border-white/10 px-3 py-4 text-center">
                  <p className="text-[12px] font-semibold text-white/75">{t('queue.emptyTitle')}</p>
                  <p className="mt-0.5 text-[11px] text-white/45">{t('queue.emptySubtitle')}</p>
                </div>
              ) : (
                <div className="space-y-1">
                  {queuedEntries.map(({ entry, index, track }) => (
                    <div
                      key={entry.uid}
                      className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-2 py-1.5 transition-colors hover:bg-white/[0.08]"
                    >
                      <button
                        type="button"
                        onClick={() => playQueueItemNow(entry.uid)}
                        className="group relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-black/40"
                        aria-label={`${t('menu.play')} ${track.title}`}
                      >
                        <img
                          src={track.coverUrl}
                          alt={track.title}
                          className="h-full w-full object-cover"
                        />
                        <span className="absolute inset-0 flex items-center justify-center bg-black/45 opacity-0 transition-opacity group-hover:opacity-100">
                          <Play className="h-3.5 w-3.5 fill-current text-white" />
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => playQueueItemNow(entry.uid)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1">
                          <p className="truncate text-[12px] font-semibold text-white">
                            {track.title}
                          </p>
                          {track.mediaKind === 'video' && (
                            <Film className="h-3 w-3 shrink-0 text-[#FF5D0A]" />
                          )}
                        </div>
                        <p className="truncate text-[10.5px] text-white/50">
                          {track.artist} · {formatDuration(track.duration)}
                        </p>
                      </button>

                      <div className="flex shrink-0 items-center gap-0.5">
                        <button
                          type="button"
                          disabled={index === 0}
                          onClick={() => moveQueueItem(index, 'up')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-20"
                          aria-label={t('playlists.moveUp')}
                          title={t('playlists.moveUp')}
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          disabled={index === queuedEntries.length - 1}
                          onClick={() => moveQueueItem(index, 'down')}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white/60 transition-colors hover:bg-white/10 hover:text-white disabled:opacity-20"
                          aria-label={t('playlists.moveDown')}
                          title={t('playlists.moveDown')}
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => removeQueueItem(entry.uid)}
                          className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-white/50 transition-colors hover:bg-red-500/20 hover:text-red-300"
                          aria-label={t('queue.remove')}
                          title={t('queue.remove')}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Continuing from Active Source */}
            {upcomingTracks.length > 0 && (
              <div>
                <p className="mb-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-white/45">
                  {t('queue.continuingFrom')}: <span className="text-white/75">{sourceLabel}</span>
                </p>
                <div className="space-y-1">
                  {upcomingTracks.slice(0, 6).map((track) => (
                    <button
                      key={`upcoming-${track.id}`}
                      type="button"
                      onClick={() => selectTrack(track.id, true)}
                      className="flex w-full items-center gap-2.5 rounded-xl px-2 py-1.5 text-left transition-colors hover:bg-white/[0.06]"
                    >
                      <img
                        src={track.coverUrl}
                        alt={track.title}
                        className="h-8 w-8 shrink-0 rounded-lg object-cover opacity-85"
                      />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[12px] font-medium text-white/85">
                          {track.title}
                        </p>
                        <p className="truncate text-[10.5px] text-white/45">{track.artist}</p>
                      </div>
                      <span className="shrink-0 text-[10.5px] tabular-nums text-white/40">
                        {formatDuration(track.duration)}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
};
