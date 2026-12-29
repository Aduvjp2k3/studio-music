import React, { useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowLeft,
  ArrowUp,
  Check,
  Film,
  ListMusic,
  ListPlus,
  MoreHorizontal,
  Pause,
  Pencil,
  Play,
  Plus,
  Shuffle,
  Trash2,
  X,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { formatTotalDuration } from '../../utils/libraryEngine';
import type { StudioTrack, UserPlaylist } from '../../types/studio';

interface VaultPlaylistsPanelProps {
  compact?: boolean;
}

function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.floor(sec || 0));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const VaultPlaylistsPanel: React.FC<VaultPlaylistsPanelProps> = ({ compact = false }) => {
  const {
    tracks,
    playlists,
    selectedPlaylistId,
    setSelectedPlaylistId,
    currentTrackId,
    isPlaying,
    activePlaybackSource,
    createPlaylist,
    renamePlaylist,
    deletePlaylist,
    removeTrackFromPlaylist,
    movePlaylistTrack,
    playPlaylist,
    queuePlaylist,
    togglePlay,
    openTrackContextMenu,
    setVaultMode,
    t,
  } = useStudio();

  const [isCreating, setIsCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameDraft, setRenameDraft] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const trackMap = useMemo(() => new Map(tracks.map((tr) => [tr.id, tr])), [tracks]);

  const selectedPlaylist = useMemo<UserPlaylist | null>(
    () => (selectedPlaylistId ? (playlists.find((p) => p.id === selectedPlaylistId) ?? null) : null),
    [playlists, selectedPlaylistId],
  );

  const handleCreateSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newName.trim();
    if (!trimmed) return;
    const created = createPlaylist(trimmed);
    if (created) {
      setNewName('');
      setIsCreating(false);
      setSelectedPlaylistId(created.id);
    }
  };

  const handleRenameSubmit = (e: React.FormEvent, playlistId: string) => {
    e.preventDefault();
    const trimmed = renameDraft.trim();
    if (!trimmed) return;
    renamePlaylist(playlistId, trimmed);
    setRenamingId(null);
    setRenameDraft('');
  };

  // Detail View for a Selected Playlist
  if (selectedPlaylist) {
    const resolvedTracks = selectedPlaylist.trackIds
      .map((id) => trackMap.get(id))
      .filter((tr): tr is StudioTrack => Boolean(tr));
    const totalSec = resolvedTracks.reduce((acc, tr) => acc + (tr.duration || 0), 0);
    const isThisPlaylistPlaying =
      activePlaybackSource.type === 'playlist' && activePlaybackSource.id === selectedPlaylist.id;

    return (
      <div className="flex min-h-0 flex-1 flex-col">
        {/* Back + Actions bar */}
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedPlaylistId(null);
              setRenamingId(null);
              setConfirmDeleteId(null);
            }}
            className="liquid-glass-btn inline-flex min-h-[36px] items-center gap-1.5 rounded-full bg-[#F4F4F6] px-3 py-1.5 text-[11px] font-semibold text-[#111111] transition-transform hover:bg-[#EAEAEF] active:scale-[0.97]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            <span>{t('playlists.backToList')}</span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setRenamingId(selectedPlaylist.id);
                setRenameDraft(selectedPlaylist.name);
              }}
              className="liquid-glass-btn inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F4F6] text-[#55555B] transition-colors hover:bg-[#EAEAEF] hover:text-[#111111]"
              aria-label={t('playlists.rename')}
              title={t('playlists.rename')}
            >
              <Pencil className="h-3.5 w-3.5" />
            </button>
            {confirmDeleteId === selectedPlaylist.id ? (
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => {
                    deletePlaylist(selectedPlaylist.id);
                    setConfirmDeleteId(null);
                  }}
                  className="inline-flex h-8 items-center rounded-full bg-red-500 px-3 text-[11px] font-semibold text-white"
                >
                  {t('vault.confirmDeleteAction')}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmDeleteId(null)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-full bg-[#F4F4F6] text-[#666]"
                  aria-label={t('vault.cancel')}
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setConfirmDeleteId(selectedPlaylist.id)}
                className="liquid-glass-btn inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#F4F4F6] text-[#55555B] transition-colors hover:bg-red-500/15 hover:text-red-500"
                aria-label={t('playlists.delete')}
                title={t('playlists.delete')}
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            )}
          </div>
        </div>

        {/* Playlist Header */}
        <div className="mb-3 rounded-[18px] bg-[#F7F7F9] p-3.5">
          {renamingId === selectedPlaylist.id ? (
            <form
              onSubmit={(e) => handleRenameSubmit(e, selectedPlaylist.id)}
              className="flex items-center gap-2"
            >
              <input
                type="text"
                value={renameDraft}
                onChange={(e) => setRenameDraft(e.target.value)}
                autoFocus
                className="min-w-0 flex-1 rounded-xl border border-black/10 bg-white px-3 py-2 text-[13px] font-semibold text-[#111111] outline-none focus:border-[#FF5D0A]"
              />
              <button
                type="submit"
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-[#FF5D0A] text-white"
                aria-label="Save name"
              >
                <Check className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setRenamingId(null)}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-black/5 text-[#555]"
                aria-label={t('vault.cancel')}
              >
                <X className="h-4 w-4" />
              </button>
            </form>
          ) : (
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <h4 className="truncate text-[16px] font-bold tracking-[-0.02em] text-[#111111]">
                  {selectedPlaylist.name}
                </h4>
                <p className="mt-0.5 text-[11px] font-medium text-[#7A7A82]">
                  {resolvedTracks.length}{' '}
                  {resolvedTracks.length === 1 ? t('vault.track') : t('vault.tracks')}
                  {totalSec > 0 ? ` · ${formatTotalDuration(totalSec)}` : ''}
                </p>
              </div>
              {isThisPlaylistPlaying && (
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.12em] text-[#FF5D0A]">
                  {t('deck.onAir')}
                </span>
              )}
            </div>
          )}

          {/* Action Row */}
          <div className="mt-3 flex flex-wrap items-center gap-2">
            <button
              type="button"
              disabled={resolvedTracks.length === 0}
              onClick={() => playPlaylist(selectedPlaylist.id, { shuffle: false })}
              className="liquid-glass-btn liquid-glass-accent inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-[#FF5D0A] px-3.5 py-1.5 text-[12px] font-semibold text-white shadow-[0_6px_16px_rgba(255,93,10,0.28)] transition-transform hover:bg-[#EA5306] active:scale-[0.97] disabled:opacity-40"
            >
              <Play className="h-3.5 w-3.5 fill-current" />
              <span className="whitespace-nowrap">{t('playlists.playAll')}</span>
            </button>
            <button
              type="button"
              disabled={resolvedTracks.length === 0}
              onClick={() => playPlaylist(selectedPlaylist.id, { shuffle: true })}
              className="liquid-glass-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-[#111111] shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-transform hover:bg-[#EFEFF2] active:scale-[0.97] disabled:opacity-40"
            >
              <Shuffle className="h-3.5 w-3.5" />
              <span className="whitespace-nowrap">{t('playlists.shuffle')}</span>
            </button>
            <button
              type="button"
              disabled={resolvedTracks.length === 0}
              onClick={() => queuePlaylist(selectedPlaylist.id)}
              className="liquid-glass-btn inline-flex min-h-[38px] items-center gap-1.5 rounded-full bg-white px-3 py-1.5 text-[12px] font-semibold text-[#111111] shadow-[0_1px_3px_rgba(0,0,0,0.06)] transition-transform hover:bg-[#EFEFF2] active:scale-[0.97] disabled:opacity-40"
            >
              <ListPlus className="h-3.5 w-3.5" />
              <span className="whitespace-nowrap">{t('playlists.addAllToQueue')}</span>
            </button>
          </div>
        </div>

        {/* Playlist Tracks with Up/Down Reorder */}
        <div
          className={`mobile-smooth-scroll flex-1 space-y-1.5 overflow-y-auto pr-0.5 ${
            compact ? 'max-h-[400px]' : ''
          }`}
        >
          {resolvedTracks.length === 0 ? (
            <div className="flex flex-col items-center justify-center rounded-[18px] border border-dashed border-black/10 px-4 py-8 text-center">
              <ListMusic className="mb-2 h-6 w-6 text-[#9B9BA3]" />
              <p className="max-w-[240px] text-[12px] text-[#7A7A82]">
                {t('playlists.emptyTracks')}
              </p>
              <button
                type="button"
                onClick={() => setVaultMode('tracks')}
                className="liquid-glass-btn mt-3 rounded-full bg-[#111111] px-4 py-2 text-[11px] font-semibold text-white"
              >
                {t('playlists.addTracksHint')}
              </button>
            </div>
          ) : (
            resolvedTracks.map((track, idx) => {
              const isActive = track.id === currentTrackId;
              const isTrackPlaying = isActive && isPlaying;
              return (
                <div
                  key={`${selectedPlaylist.id}-${track.id}-${idx}`}
                  onContextMenu={(e) => openTrackContextMenu(track.id, e)}
                  className={`group flex items-center gap-2.5 rounded-[16px] px-2.5 py-2 transition-colors ${
                    isActive ? 'bg-[#FFF3EC]' : 'bg-[#F8F8FA] hover:bg-[#F0F0F3]'
                  }`}
                >
                  {/* Position + Cover */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isActive) {
                        togglePlay();
                      } else {
                        playPlaylist(selectedPlaylist.id, { startTrackId: track.id });
                      }
                    }}
                    className="relative h-10 w-10 shrink-0 overflow-hidden rounded-xl bg-[#18181B]"
                    aria-label={`${isTrackPlaying ? t('menu.pause') : t('menu.play')} ${track.title}`}
                  >
                    <img
                      src={track.coverUrl}
                      alt={track.title}
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                    <span
                      className={`absolute inset-0 flex items-center justify-center bg-black/35 text-white transition-opacity ${
                        isActive ? 'opacity-100' : 'opacity-0 group-hover:opacity-100'
                      }`}
                    >
                      {isTrackPlaying ? (
                        <Pause className="h-4 w-4 fill-current" />
                      ) : (
                        <Play className="h-4 w-4 fill-current" />
                      )}
                    </span>
                  </button>

                  {/* Meta */}
                  <button
                    type="button"
                    onClick={() => {
                      if (isActive) togglePlay();
                      else playPlaylist(selectedPlaylist.id, { startTrackId: track.id });
                    }}
                    className="min-w-0 flex-1 text-left"
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className={`truncate text-[13px] font-semibold ${
                          isActive ? 'text-[#FF5D0A]' : 'text-[#111111]'
                        }`}
                      >
                        {track.title}
                      </span>
                      {track.mediaKind === 'video' && (
                        <Film className="h-3 w-3 shrink-0 text-[#FF5D0A]" aria-label="Video" />
                      )}
                    </div>
                    <p className="truncate text-[11px] text-[#7A7A82]">
                      {track.artist} · {formatDuration(track.duration)}
                    </p>
                  </button>

                  {/* Reorder Up/Down + Remove */}
                  <div className="flex shrink-0 items-center gap-0.5">
                    <button
                      type="button"
                      disabled={idx === 0}
                      onClick={() => movePlaylistTrack(selectedPlaylist.id, idx, 'up')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#66666D] transition-colors hover:bg-black/5 hover:text-[#111111] disabled:opacity-25"
                      aria-label={t('playlists.moveUp')}
                      title={t('playlists.moveUp')}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      disabled={idx === resolvedTracks.length - 1}
                      onClick={() => movePlaylistTrack(selectedPlaylist.id, idx, 'down')}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#66666D] transition-colors hover:bg-black/5 hover:text-[#111111] disabled:opacity-25"
                      aria-label={t('playlists.moveDown')}
                      title={t('playlists.moveDown')}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => removeTrackFromPlaylist(selectedPlaylist.id, track.id)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8A8A92] transition-colors hover:bg-red-500/10 hover:text-red-500"
                      aria-label={t('playlists.removeFromPlaylist')}
                      title={t('playlists.removeFromPlaylist')}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={(e) => openTrackContextMenu(track.id, e)}
                      className="inline-flex h-8 w-8 items-center justify-center rounded-lg text-[#8A8A92] transition-colors hover:bg-black/5 hover:text-[#111111]"
                      aria-label={`More actions for ${track.title}`}
                    >
                      <MoreHorizontal className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // Playlist Grid / List Overview
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Create Playlist Header / Form */}
      <div className="mb-3">
        {isCreating ? (
          <form onSubmit={handleCreateSubmit} className="flex items-center gap-2">
            <input
              type="text"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              placeholder={t('playlists.createPlaceholder')}
              autoFocus
              className="min-w-0 flex-1 rounded-2xl border border-black/10 bg-[#F7F7F9] px-3.5 py-2.5 text-[13px] font-medium text-[#111111] outline-none placeholder:text-[#8E8E96] focus:border-[#FF5D0A] focus:bg-white"
            />
            <button
              type="submit"
              disabled={!newName.trim()}
              className="liquid-glass-btn liquid-glass-accent inline-flex min-h-[40px] shrink-0 items-center rounded-2xl bg-[#FF5D0A] px-4 text-[12px] font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-40"
            >
              {t('playlists.createAction')}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsCreating(false);
                setNewName('');
              }}
              className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-2xl bg-[#F4F4F6] text-[#666]"
              aria-label={t('vault.cancel')}
            >
              <X className="h-4 w-4" />
            </button>
          </form>
        ) : (
          <button
            type="button"
            onClick={() => setIsCreating(true)}
            className="liquid-glass-btn flex min-h-[44px] w-full items-center justify-center gap-2 rounded-[16px] border border-dashed border-black/15 bg-[#F8F8FA] px-4 py-2.5 text-[12px] font-semibold text-[#111111] transition-all hover:border-[#FF5D0A]/50 hover:bg-[#FFF5EF] active:scale-[0.98]"
          >
            <Plus className="h-4 w-4 text-[#FF5D0A]" />
            <span>{t('playlists.new')}</span>
          </button>
        )}
      </div>

      {/* Playlists List */}
      <div
        className={`mobile-smooth-scroll flex-1 space-y-2 overflow-y-auto pr-0.5 ${
          compact ? 'max-h-[430px]' : ''
        }`}
      >
        {playlists.length === 0 ? (
          <div className="flex flex-col items-center justify-center rounded-[20px] bg-[#F8F8FA] px-5 py-9 text-center">
            <div className="mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FF5D0A]/10 text-[#FF5D0A]">
              <ListMusic className="h-6 w-6" />
            </div>
            <p className="text-[14px] font-bold text-[#111111]">{t('playlists.emptyTitle')}</p>
            <p className="mt-1 max-w-[240px] text-[12px] leading-relaxed text-[#7A7A82]">
              {t('playlists.emptySubtitle')}
            </p>
          </div>
        ) : (
          playlists.map((pl) => {
            const resolved = pl.trackIds
              .map((id) => trackMap.get(id))
              .filter((tr): tr is StudioTrack => Boolean(tr));
            const totalSec = resolved.reduce((acc, tr) => acc + (tr.duration || 0), 0);
            const covers = resolved.slice(0, 4).map((tr) => tr.coverUrl);

            return (
              <div
                key={pl.id}
                className="group flex items-center gap-3 rounded-[18px] bg-[#F8F8FA] p-2.5 transition-colors hover:bg-[#F1F1F5]"
              >
                {/* 2x2 Mosaic Artwork */}
                <button
                  type="button"
                  onClick={() => setSelectedPlaylistId(pl.id)}
                  className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl bg-[#1A1A1E]"
                  aria-label={`Open playlist ${pl.name}`}
                >
                  {covers.length >= 4 ? (
                    <div className="grid h-full w-full grid-cols-2 grid-rows-2">
                      {covers.map((c, idx) => (
                        <img
                          key={idx}
                          src={c}
                          alt=""
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ))}
                    </div>
                  ) : covers.length > 0 ? (
                    <img
                      src={covers[0]}
                      alt=""
                      loading="lazy"
                      className="h-full w-full object-cover"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-[#FF5D0A]">
                      <ListMusic className="h-5 w-5" />
                    </div>
                  )}
                </button>

                {/* Playlist Info */}
                <button
                  type="button"
                  onClick={() => setSelectedPlaylistId(pl.id)}
                  className="min-w-0 flex-1 text-left"
                >
                  <p className="truncate text-[13px] font-bold text-[#111111]">{pl.name}</p>
                  <p className="mt-0.5 truncate text-[11px] font-medium text-[#7A7A82]">
                    {resolved.length} {resolved.length === 1 ? t('vault.track') : t('vault.tracks')}
                    {totalSec > 0 ? ` · ${formatTotalDuration(totalSec)}` : ''}
                  </p>
                </button>

                {/* Quick Play + Queue */}
                <div className="flex shrink-0 items-center gap-1">
                  <button
                    type="button"
                    disabled={resolved.length === 0}
                    onClick={() => queuePlaylist(pl.id)}
                    className="liquid-glass-btn inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#55555B] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:text-[#111111] disabled:opacity-35"
                    aria-label={`${t('playlists.addAllToQueue')} ${pl.name}`}
                    title={t('playlists.addAllToQueue')}
                  >
                    <ListPlus className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={resolved.length === 0}
                    onClick={() => playPlaylist(pl.id, { shuffle: false })}
                    className="liquid-glass-btn liquid-glass-accent inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#FF5D0A] text-white shadow-[0_4px_12px_rgba(255,93,10,0.28)] transition-transform hover:bg-[#EA5306] active:scale-[0.95] disabled:opacity-35"
                    aria-label={`${t('playlists.playAll')} ${pl.name}`}
                    title={t('playlists.playAll')}
                  >
                    <Play className="ml-0.5 h-4 w-4 fill-current" />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
