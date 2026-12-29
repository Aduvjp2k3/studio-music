import React, { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { Check, ListMusic, Plus, X } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';

export const AddToPlaylistModal: React.FC = () => {
  const {
    playlistPickerTrackId,
    closePlaylistPicker,
    tracks,
    playlists,
    toggleTrackInPlaylist,
    createPlaylist,
    t,
  } = useStudio();

  const [newPlaylistName, setNewPlaylistName] = useState('');

  const track = playlistPickerTrackId
    ? (tracks.find((tr) => tr.id === playlistPickerTrackId) ?? null)
    : null;

  useEffect(() => {
    if (!track) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        closePlaylistPicker();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [track, closePlaylistPicker]);

  const handleCreateAndAdd = (e: React.FormEvent) => {
    e.preventDefault();
    if (!track) return;
    const trimmed = newPlaylistName.trim();
    if (!trimmed) return;
    createPlaylist(trimmed, [track.id]);
    setNewPlaylistName('');
    closePlaylistPicker();
  };

  return (
    <AnimatePresence>
      {track && (
        <div className="fixed inset-0 z-50 flex items-end justify-center sm:items-center sm:p-4">
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.16 }}
            onClick={closePlaylistPicker}
            className="fixed inset-0 bg-black/55"
          />

          <motion.div
            initial={{ opacity: 0, y: 28, scale: 0.98 }}
            animate={{ opacity: 1, y: 0, scale: 1 }}
            exit={{ opacity: 0, y: 20, scale: 0.98 }}
            transition={{ duration: 0.2, ease: [0.22, 1, 0.36, 1] }}
            role="dialog"
            aria-modal="true"
            aria-label={t('playlists.pickerTitle')}
            className="relative z-10 w-full max-w-[420px] rounded-t-[28px] border border-black/10 bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] shadow-[0_24px_64px_rgba(0,0,0,0.3)] sm:rounded-[26px]"
          >
            {/* Header */}
            <div className="mb-4 flex items-center justify-between gap-3">
              <div className="flex min-w-0 items-center gap-3">
                <img
                  src={track.coverUrl}
                  alt={track.title}
                  className="h-11 w-11 shrink-0 rounded-xl object-cover"
                />
                <div className="min-w-0">
                  <p className="text-[11px] font-bold uppercase tracking-[0.12em] text-[#FF5D0A]">
                    {t('playlists.pickerTitle')}
                  </p>
                  <p className="truncate text-[14px] font-bold text-[#111111]">{track.title}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={closePlaylistPicker}
                className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-[#F4F4F6] text-[#55555B] transition-colors hover:bg-[#EAEAEF] hover:text-[#111111]"
                aria-label={t('menu.close')}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Existing Playlists */}
            {playlists.length > 0 && (
              <div className="mobile-smooth-scroll mb-4 max-h-[240px] space-y-1.5 overflow-y-auto pr-0.5">
                {playlists.map((pl) => {
                  const isMember = pl.trackIds.includes(track.id);
                  return (
                    <button
                      key={pl.id}
                      type="button"
                      onClick={() => toggleTrackInPlaylist(pl.id, track.id)}
                      className={`flex min-h-[46px] w-full items-center justify-between gap-3 rounded-2xl px-3.5 py-2.5 text-left transition-colors ${
                        isMember
                          ? 'bg-[#FFF3EC] text-[#111111]'
                          : 'bg-[#F7F7F9] text-[#111111] hover:bg-[#EFEFF3]'
                      }`}
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <ListMusic
                          className={`h-4 w-4 shrink-0 ${
                            isMember ? 'text-[#FF5D0A]' : 'text-[#8A8A92]'
                          }`}
                        />
                        <div className="min-w-0">
                          <p className="truncate text-[13px] font-semibold">{pl.name}</p>
                          <p className="text-[11px] text-[#7A7A82]">
                            {pl.trackIds.length}{' '}
                            {pl.trackIds.length === 1 ? t('vault.track') : t('vault.tracks')}
                          </p>
                        </div>
                      </div>
                      <span
                        className={`flex h-6 w-6 shrink-0 items-center justify-center rounded-full border transition-colors ${
                          isMember
                            ? 'border-[#FF5D0A] bg-[#FF5D0A] text-white'
                            : 'border-black/15 bg-white text-transparent'
                        }`}
                      >
                        <Check className="h-3.5 w-3.5" />
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Quick Create & Add */}
            <form onSubmit={handleCreateAndAdd} className="space-y-2 border-t border-black/5 pt-3.5">
              <label className="block text-[11px] font-semibold text-[#7A7A82]">
                {t('playlists.pickerCreateNew')}
              </label>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  value={newPlaylistName}
                  onChange={(e) => setNewPlaylistName(e.target.value)}
                  placeholder={t('playlists.createPlaceholder')}
                  className="min-w-0 flex-1 rounded-2xl border border-black/10 bg-[#F7F7F9] px-3.5 py-2.5 text-[13px] font-medium text-[#111111] outline-none placeholder:text-[#8E8E96] focus:border-[#FF5D0A] focus:bg-white"
                />
                <button
                  type="submit"
                  disabled={!newPlaylistName.trim()}
                  className="liquid-glass-btn liquid-glass-accent inline-flex min-h-[42px] shrink-0 items-center gap-1 rounded-2xl bg-[#FF5D0A] px-4 text-[12px] font-semibold text-white transition-transform active:scale-[0.97] disabled:opacity-40"
                >
                  <Plus className="h-4 w-4" />
                  <span>{t('playlists.createAction')}</span>
                </button>
              </div>
            </form>
          </motion.div>
        </div>
      )}
    </AnimatePresence>
  );
};
