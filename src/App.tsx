import React, { Suspense, useEffect, useRef, useState } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import {
  Download,
  Heart,
  ListEnd,
  ListPlus,
  ListStart,
  Pause,
  Play,
  Trash2,
  X,
} from 'lucide-react';
import { useStudio } from './context/StudioContext';
import { TopScheduleBar } from './components/shell/TopScheduleBar';
import { LeftNavRail } from './components/shell/LeftNavRail';
import { StudioHeader } from './components/shell/StudioHeader';
import { StudioPlayerDeck } from './components/player/StudioPlayerDeck';
import { ClipboardDownloaderCard } from './components/workspace/ClipboardDownloaderCard';
import { TrackVaultSection } from './components/workspace/TrackVaultSection';
import { OnlineMusicSearchPanel } from './components/workspace/OnlineMusicSearchPanel';
import { AddToPlaylistModal } from './components/workspace/AddToPlaylistModal';

const SecondaryViews = React.lazy(() =>
  import('./components/shell/SecondaryViews').then((m) => ({ default: m.SecondaryViews })),
);

const CinemaStageModal = React.lazy(() =>
  import('./components/player/CinemaStageModal').then((m) => ({ default: m.CinemaStageModal })),
);

export default function App() {
  const {
    activeTab,
    settings,
    tracks,
    currentTrack,
    isPlaying,
    stageModeOpen,
    selectTrack,
    togglePlay,
    toggleFavorite,
    deleteTrack,
    playTrackNext,
    addTrackToQueue,
    openPlaylistPicker,
    trackContextMenu,
    closeTrackContextMenu,
    t,
    toasts,
    dismissToast,
  } = useStudio();

  const isDeck = activeTab === 'deck';
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(() =>
    typeof window !== 'undefined' ? window.innerWidth < 640 : false,
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const mql = window.matchMedia('(max-width: 639px)');
    const sync = () => setIsMobileViewport(mql.matches);
    sync();
    mql.addEventListener('change', sync);
    return () => mql.removeEventListener('change', sync);
  }, []);

  const menuTrack = trackContextMenu
    ? (tracks.find((t) => t.id === trackContextMenu.trackId) ?? null)
    : null;

  // Close floating desktop/tablet context menu when clicking outside
  useEffect(() => {
    if (!trackContextMenu || isMobileViewport) return;
    const handlePointerDown = (e: MouseEvent) => {
      if (menuRef.current && menuRef.current.contains(e.target as Node)) return;
      closeTrackContextMenu();
    };
    window.addEventListener('mousedown', handlePointerDown);
    return () => window.removeEventListener('mousedown', handlePointerDown);
  }, [trackContextMenu, isMobileViewport, closeTrackContextMenu]);

  // Clamp desktop/tablet floating context menu coordinates cleanly inside viewport
  const menuPos = (() => {
    if (!trackContextMenu || !menuTrack) return null;
    const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
    const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
    const estWidth = 236;
    const estHeight = menuTrack.downloadUrl ? 348 : 312;
    return {
      left: Math.max(12, Math.min(trackContextMenu.x, vw - estWidth - 12)),
      top: Math.max(12, Math.min(trackContextMenu.y, vh - estHeight - 12)),
    };
  })();

  const isMenuTrackPlaying = Boolean(
    menuTrack && currentTrack?.id === menuTrack.id && isPlaying,
  );

  const isBlackTheme = settings.theme === 'black';
  const isLiquidGlass = settings.liquidGlass;

  return (
    <div
      className={`min-h-[100dvh] w-full transition-colors duration-300 ${
        isBlackTheme ? 'theme-black text-[#F4F4F6]' : 'text-[#111112]'
      } ${isLiquidGlass ? 'theme-liquid-glass' : ''} ${
        isDeck ? 'lg:h-screen lg:overflow-hidden' : ''
      } ${settings.ambientGlow ? 'studio-canvas' : 'studio-canvas-muted'}`}
    >
      {/* Responsive Studio Frame: safe top inset below iOS Dynamic Island & Android status bar, generous bottom clearance for mobile Bottom Nav, exact 1440×900 & 1920×1080 desktop fit */}
      <div
        className={`pt-safe-top mx-auto flex min-h-[100dvh] max-w-[1520px] flex-col px-3 pb-[calc(7rem+env(safe-area-inset-bottom,0px))] sm:px-5 lg:px-7 lg:pt-2.5 lg:pb-4 ${
          isDeck ? 'lg:h-full' : ''
        }`}
      >
        {/* Top Row: Unified Desktop Header (lg+) / Mobile Dynamic Island (<lg) */}
        <TopScheduleBar />

        {/* Main Workspace Body: Left Circular Nav Rail (lg+) / Bottom Dock (<lg) + Studio Content */}
        <div className="mt-3 flex min-h-0 flex-1 gap-4 lg:mt-3 lg:gap-5">
          <LeftNavRail />

          <main className="flex min-h-0 min-w-0 flex-1 flex-col">
            {/* Mobile/Tablet Header (hidden on lg+ where TopScheduleBar is the unified header) */}
            <StudioHeader />

            {/* Lower Content Area: Dedicated 5-Tab Mobile Views (<lg) | Asymmetric Bento Desktop Studio (lg+) */}
            <div className="mt-2.5 flex min-h-0 flex-1 flex-col lg:mt-0">
              {isDeck ? (
                <section
                  aria-label="YOUR MUSIC Personal Deck"
                  className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.58fr)_minmax(360px,1fr)]"
                >
                  {/* Left Hero (100% on <lg Deck tab, ~61.5% on lg+): Hardware Turntable & Spatial Sound Console */}
                  <div className="flex min-h-0 min-w-0 flex-col">
                    <StudioPlayerDeck />
                  </div>

                  {/* Right Column (Desktop lg+ ONLY — Vault & Downloader have dedicated mobile tabs on <lg) */}
                  <div className="hidden min-h-0 min-w-0 gap-3.5 lg:flex lg:flex-col">
                    <ClipboardDownloaderCard />
                    <TrackVaultSection />
                  </div>
                </section>
              ) : activeTab === 'vault' ? (
                <section
                  aria-label="vault studio view"
                  className="flex min-h-0 min-w-0 flex-1 flex-col"
                >
                  <div className="flex min-h-0 flex-1 flex-col lg:hidden">
                    <TrackVaultSection />
                  </div>
                  <div className="hidden min-h-0 flex-1 flex-col lg:flex">
                    <Suspense
                      fallback={
                        <div className="flex flex-1 items-center justify-center rounded-[26px] border border-black/5 bg-white/60 p-8 text-xs font-medium text-neutral-500 backdrop-blur-sm">
                          Loading view...
                        </div>
                      }
                    >
                      <SecondaryViews />
                    </Suspense>
                  </div>
                </section>
              ) : activeTab === 'downloader' ? (
                <section
                  aria-label="downloader studio view"
                  className="flex min-h-0 min-w-0 flex-1 flex-col"
                >
                  <div className="flex min-h-0 flex-1 flex-col gap-3.5 lg:hidden">
                    <OnlineMusicSearchPanel />
                    <ClipboardDownloaderCard />
                  </div>
                  <div className="hidden min-h-0 flex-1 flex-col lg:flex">
                    <Suspense
                      fallback={
                        <div className="flex flex-1 items-center justify-center rounded-[26px] border border-black/5 bg-white/60 p-8 text-xs font-medium text-neutral-500 backdrop-blur-sm">
                          Loading view...
                        </div>
                      }
                    >
                      <SecondaryViews />
                    </Suspense>
                  </div>
                </section>
              ) : (
                <section
                  aria-label={`${activeTab} studio view`}
                  className="flex min-h-0 min-w-0 flex-1 flex-col"
                >
                  <Suspense
                    fallback={
                      <div className="flex flex-1 items-center justify-center rounded-[26px] border border-black/5 bg-white/60 p-8 text-xs font-medium text-neutral-500 backdrop-blur-sm">
                        Loading view...
                      </div>
                    }
                  >
                    <SecondaryViews />
                  </Suspense>
                </section>
              )}
            </div>
          </main>
        </div>
      </div>

      {/* Fullscreen Audio-Reactive Cinema Stage Modal (lazy-loaded only when opened) */}
      {stageModeOpen && (
        <Suspense fallback={null}>
          <CinemaStageModal />
        </Suspense>
      )}

      {/* Global Add to Playlist Modal */}
      <AddToPlaylistModal />

      {/* Global STUDIO Track Action Menu: Bottom Action Sheet (< sm) | Cursor-Anchored Context Menu (sm+) */}
      <AnimatePresence>
        {menuTrack && isMobileViewport && (
          <>
            <motion.div
              key="mobile-sheet-backdrop"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}
              onClick={closeTrackContextMenu}
              className="fixed inset-0 z-[79] bg-black/55 backdrop-blur-[2px]"
            />
            <motion.div
              key="mobile-sheet-panel"
              ref={menuRef}
              role="menu"
              aria-label={`Actions for ${menuTrack.title}`}
              initial={{ y: '100%' }}
              animate={{ y: 0 }}
              exit={{ y: '100%' }}
              transition={{ type: 'spring', damping: 30, stiffness: 360 }}
              onContextMenu={(e) => e.preventDefault()}
              className="pb-safe fixed inset-x-0 bottom-0 z-[80] rounded-t-[28px] border-t border-white/15 bg-[#111113]/96 px-4 pt-3 text-white shadow-2xl backdrop-blur-xl"
            >
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-white/20" />

              {/* Track Header */}
              <div className="mb-3 flex items-center gap-3 border-b border-white/10 pb-3">
                <img
                  src={menuTrack.coverUrl}
                  alt={menuTrack.title}
                  loading="lazy"
                  decoding="async"
                  className="h-11 w-11 shrink-0 rounded-xl object-cover ring-1 ring-white/15"
                />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-[14px] font-semibold leading-tight text-white">
                    {menuTrack.title}
                  </div>
                  <div className="mt-0.5 truncate text-[12px] text-white/55">
                    {menuTrack.artist}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={closeTrackContextMenu}
                  aria-label={t('menu.close')}
                  className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-white/10 text-white/75 transition active:scale-95 touch-manipulation"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <div className="flex flex-col gap-1">
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    if (currentTrack?.id === menuTrack.id) {
                      togglePlay();
                    } else {
                      selectTrack(menuTrack.id, true);
                    }
                    closeTrackContextMenu();
                  }}
                  className="flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-[14px] font-medium text-white/95 transition hover:bg-white/10 active:bg-white/15 touch-manipulation"
                >
                  {isMenuTrackPlaying ? (
                    <>
                      <Pause className="h-4 w-4 text-[#FF5D0A]" />
                      <span>{t('menu.pause')}</span>
                    </>
                  ) : (
                    <>
                      <Play className="h-4 w-4 text-[#FF5D0A]" />
                      <span>{t('menu.play')}</span>
                    </>
                  )}
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    playTrackNext(menuTrack.id);
                    closeTrackContextMenu();
                  }}
                  className="flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-[14px] font-medium text-white/95 transition hover:bg-white/10 active:bg-white/15 touch-manipulation"
                >
                  <ListStart className="h-4 w-4 text-[#FF8547]" />
                  <span>{t('menu.playNext')}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    addTrackToQueue(menuTrack.id);
                    closeTrackContextMenu();
                  }}
                  className="flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-[14px] font-medium text-white/95 transition hover:bg-white/10 active:bg-white/15 touch-manipulation"
                >
                  <ListEnd className="h-4 w-4 text-white/70" />
                  <span>{t('menu.addToQueue')}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    closeTrackContextMenu();
                    openPlaylistPicker(menuTrack.id);
                  }}
                  className="flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-[14px] font-medium text-white/95 transition hover:bg-white/10 active:bg-white/15 touch-manipulation"
                >
                  <ListPlus className="h-4 w-4 text-white/70" />
                  <span>{t('menu.addToPlaylist')}</span>
                </button>

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    void toggleFavorite(menuTrack.id);
                    closeTrackContextMenu();
                  }}
                  className="flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-[14px] font-medium text-white/95 transition hover:bg-white/10 active:bg-white/15 touch-manipulation"
                >
                  <Heart
                    className={`h-4 w-4 ${
                      menuTrack.favorite ? 'fill-[#FF5D0A] text-[#FF5D0A]' : 'text-white/70'
                    }`}
                  />
                  <span>{menuTrack.favorite ? t('menu.removeFavorite') : t('menu.favorite')}</span>
                </button>

                {menuTrack.downloadUrl && (
                  <a
                    role="menuitem"
                    href={menuTrack.downloadUrl}
                    download={`${menuTrack.title.replace(/[^\w\s-]/g, '').trim() || 'track'}.${
                      menuTrack.mediaKind === 'video' ? 'mp4' : 'mp3'
                    }`}
                    onClick={() => closeTrackContextMenu()}
                    className="flex min-h-[46px] w-full items-center gap-3 rounded-2xl px-3.5 text-left text-[14px] font-medium text-white/95 transition hover:bg-white/10 active:bg-white/15 touch-manipulation"
                  >
                    <Download className="h-4 w-4 text-white/70" />
                    <span>
                      {menuTrack.mediaKind === 'video' ? t('menu.saveVideo') : t('menu.saveMp3')}
                    </span>
                  </a>
                )}

                <div className="my-1 border-t border-white/10" />

                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    void deleteTrack(menuTrack.id);
                    closeTrackContextMenu();
                  }}
                  className="flex min-h-[48px] w-full items-center gap-3 rounded-2xl bg-[#FF453A]/10 px-3.5 text-left text-[14px] font-semibold text-[#FF5A4E] transition hover:bg-[#FF453A]/20 active:bg-[#FF453A]/25 touch-manipulation"
                >
                  <Trash2 className="h-4 w-4 shrink-0" />
                  <span>{t('menu.removeTrack')}</span>
                </button>
              </div>
            </motion.div>
          </>
        )}

        {menuTrack && !isMobileViewport && menuPos && (
          <motion.div
            key="desktop-context-menu"
            ref={menuRef}
            role="menu"
            aria-label={`Actions for ${menuTrack.title}`}
            initial={{ opacity: 0, scale: 0.95, y: -4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.96, y: -2 }}
            transition={{ duration: 0.12, ease: 'easeOut' }}
            style={{ left: menuPos.left, top: menuPos.top }}
            onContextMenu={(e) => e.preventDefault()}
            className="fixed z-[80] min-w-[224px] max-w-[252px] rounded-2xl border border-white/10 bg-[#111113]/95 p-1.5 text-white shadow-2xl backdrop-blur-xl"
          >
            {/* Compact Track Header */}
            <div className="mb-1 flex items-center gap-2.5 border-b border-white/10 px-2 py-1.5">
              <img
                src={menuTrack.coverUrl}
                alt={menuTrack.title}
                loading="lazy"
                decoding="async"
                className="h-8 w-8 shrink-0 rounded-lg object-cover ring-1 ring-white/10"
              />
              <div className="min-w-0 flex-1">
                <div className="truncate text-[12.5px] font-semibold leading-tight text-white">
                  {menuTrack.title}
                </div>
                <div className="mt-0.5 truncate text-[11px] text-white/55">
                  {menuTrack.artist}
                </div>
              </div>
            </div>

            {/* Play / Pause */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                if (currentTrack?.id === menuTrack.id) {
                  togglePlay();
                } else {
                  selectTrack(menuTrack.id, true);
                }
                closeTrackContextMenu();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition hover:bg-white/10 hover:text-white"
            >
              {isMenuTrackPlaying ? (
                <>
                  <Pause className="h-3.5 w-3.5 text-[#FF5D0A]" />
                  <span>{t('menu.pause')}</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5 text-[#FF5D0A]" />
                  <span>{t('menu.play')}</span>
                </>
              )}
            </button>

            {/* Play Next */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                playTrackNext(menuTrack.id);
                closeTrackContextMenu();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition hover:bg-white/10 hover:text-white"
            >
              <ListStart className="h-3.5 w-3.5 text-[#FF8547]" />
              <span>{t('menu.playNext')}</span>
            </button>

            {/* Add to Queue */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                addTrackToQueue(menuTrack.id);
                closeTrackContextMenu();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition hover:bg-white/10 hover:text-white"
            >
              <ListEnd className="h-3.5 w-3.5 text-white/65" />
              <span>{t('menu.addToQueue')}</span>
            </button>

            {/* Add to Playlist */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                closeTrackContextMenu();
                openPlaylistPicker(menuTrack.id);
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition hover:bg-white/10 hover:text-white"
            >
              <ListPlus className="h-3.5 w-3.5 text-white/65" />
              <span>{t('menu.addToPlaylist')}</span>
            </button>

            {/* Favorite / Remove Favorite */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void toggleFavorite(menuTrack.id);
                closeTrackContextMenu();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition hover:bg-white/10 hover:text-white"
            >
              <Heart
                className={`h-3.5 w-3.5 ${
                  menuTrack.favorite ? 'fill-[#FF5D0A] text-[#FF5D0A]' : 'text-white/65'
                }`}
              />
              <span>{menuTrack.favorite ? t('menu.removeFavorite') : t('menu.favorite')}</span>
            </button>

            {/* Save .MP3 / .MP4 (when track has a downloadable URL) */}
            {menuTrack.downloadUrl && (
              <a
                role="menuitem"
                href={menuTrack.downloadUrl}
                download={`${menuTrack.title.replace(/[^\w\s-]/g, '').trim() || 'track'}.${
                  menuTrack.mediaKind === 'video' ? 'mp4' : 'mp3'
                }`}
                onClick={() => closeTrackContextMenu()}
                className="flex w-full items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-medium text-white/90 transition hover:bg-white/10 hover:text-white"
              >
                <Download className="h-3.5 w-3.5 text-white/65" />
                <span>
                  {menuTrack.mediaKind === 'video' ? t('menu.saveVideo') : t('menu.saveMp3')}
                </span>
              </a>
            )}

            <div className="my-1 border-t border-white/10" />

            {/* Prominent Red Remove Track */}
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                void deleteTrack(menuTrack.id);
                closeTrackContextMenu();
              }}
              className="flex w-full cursor-pointer items-center gap-2.5 rounded-xl px-2.5 py-2 text-left text-[12.5px] font-semibold text-[#FF5A4E] transition hover:bg-[#FF453A]/15"
            >
              <Trash2 className="h-3.5 w-3.5 shrink-0" />
              <span>{t('menu.removeTrack')}</span>
            </button>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Crisp Floating Toast Notifications (clears mobile bottom dock on < lg, never blows up into a giant oval) */}
      <div
        aria-live="polite"
        className="pointer-events-none fixed right-3 bottom-24 z-[60] flex max-w-[min(420px,calc(100vw-24px))] flex-col items-end gap-2 lg:right-6 lg:bottom-5"
      >
        <AnimatePresence>
          {toasts.map((toast) => (
            <motion.div
              key={toast.id}
              initial={{ opacity: 0, y: 14, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              transition={{ duration: 0.18 }}
              className="pointer-events-auto flex w-fit max-w-[min(420px,calc(100vw-24px))] items-start gap-2.5 rounded-2xl border border-white/10 bg-[#0E0E0F]/95 px-3.5 py-2.5 text-xs font-medium text-white shadow-xl backdrop-blur-md"
            >
              <span
                className={`mt-1 h-2 w-2 shrink-0 rounded-full ${
                  toast.type === 'success'
                    ? 'bg-[#8CE058]'
                    : toast.type === 'warning'
                      ? 'bg-[#FF5D0A]'
                      : 'bg-white/70'
                }`}
              />
              <span className="min-w-0 flex-1 break-words leading-snug line-clamp-3">
                {toast.text}
              </span>
              <button
                type="button"
                onClick={() => dismissToast(toast.id)}
                className="ml-1 mt-0.5 shrink-0 text-white/45 transition hover:text-white"
                aria-label="Dismiss notification"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </div>
  );
}
