import React, { useState } from 'react';
import {
  ChevronDown,
  ChevronUp,
  Clock3,
  Film,
  Flame,
  Heart,
  ListPlus,
  Pause,
  Play,
  RotateCcw,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { formatTotalDuration } from '../../utils/libraryEngine';
import type { SmartMixId } from '../../types/studio';

interface VaultSmartMixesPanelProps {
  compact?: boolean;
}

export const VaultSmartMixesPanel: React.FC<VaultSmartMixesPanelProps> = ({ compact = false }) => {
  const {
    getSmartMixTracks,
    listeningStats,
    playSmartMix,
    queueSmartMix,
    clearListeningHistory,
    currentTrackId,
    isPlaying,
    togglePlay,
    openTrackContextMenu,
    t,
  } = useStudio();

  const [expandedMix, setExpandedMix] = useState<SmartMixId | null>('recent');

  const mixes: {
    id: SmartMixId;
    title: string;
    desc: string;
    emptyText: string;
    icon: React.ReactNode;
    accentBg: string;
  }[] = [
    {
      id: 'recent',
      title: t('mixes.recentTitle'),
      desc: t('mixes.recentDesc'),
      emptyText: t('mixes.emptyRecent'),
      icon: <Clock3 className="h-4 w-4" />,
      accentBg: 'bg-[#FF5D0A]/12 text-[#FF5D0A]',
    },
    {
      id: 'most-played',
      title: t('mixes.mostPlayedTitle'),
      desc: t('mixes.mostPlayedDesc'),
      emptyText: t('mixes.emptyMostPlayed'),
      icon: <Flame className="h-4 w-4" />,
      accentBg: 'bg-amber-500/15 text-amber-600',
    },
    {
      id: 'favorites',
      title: t('mixes.favoritesTitle'),
      desc: t('mixes.favoritesDesc'),
      emptyText: t('mixes.emptyFavorites'),
      icon: <Heart className="h-4 w-4 fill-current" />,
      accentBg: 'bg-rose-500/12 text-rose-500',
    },
  ];

  const hasAnyHistory =
    listeningStats.recentHistory.length > 0 || Object.keys(listeningStats.playCounts).length > 0;

  return (
    <div
      className={`mobile-smooth-scroll flex-1 space-y-2.5 overflow-y-auto pr-0.5 ${
        compact ? 'max-h-[490px]' : ''
      }`}
    >
      {mixes.map((mix) => {
        const mixTracks = getSmartMixTracks(mix.id);
        const totalSec = mixTracks.reduce((acc, tr) => acc + (tr.duration || 0), 0);
        const isOpen = expandedMix === mix.id;

        return (
          <div
            key={mix.id}
            className="overflow-hidden rounded-[20px] bg-[#F8F8FA] transition-colors"
          >
            {/* Mix Card Header */}
            <div className="flex items-center gap-3 p-3">
              <div
                className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl ${mix.accentBg}`}
              >
                {mix.icon}
              </div>

              <button
                type="button"
                onClick={() => setExpandedMix(isOpen ? null : mix.id)}
                className="min-w-0 flex-1 text-left"
              >
                <div className="flex items-center gap-1.5">
                  <h4 className="truncate text-[13.5px] font-bold text-[#111111]">{mix.title}</h4>
                  {isOpen ? (
                    <ChevronUp className="h-3.5 w-3.5 shrink-0 text-[#8A8A92]" />
                  ) : (
                    <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[#8A8A92]" />
                  )}
                </div>
                <p className="mt-0.5 truncate text-[11px] font-medium text-[#7A7A82]">
                  {mixTracks.length > 0
                    ? `${mixTracks.length} ${mixTracks.length === 1 ? t('vault.track') : t('vault.tracks')} · ${formatTotalDuration(totalSec)}`
                    : mix.desc}
                </p>
              </button>

              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  disabled={mixTracks.length === 0}
                  onClick={() => queueSmartMix(mix.id)}
                  className="liquid-glass-btn inline-flex h-9 w-9 items-center justify-center rounded-full bg-white text-[#55555B] shadow-[0_1px_2px_rgba(0,0,0,0.06)] transition-colors hover:text-[#111111] disabled:opacity-35"
                  aria-label={`${t('mixes.queueMix')} ${mix.title}`}
                  title={t('mixes.queueMix')}
                >
                  <ListPlus className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  disabled={mixTracks.length === 0}
                  onClick={() => playSmartMix(mix.id)}
                  className="liquid-glass-btn liquid-glass-accent inline-flex h-9 w-9 items-center justify-center rounded-full bg-[#FF5D0A] text-white shadow-[0_4px_12px_rgba(255,93,10,0.28)] transition-transform hover:bg-[#EA5306] active:scale-[0.95] disabled:opacity-35"
                  aria-label={`${t('mixes.playMix')} ${mix.title}`}
                  title={t('mixes.playMix')}
                >
                  <Play className="ml-0.5 h-4 w-4 fill-current" />
                </button>
              </div>
            </div>

            {/* Expanded Track Preview */}
            {isOpen && (
              <div className="border-t border-black/5 px-2.5 pb-2.5 pt-2">
                {mixTracks.length === 0 ? (
                  <p className="px-2 py-3 text-center text-[11.5px] text-[#8A8A92]">
                    {mix.emptyText}
                  </p>
                ) : (
                  <div className="space-y-1">
                    {mixTracks.slice(0, compact ? 8 : 20).map((track, idx) => {
                      const isActive = track.id === currentTrackId;
                      const isTrackPlaying = isActive && isPlaying;
                      const count = listeningStats.playCounts[track.id] || 0;

                      return (
                        <div
                          key={`${mix.id}-${track.id}`}
                          onContextMenu={(e) => openTrackContextMenu(track.id, e)}
                          className={`group flex items-center gap-2.5 rounded-xl px-2 py-1.5 transition-colors ${
                            isActive ? 'bg-[#FFF3EC]' : 'hover:bg-black/[0.04]'
                          }`}
                        >
                          <span className="w-4 shrink-0 text-center text-[10.5px] font-bold tabular-nums text-[#9B9BA3]">
                            {idx + 1}
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              if (isActive) togglePlay();
                              else playSmartMix(mix.id, { startTrackId: track.id });
                            }}
                            className="relative h-9 w-9 shrink-0 overflow-hidden rounded-lg bg-[#18181B]"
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
                                <Pause className="h-3.5 w-3.5 fill-current" />
                              ) : (
                                <Play className="h-3.5 w-3.5 fill-current" />
                              )}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => {
                              if (isActive) togglePlay();
                              else playSmartMix(mix.id, { startTrackId: track.id });
                            }}
                            className="min-w-0 flex-1 text-left"
                          >
                            <div className="flex items-center gap-1">
                              <p
                                className={`truncate text-[12.5px] font-semibold ${
                                  isActive ? 'text-[#FF5D0A]' : 'text-[#111111]'
                                }`}
                              >
                                {track.title}
                              </p>
                              {track.mediaKind === 'video' && (
                                <Film className="h-3 w-3 shrink-0 text-[#FF5D0A]" />
                              )}
                            </div>
                            <p className="truncate text-[10.5px] text-[#7A7A82]">{track.artist}</p>
                          </button>

                          {mix.id === 'most-played' && count > 0 && (
                            <span className="shrink-0 text-[10.5px] font-bold tabular-nums text-[#FF5D0A]">
                              {count} {count === 1 ? t('mixes.play') : t('mixes.plays')}
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            )}
          </div>
        );
      })}

      {hasAnyHistory && (
        <div className="pt-1 text-center">
          <button
            type="button"
            onClick={clearListeningHistory}
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-semibold text-[#8A8A92] transition-colors hover:bg-black/5 hover:text-[#111111]"
          >
            <RotateCcw className="h-3 w-3" />
            <span>{t('mixes.clearHistory')}</span>
          </button>
        </div>
      )}
    </div>
  );
};
