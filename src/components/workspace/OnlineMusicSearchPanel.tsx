import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownToLine,
  Check,
  Globe,
  Loader2,
  Pause,
  Play,
  RefreshCw,
  Search,
  X,
} from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import type { OnlineSearchFilter, OnlineTrackResult } from '../../types/studio';
import { ONLINE_GENRE_CHIPS, searchOnlineMusic } from '../../utils/onlineMusicSearch';

function formatDuration(seconds: number): string {
  const safe = Math.max(0, Math.floor(seconds || 0));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${mins}:${String(secs).padStart(2, '0')}`;
}

interface OnlineMusicSearchPanelProps {
  /** Compact embedded mode inside the Desktop Deck right column / Vault tab */
  compact?: boolean;
}

export const OnlineMusicSearchPanel: React.FC<OnlineMusicSearchPanelProps> = ({
  compact = false,
}) => {
  const {
    settings,
    currentTrack,
    isPlaying,
    onlineSearchQuery,
    setOnlineSearchQuery,
    downloadingOnlineIds,
    playOnlineTrack,
    downloadOnlineTrack,
    isOnlineTrackSaved,
    t,
  } = useStudio();

  const isBlack = settings.theme === 'black';

  const [inputValue, setInputValue] = useState(onlineSearchQuery);
  const [filter, setFilter] = useState<OnlineSearchFilter>('all');
  const [results, setResults] = useState<OnlineTrackResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [activeGenreId, setActiveGenreId] = useState<string>('trending');

  const abortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  // Keep local input synced if external trigger (e.g. Deck CTA or Downloader bar) sets onlineSearchQuery
  useEffect(() => {
    setInputValue(onlineSearchQuery);
    if (onlineSearchQuery.trim()) {
      const matchedChip = ONLINE_GENRE_CHIPS.find(
        (c) => c.query.toLowerCase() === onlineSearchQuery.trim().toLowerCase(),
      );
      setActiveGenreId(matchedChip ? matchedChip.id : '');
    } else {
      setActiveGenreId('trending');
    }
  }, [onlineSearchQuery]);

  const executeSearch = useCallback(async (query: string, nextFilter: OnlineSearchFilter) => {
    if (abortRef.current) {
      abortRef.current.abort();
    }
    const controller = new AbortController();
    abortRef.current = controller;

    setLoading(true);
    setError(null);
    try {
      const { results: found } = await searchOnlineMusic(query, {
        filter: nextFilter,
        limit: compact ? 18 : 24,
        signal: controller.signal,
      });
      if (controller.signal.aborted) return;
      setResults(found);
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setError(err instanceof Error ? err.message : 'Unable to reach online music catalogs');
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, [compact]);

  useEffect(() => {
    const delay = onlineSearchQuery.trim() ? 220 : 0;
    const timer = window.setTimeout(() => {
      void executeSearch(onlineSearchQuery, filter);
    }, delay);
    return () => {
      window.clearTimeout(timer);
      if (abortRef.current) {
        abortRef.current.abort();
      }
    };
  }, [onlineSearchQuery, filter, executeSearch]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = inputValue.trim();
    setOnlineSearchQuery(cleaned);
    if (cleaned === onlineSearchQuery) {
      void executeSearch(cleaned, filter);
    }
  };

  const handleSelectGenre = (chipId: string, query: string) => {
    setActiveGenreId(chipId);
    setInputValue(query);
    setOnlineSearchQuery(query);
  };

  const filterTabs: { id: OnlineSearchFilter; label: string }[] = [
    { id: 'all', label: t('online.filterAll') },
    { id: 'full', label: t('online.filterFull') },
    { id: 'catalog', label: t('online.filterCatalog') },
  ];

  const isTrendingView = !onlineSearchQuery.trim();

  return (
    <div
      className={
        compact
          ? 'flex min-h-0 flex-1 flex-col gap-2.5'
          : `flex flex-col gap-3.5 rounded-[24px] border p-4 transition-colors sm:p-5 ${
              isBlack
                ? 'border-white/[0.08] bg-[#111114] shadow-[0_8px_28px_rgba(0,0,0,0.45)]'
                : 'border-black/[0.05] bg-white shadow-[0_2px_14px_rgba(17,17,18,0.035)]'
            }`
      }
    >
      {/* Full-mode Header */}
      {!compact && (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="min-w-0">
            <h3 className="font-display text-[17px] font-bold tracking-[-0.02em] text-[#111112]">
              {t('online.title')}
            </h3>
            <p className="mt-0.5 text-xs text-[#76767E]">{t('online.subtitle')}</p>
          </div>
          <div
            role="tablist"
            aria-label="Online catalog filter"
            className={`inline-flex shrink-0 items-center rounded-full border p-0.5 ${
              isBlack
                ? 'border-white/[0.09] bg-[#18181F]'
                : 'border-black/[0.06] bg-[#F4F4F6]'
            }`}
          >
            {filterTabs.map((tab) => {
              const active = filter === tab.id;
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setFilter(tab.id)}
                  className={`h-8 cursor-pointer whitespace-nowrap rounded-full px-3 text-[11.5px] font-semibold transition touch-manipulation ${
                    active
                      ? isBlack
                        ? 'liquid-glass-accent bg-[#FF5D0A] text-white'
                        : 'liquid-glass-accent bg-[#111112] text-white'
                      : isBlack
                        ? 'text-white/60 hover:text-white'
                        : 'text-[#52525B] hover:text-[#111112]'
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Search Form */}
      <form
        onSubmit={handleSubmit}
        className={`flex items-center gap-1.5 rounded-[16px] p-1 pl-3 ring-1 transition focus-within:ring-2 focus-within:ring-[#FF5D0A]/80 ${
          isBlack
            ? 'bg-[#08080A] ring-white/[0.1]'
            : 'bg-[#111113] ring-black/15 shadow-[0_6px_16px_rgba(17,17,18,0.1)]'
        }`}
      >
        <Search className="h-4 w-4 shrink-0 text-white/45" strokeWidth={2} />
        <input
          ref={searchInputRef}
          type="text"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            if (!e.target.value.trim()) {
              setOnlineSearchQuery('');
            }
          }}
          placeholder={t('online.placeholder')}
          aria-label={t('online.placeholder')}
          className="min-h-[38px] w-full min-w-0 bg-transparent text-[16px] text-white placeholder-white/40 outline-none sm:min-h-[34px] sm:text-[12.5px]"
        />
        {inputValue.length > 0 && (
          <button
            type="button"
            onClick={() => {
              setInputValue('');
              setOnlineSearchQuery('');
              setActiveGenreId('trending');
              searchInputRef.current?.focus();
            }}
            aria-label="Clear search"
            className="flex h-8 w-8 shrink-0 cursor-pointer items-center justify-center rounded-full text-white/45 transition hover:bg-white/10 hover:text-white"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        )}
        <button
          type="submit"
          className="liquid-glass-accent inline-flex h-[36px] shrink-0 cursor-pointer items-center justify-center gap-1.5 whitespace-nowrap rounded-xl bg-[#FF5D0A] px-3.5 text-[12px] font-semibold text-white shadow-[0_4px_12px_rgba(255,93,10,0.38)] transition hover:bg-[#FF6C1F] active:scale-[0.98] touch-manipulation sm:h-[32px] sm:px-3"
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Search className="h-3.5 w-3.5" />}
          <span>{t('online.searchBtn')}</span>
        </button>
      </form>

      {/* Compact Filter Tabs + Scrollable Genre Discovery Strip */}
      <div className="flex flex-col gap-2">
        {compact && (
          <div className="flex items-center justify-between gap-2">
            <div
              role="tablist"
              aria-label="Online catalog filter"
              className={`inline-flex items-center rounded-full border p-0.5 ${
                isBlack
                  ? 'border-white/[0.08] bg-[#16161C]'
                  : 'border-black/[0.06] bg-[#F4F4F6]'
              }`}
            >
              {filterTabs.map((tab) => {
                const active = filter === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={active}
                    onClick={() => setFilter(tab.id)}
                    className={`h-7 cursor-pointer whitespace-nowrap rounded-full px-2.5 text-[11px] font-semibold transition touch-manipulation ${
                      active
                        ? isBlack
                          ? 'liquid-glass-accent bg-[#FF5D0A] text-white'
                          : 'liquid-glass-accent bg-[#111112] text-white'
                        : isBlack
                          ? 'text-white/60 hover:text-white'
                          : 'text-[#52525B] hover:text-[#111112]'
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}
            </div>

            {!loading && !error && (
              <span
                className={`text-[11px] font-medium tabular-nums ${
                  isBlack ? 'text-white/45' : 'text-[#86868F]'
                }`}
              >
                {isTrendingView
                  ? t('online.trendingTitle')
                  : `${results.length} ${t('online.resultsCount')}`}
              </span>
            )}
          </div>
        )}

        {/* Quick Genre Chips */}
        <div className="studio-scroll-x flex items-center gap-1.5 pb-0.5">
          {ONLINE_GENRE_CHIPS.map((chip) => {
            const active = activeGenreId === chip.id;
            return (
              <button
                key={chip.id}
                type="button"
                onClick={() => handleSelectGenre(chip.id, chip.query)}
                className={`h-[30px] shrink-0 cursor-pointer whitespace-nowrap rounded-full border px-3 text-[11.5px] font-semibold transition active:scale-[0.97] touch-manipulation ${
                  active
                    ? 'liquid-glass-accent border-[#FF5D0A] bg-[#FF5D0A] text-white'
                    : isBlack
                      ? 'border-white/[0.08] bg-[#18181F] text-white/70 hover:border-white/20 hover:text-white'
                      : 'border-black/[0.06] bg-[#F5F5F7] text-[#3F3F46] hover:border-black/15 hover:text-[#111112]'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>
      </div>

      {/* Results List */}
      <div
        className={`studio-scroll-light flex flex-col divide-y overflow-y-auto pr-0.5 ${
          isBlack ? 'divide-white/[0.06]' : 'divide-black/[0.05]'
        } ${compact ? 'min-h-0 flex-1' : 'max-h-[360px] lg:max-h-[390px]'}`}
      >
        {loading && results.length === 0 ? (
          <div className="space-y-2.5 py-2">
            {Array.from({ length: 5 }, (_, i) => (
              <div
                key={i}
                className="flex animate-pulse items-center gap-3 py-1.5"
              >
                <div
                  className={`h-11 w-11 shrink-0 rounded-xl ${
                    isBlack ? 'bg-white/[0.08]' : 'bg-black/[0.06]'
                  }`}
                />
                <div className="min-w-0 flex-1 space-y-2">
                  <div
                    className={`h-3.5 w-3/5 rounded ${
                      isBlack ? 'bg-white/[0.08]' : 'bg-black/[0.07]'
                    }`}
                  />
                  <div
                    className={`h-2.5 w-2/5 rounded ${
                      isBlack ? 'bg-white/[0.05]' : 'bg-black/[0.04]'
                    }`}
                  />
                </div>
                <div
                  className={`h-9 w-20 shrink-0 rounded-full ${
                    isBlack ? 'bg-white/[0.07]' : 'bg-black/[0.05]'
                  }`}
                />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="flex flex-col items-center justify-center gap-2.5 py-10 text-center">
            <AlertCircle className="h-6 w-6 text-[#FF5D0A]" />
            <div>
              <p className="font-display text-[13.5px] font-bold text-[#111112]">
                {t('online.errorTitle')}
              </p>
              <p className="mt-0.5 text-[11.5px] text-[#76767E]">{error}</p>
            </div>
            <button
              type="button"
              onClick={() => void executeSearch(onlineSearchQuery, filter)}
              className="liquid-glass-btn inline-flex min-h-[38px] cursor-pointer items-center gap-1.5 rounded-full border border-black/10 bg-[#111112] px-4 text-xs font-semibold text-white transition hover:bg-[#FF5D0A]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              <span>{t('online.retry')}</span>
            </button>
          </div>
        ) : results.length === 0 ? (
          <div className="flex flex-col items-center justify-center gap-2 py-10 text-center">
            <Globe className={`h-6 w-6 ${isBlack ? 'text-white/35' : 'text-[#A1A1AA]'}`} />
            <p className="font-display text-[13.5px] font-bold text-[#111112]">
              {t('online.emptyTitle')}
            </p>
            <p className="max-w-[260px] text-[11.5px] text-[#76767E]">{t('online.emptySub')}</p>
          </div>
        ) : (
          results.map((item) => {
            const savedTrack = isOnlineTrackSaved(item);
            const isCurrent =
              currentTrack?.id === `online-${item.id}` ||
              (savedTrack && currentTrack?.id === savedTrack.id);
            const isActivePlaying = Boolean(isCurrent && isPlaying);
            const dlProgress = downloadingOnlineIds[item.id];
            const isDownloading = typeof dlProgress === 'number';

            return (
              <div
                key={item.id}
                className={`group flex min-h-[60px] items-center gap-2.5 py-2 transition-colors ${
                  isCurrent
                    ? isBlack
                      ? 'bg-[#FF5D0A]/[0.09] px-2 -mx-2 rounded-xl'
                      : 'bg-[#FFF4EE] px-2 -mx-2 rounded-xl'
                    : ''
                }`}
              >
                {/* Cover Artwork with 1-tap Play/Pause Trigger */}
                <button
                  type="button"
                  onClick={() => playOnlineTrack(item)}
                  aria-label={`${isActivePlaying ? t('online.pauseOnline') : t('online.playOnline')} ${item.title}`}
                  className="relative h-11 w-11 shrink-0 cursor-pointer overflow-hidden rounded-xl bg-[#18181B] ring-1 ring-black/10 transition active:scale-95 touch-manipulation"
                >
                  <img
                    src={item.coverUrl}
                    alt={`${item.title} cover art`}
                    referrerPolicy="no-referrer"
                    loading="lazy"
                    decoding="async"
                    onError={(e) => {
                      if (!e.currentTarget.dataset.fallbackApplied) {
                        e.currentTarget.dataset.fallbackApplied = '1';
                        e.currentTarget.src = './assets/artwork-cover.webp';
                      }
                    }}
                    className="h-full w-full object-cover"
                  />
                  <span
                    className={`absolute inset-0 flex items-center justify-center transition ${
                      isCurrent
                        ? 'bg-black/45 opacity-100'
                        : 'bg-black/45 opacity-0 group-hover:opacity-100'
                    }`}
                  >
                    {isActivePlaying ? (
                      <Pause className="h-4 w-4 fill-current text-[#FF5D0A]" />
                    ) : (
                      <Play className="h-4 w-4 translate-x-[1px] fill-current text-white" />
                    )}
                  </span>
                </button>

                {/* Track Title & Clean Unboxed Typographic Metadata */}
                <button
                  type="button"
                  onClick={() => playOnlineTrack(item)}
                  className="min-w-0 flex-1 cursor-pointer text-left touch-manipulation"
                >
                  <p
                    className={`truncate font-display text-[13px] font-semibold leading-tight ${
                      isCurrent ? 'text-[#FF5D0A]' : isBlack ? 'text-white' : 'text-[#111112]'
                    }`}
                  >
                    {item.title}
                  </p>
                  <p
                    className={`mt-1 flex items-center gap-1.5 truncate text-[11px] leading-tight ${
                      isBlack ? 'text-white/55' : 'text-[#76767E]'
                    }`}
                  >
                    <span className="truncate font-medium">{item.artist}</span>
                    <span aria-hidden="true">·</span>
                    <span className="shrink-0 tabular-nums">{formatDuration(item.duration)}</span>
                    <span aria-hidden="true">·</span>
                    <span
                      className={`shrink-0 font-medium ${
                        item.isFullTrack
                          ? isBlack
                            ? 'text-emerald-300/90'
                            : 'text-[#2F6D15]'
                          : ''
                      }`}
                    >
                      {item.isFullTrack ? t('online.fullMp3') : t('online.previewTag')}
                    </span>
                  </p>
                </button>

                {/* Right Action Buttons: Play Online (sm+) + Download Straight to App */}
                <div className="flex shrink-0 items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => playOnlineTrack(item)}
                    aria-label={isActivePlaying ? t('online.pauseOnline') : t('online.playOnline')}
                    title={isActivePlaying ? t('online.pauseOnline') : t('online.playOnline')}
                    className={`liquid-glass-btn hidden h-9 w-9 cursor-pointer items-center justify-center rounded-full border transition active:scale-95 touch-manipulation sm:flex ${
                      isActivePlaying
                        ? 'border-[#FF5D0A] bg-[#FF5D0A] text-white shadow-[0_4px_12px_rgba(255,93,10,0.35)]'
                        : isBlack
                          ? 'border-white/10 bg-white/[0.06] text-white/80 hover:border-[#FF5D0A]/60 hover:text-white'
                          : 'border-black/[0.07] bg-[#F5F5F7] text-[#111112] hover:border-[#FF5D0A] hover:text-[#FF5D0A]'
                    }`}
                  >
                    {isActivePlaying ? (
                      <Pause className="h-3.5 w-3.5 fill-current" />
                    ) : (
                      <Play className="h-3.5 w-3.5 translate-x-[0.5px] fill-current" />
                    )}
                  </button>

                  <button
                    type="button"
                    disabled={isDownloading}
                    onClick={() => void downloadOnlineTrack(item)}
                    aria-label={
                      savedTrack
                        ? `${t('online.saved')} ${item.title}`
                        : `${t('online.downloadToApp')} ${item.title}`
                    }
                    title={
                      savedTrack
                        ? t('online.alreadySaved')
                        : `${t('online.downloadToApp')} (${item.title})`
                    }
                    className={`inline-flex h-9 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-[11px] font-semibold transition active:scale-95 disabled:cursor-wait touch-manipulation ${
                      savedTrack
                        ? isBlack
                          ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                          : 'border-[#357A19]/20 bg-[#E6F8D6] text-[#2F6D15]'
                        : isDownloading
                          ? 'border-[#FF5D0A]/40 bg-[#FF5D0A]/15 text-[#FF5D0A]'
                          : isBlack
                            ? 'liquid-glass-btn border-white/12 bg-white/[0.08] text-white hover:border-[#FF5D0A] hover:bg-[#FF5D0A]'
                            : 'liquid-glass-btn border-black/[0.08] bg-[#111112] text-white hover:bg-[#FF5D0A] hover:border-[#FF5D0A]'
                    }`}
                  >
                    {isDownloading ? (
                      <>
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        <span className="tabular-nums">{dlProgress}%</span>
                      </>
                    ) : savedTrack ? (
                      <>
                        <Check className="h-3.5 w-3.5" strokeWidth={2.4} />
                        <span>{t('online.saved')}</span>
                      </>
                    ) : (
                      <>
                        <ArrowDownToLine className="h-3.5 w-3.5" strokeWidth={2.1} />
                        <span>{t('online.downloadToApp')}</span>
                      </>
                    )}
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
