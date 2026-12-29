import React, { useEffect, useRef, useState } from 'react';
import { Maximize2, Minimize2, Pause, PictureInPicture2, Play } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';

interface VideoDeckViewportProps {
  /** Whether rendered in the fullscreen Cinema Stage modal */
  fullscreen?: boolean;
}

export const VideoDeckViewport: React.FC<VideoDeckViewportProps> = ({ fullscreen = false }) => {
  const { audioEngine, isPlaying, togglePlay, currentTrack, t } = useStudio();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const [fitMode, setFitMode] = useState<'contain' | 'cover'>('contain');
  const [showTapPulse, setShowTapPulse] = useState(false);

  const canPip =
    typeof document !== 'undefined' &&
    Boolean((document as Document & { pictureInPictureEnabled?: boolean }).pictureInPictureEnabled);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;
    audioEngine.attachVideoContainer(container, fitMode);
    return () => {
      audioEngine.detachVideoContainer(container);
    };
  }, [audioEngine, fitMode, currentTrack?.id]);

  const handleTogglePlay = () => {
    togglePlay();
    setShowTapPulse(true);
    window.setTimeout(() => setShowTapPulse(false), 450);
  };

  const handlePip = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const videoEl = audioEngine.getMediaElement();
    if (!videoEl) return;
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else if (typeof videoEl.requestPictureInPicture === 'function') {
        await videoEl.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP rejection if browser blocks it
    }
  };

  return (
    <div
      className={`group relative h-full w-full overflow-hidden bg-black ${
        fullscreen ? 'rounded-[24px] border border-white/10' : 'rounded-[22px]'
      }`}
    >
      {/* Live hardware-accelerated HTMLVideoElement host (routed through full Web Audio DSP rack!) */}
      <div
        ref={hostRef}
        onClick={handleTogglePlay}
        className="h-full w-full cursor-pointer select-none bg-black"
        role="button"
        tabIndex={0}
        aria-label={isPlaying ? t('menu.pause') : t('menu.play')}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            handleTogglePlay();
          }
        }}
      />

      {/* Subtle paused overlay so users immediately know they can tap video to spin */}
      {(!isPlaying || showTapPulse) && (
        <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-black/20 transition-opacity">
          <div className="flex h-14 w-14 items-center justify-center rounded-full border border-white/25 bg-black/55 text-white shadow-[0_8px_24px_rgba(0,0,0,0.45)] backdrop-blur-md">
            {isPlaying ? (
              <Pause className="h-6 w-6 fill-current" />
            ) : (
              <Play className="ml-0.5 h-6 w-6 fill-current" />
            )}
          </div>
        </div>
      )}

      {/* Top-right floating Fit/Fill & Picture-in-Picture controls */}
      <div className="absolute right-2.5 top-2.5 z-20 flex items-center gap-1.5 opacity-90 transition-opacity hover:opacity-100">
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            setFitMode((prev) => (prev === 'contain' ? 'cover' : 'contain'));
          }}
          className="liquid-glass-btn inline-flex h-8 items-center gap-1 rounded-full border border-white/15 bg-black/60 px-2.5 text-[10.5px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/80"
          title={fitMode === 'contain' ? t('deck.videoFill') : t('deck.videoFit')}
        >
          {fitMode === 'contain' ? (
            <>
              <Maximize2 className="h-3 w-3" />
              <span>{t('deck.videoFill')}</span>
            </>
          ) : (
            <>
              <Minimize2 className="h-3 w-3" />
              <span>{t('deck.videoFit')}</span>
            </>
          )}
        </button>

        {canPip && (
          <button
            type="button"
            onClick={(e) => void handlePip(e)}
            className="liquid-glass-btn inline-flex h-8 items-center gap-1 rounded-full border border-white/15 bg-black/60 px-2.5 text-[10.5px] font-semibold text-white backdrop-blur-md transition-colors hover:bg-black/80"
            title={t('deck.videoPip')}
            aria-label={t('deck.videoPip')}
          >
            <PictureInPicture2 className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">{t('deck.videoPip')}</span>
          </button>
        )}
      </div>

      {/* Subtle corner badge indicating live DSP video mode */}
      <div className="pointer-events-none absolute bottom-2.5 left-2.5 flex items-center gap-1.5 rounded-full bg-black/55 px-2.5 py-1 text-[10px] font-bold uppercase tracking-[0.12em] text-white/90 backdrop-blur-md">
        <span className="h-1.5 w-1.5 rounded-full bg-[#FF5D0A]" />
        <span>{t('deck.videoEditBadge')} · DSP</span>
      </div>
    </div>
  );
};
