import React, { useRef, useState } from 'react';
import { Repeat, X } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { usePlaybackProgress } from '../../context/PlaybackProgressContext';

export interface WaveformScrubberProps {
  compact?: boolean;
}

function formatClock(sec: number): string {
  const safe = Math.max(0, Math.floor(sec));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export const WaveformScrubber: React.FC<WaveformScrubberProps> = ({ compact = false }) => {
  const {
    currentTrack,
    loopA,
    loopB,
    setLoopA,
    setLoopB,
    clearLoop,
    dsp,
    t,
  } = useStudio();
  const { currentTime, duration, seekTo, setIsSeeking } = usePlaybackProgress();

  const trackRef = useRef<HTMLDivElement | null>(null);
  const draggingRef = useRef(false);
  const [hoverFrac, setHoverFrac] = useState<number | null>(null);

  const hasTrack = currentTrack !== null;
  const safeDuration = hasTrack ? Math.max(1, duration || currentTrack.duration || 1) : 1;
  const progressFrac = hasTrack ? Math.min(1, Math.max(0, currentTime / safeDuration)) : 0;
  const peaks =
    currentTrack && currentTrack.peaks.length > 0 ? currentTrack.peaks : Array(72).fill(0.18);

  const loopAFrac =
    hasTrack && loopA !== null ? Math.min(1, Math.max(0, loopA / safeDuration)) : null;
  const loopBFrac =
    hasTrack && loopB !== null ? Math.min(1, Math.max(0, loopB / safeDuration)) : null;
  const hasLoopSpan = loopAFrac !== null && loopBFrac !== null && loopBFrac > loopAFrac;
  const hasAnyLoop = hasTrack && (loopA !== null || loopB !== null);

  const effectiveBpm =
    currentTrack && currentTrack.bpm && currentTrack.bpm > 0
      ? Math.round(currentTrack.bpm * dsp.speed)
      : null;

  const fracFromClientX = (clientX: number): number => {
    const el = trackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    return Math.min(1, Math.max(0, (clientX - rect.left) / Math.max(rect.width, 1)));
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasTrack) return;
    draggingRef.current = true;
    setIsSeeking(true);
    e.currentTarget.setPointerCapture(e.pointerId);
    const frac = fracFromClientX(e.clientX);
    setHoverFrac(frac);
    seekTo(frac * safeDuration);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!hasTrack) return;
    const frac = fracFromClientX(e.clientX);
    setHoverFrac(frac);
    if (draggingRef.current) {
      seekTo(frac * safeDuration);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    setIsSeeking(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if released
    }
  };

  return (
    <div
      className={`studio-hardware-well rounded-[18px] ${
        compact ? 'px-3.5 py-2' : 'px-3.5 py-2.5'
      }`}
    >
      {/* Top OLED Telemetry + A–B Loop Slicer Controls */}
      <div className="mb-1.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="tabular-nums text-[12px] font-semibold tracking-tight text-white">
            {hasTrack ? formatClock(currentTime) : '--:--'}
          </span>
          <span className="tabular-nums text-[11px] text-white/40">
            / {hasTrack ? formatClock(safeDuration) : '--:--'}
          </span>
          {hasTrack && hoverFrac !== null && (
            <span className="hidden rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-medium tabular-nums text-[#FF8C42] sm:inline-block">
              → {formatClock(hoverFrac * safeDuration)}
            </span>
          )}
        </div>

        {/* Clickable A / B Loop Pins + Clear */}
        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={!hasTrack}
            onClick={() => setLoopA(currentTime)}
            title={t('deck.setLoopA')}
            aria-label={t('deck.setLoopA')}
            className={`inline-flex h-[26px] min-w-[28px] cursor-pointer items-center justify-center gap-1 rounded-md border px-2 text-[10px] font-bold tracking-wider transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:h-[22px] ${
              hasTrack && loopA !== null
                ? 'border-[#FF5D0A]/70 bg-[#FF5D0A]/22 text-[#FF8A42]'
                : 'border-white/10 bg-white/[0.04] text-white/65 hover:border-white/25 hover:text-white'
            }`}
          >
            <span>A</span>
            {hasTrack && loopA !== null && (
              <span className="font-mono font-normal tabular-nums text-white/80">
                {formatClock(loopA)}
              </span>
            )}
          </button>

          <button
            type="button"
            disabled={!hasTrack}
            onClick={() => setLoopB(currentTime)}
            title={t('deck.setLoopB')}
            aria-label={t('deck.setLoopB')}
            className={`inline-flex h-[26px] min-w-[28px] cursor-pointer items-center justify-center gap-1 rounded-md border px-2 text-[10px] font-bold tracking-wider transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-40 sm:h-[22px] ${
              hasTrack && loopB !== null
                ? 'border-[#FF5D0A]/70 bg-[#FF5D0A]/22 text-[#FF8A42]'
                : 'border-white/10 bg-white/[0.04] text-white/65 hover:border-white/25 hover:text-white'
            }`}
          >
            <span>B</span>
            {hasTrack && loopB !== null && (
              <span className="font-mono font-normal tabular-nums text-white/80">
                {formatClock(loopB)}
              </span>
            )}
          </button>

          {hasAnyLoop && (
            <button
              type="button"
              onClick={clearLoop}
              title={t('deck.clearLoop')}
              aria-label={t('deck.clearLoop')}
              className="inline-flex h-[26px] cursor-pointer items-center gap-1 rounded-md border border-white/12 bg-white/[0.06] px-1.5 text-[10px] font-medium text-white/75 transition hover:bg-white/15 hover:text-white sm:h-[22px]"
            >
              <Repeat className="h-2.5 w-2.5 text-[#FF5D0A]" />
              <X className="h-2.5 w-2.5" />
            </button>
          )}

          {!compact && (
            <span className="ml-1 hidden rounded-md border border-white/[0.07] bg-white/[0.03] px-2 py-0.5 text-[10px] font-medium tabular-nums text-white/55 md:inline-flex">
              {hasTrack
                ? effectiveBpm !== null
                  ? `${effectiveBpm} BPM${Math.abs(dsp.speed - 1) > 0.01 ? ` · ${dsp.speed.toFixed(2)}×` : ''}`
                  : `-- BPM${Math.abs(dsp.speed - 1) > 0.01 ? ` · ${dsp.speed.toFixed(2)}×` : ''}`
                : t('deck.emptyDeck')}
            </span>
          )}
        </div>
      </div>

      {/* Interactive 72-Bar Peak Waveform Scrubber */}
      <div
        ref={trackRef}
        role="slider"
        tabIndex={0}
        aria-label="Seek track waveform"
        aria-valuemin={0}
        aria-valuemax={Math.round(safeDuration)}
        aria-valuenow={Math.round(currentTime)}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onPointerLeave={() => {
          if (!draggingRef.current) setHoverFrac(null);
        }}
        onKeyDown={(e) => {
          if (!hasTrack) return;
          if (e.key === 'ArrowRight') {
            e.preventDefault();
            seekTo(currentTime + 5);
          } else if (e.key === 'ArrowLeft') {
            e.preventDefault();
            seekTo(currentTime - 5);
          }
        }}
        className={`relative flex w-full items-center gap-[1.5px] select-none touch-none focus:outline-none sm:gap-[2px] ${
          hasTrack ? 'cursor-pointer' : 'cursor-default opacity-60'
        } ${compact ? 'h-[30px]' : 'h-[36px]'}`}
      >
        {/* Highlighted A–B Loop Region Band */}
        {hasLoopSpan && loopAFrac !== null && loopBFrac !== null && (
          <div
            aria-hidden="true"
            style={{
              left: `${loopAFrac * 100}%`,
              width: `${(loopBFrac - loopAFrac) * 100}%`,
            }}
            className="pointer-events-none absolute inset-y-0 z-10 rounded-[4px] border-x border-y border-x-[#FF5D0A] border-y-[#FF5D0A]/55 bg-[#FF5D0A]/22 shadow-[inset_0_0_12px_rgba(255,93,10,0.25)]"
          />
        )}

        {/* Loop Pin A Marker */}
        {loopAFrac !== null && (
          <div
            aria-hidden="true"
            style={{ left: `${loopAFrac * 100}%` }}
            className="pointer-events-none absolute inset-y-0 z-20 w-[2px] -translate-x-1/2 bg-[#FF5D0A] shadow-[0_0_8px_rgba(255,93,10,0.9)]"
          >
            <span className="absolute -top-1.5 -left-[6px] rounded-[3px] bg-[#FF5D0A] px-[3.5px] py-[1px] text-[8px] leading-none font-extrabold text-white shadow-[0_2px_6px_rgba(255,93,10,0.7)]">
              A
            </span>
          </div>
        )}

        {/* Loop Pin B Marker */}
        {loopBFrac !== null && (
          <div
            aria-hidden="true"
            style={{ left: `${loopBFrac * 100}%` }}
            className="pointer-events-none absolute inset-y-0 z-20 w-[2px] -translate-x-1/2 bg-[#FF5D0A] shadow-[0_0_8px_rgba(255,93,10,0.9)]"
          >
            <span className="absolute -top-1.5 -left-[6px] rounded-[3px] bg-[#FF5D0A] px-[3.5px] py-[1px] text-[8px] leading-none font-extrabold text-white shadow-[0_2px_6px_rgba(255,93,10,0.7)]">
              B
            </span>
          </div>
        )}

        {/* Peak Waveform Bars */}
        {peaks.map((peak, idx) => {
          const barFrac = idx / Math.max(peaks.length - 1, 1);
          const isPlayed = barFrac <= progressFrac;
          const isInLoop =
            hasLoopSpan &&
            loopAFrac !== null &&
            loopBFrac !== null &&
            barFrac >= loopAFrac &&
            barFrac <= loopBFrac;
          const isInHoverRange = hoverFrac !== null && barFrac <= hoverFrac && !isPlayed;
          const heightPct = Math.max(16, Math.min(96, Math.round(peak * 94)));

          return (
            <div key={idx} className="relative z-10 flex h-full flex-1 items-center justify-center">
              <span
                style={{ height: `${heightPct}%` }}
                className={`w-full rounded-full transition-colors duration-75 ${
                  isInLoop
                    ? isPlayed
                      ? 'bg-gradient-to-t from-[#FF5D0A] to-[#FFC078]'
                      : 'bg-[#FF5D0A]/75'
                    : isPlayed
                      ? 'bg-gradient-to-t from-[#FF5D0A] to-[#FF944D]'
                      : isInHoverRange
                        ? 'bg-[#FF5D0A]/45'
                        : 'bg-white/20'
                }`}
              />
            </div>
          );
        })}

        {/* Hover Ghost Cursor */}
        {hoverFrac !== null && (
          <div
            aria-hidden="true"
            style={{ left: `${hoverFrac * 100}%` }}
            className="pointer-events-none absolute inset-y-0 z-20 w-[1px] bg-white/45"
          />
        )}

        {/* Live Glowing Playhead Needle */}
        <div
          aria-hidden="true"
          style={{ left: `${progressFrac * 100}%` }}
          className="pointer-events-none absolute inset-y-0 z-30 w-[2px] -translate-x-1/2 rounded-full bg-white shadow-[0_0_8px_rgba(255,255,255,0.9),0_0_12px_rgba(255,93,10,0.8)]"
        />
      </div>
    </div>
  );
};
