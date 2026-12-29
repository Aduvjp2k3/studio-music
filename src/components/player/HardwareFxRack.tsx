import React, { useEffect, useRef, useState } from 'react';
import { Disc3, RotateCcw, Zap } from 'lucide-react';
import { useStudio } from '../../context/StudioContext';
import { DSP_PRESET_ORDER } from '../../data/mockData';
import type { TranslationKey } from '../../i18n/translations';
import type { DspPresetName } from '../../types/studio';

const PRESET_LABEL_KEY: Record<Exclude<DspPresetName, 'Custom'>, TranslationKey> = {
  Original: 'fx.presetOriginal',
  'Slowed + Reverb': 'fx.presetSlowedReverb',
  'Club Bass': 'fx.presetClubBass',
  'Lo-Fi Tape': 'fx.presetLoFiTape',
  'Vocal Air': 'fx.presetVocalAir',
  'Max Boost': 'fx.presetMaxBoost',
};

interface RotaryKnobProps {
  label: string;
  value: number;
  min: number;
  max: number;
  defaultValue: number;
  step?: number;
  bipolar?: boolean;
  centerValue?: number;
  accentBoost?: boolean;
  formatValue: (v: number) => string;
  onChange: (v: number) => void;
}

const START_DEG = -135;
const SWEEP_DEG = 270;

function polarToCartesian(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = ((angleDeg - 90) * Math.PI) / 180;
  return {
    x: cx + r * Math.cos(rad),
    y: cy + r * Math.sin(rad),
  };
}

function describeArc(cx: number, cy: number, r: number, startDeg: number, endDeg: number): string {
  const s = Math.min(startDeg, endDeg);
  const e = Math.max(startDeg, endDeg);
  if (Math.abs(e - s) < 0.5) return '';
  const start = polarToCartesian(cx, cy, r, e);
  const end = polarToCartesian(cx, cy, r, s);
  const largeArc = e - s <= 180 ? '0' : '1';
  return `M ${start.x.toFixed(2)} ${start.y.toFixed(2)} A ${r} ${r} 0 ${largeArc} 0 ${end.x.toFixed(2)} ${end.y.toFixed(2)}`;
}

const RotaryKnob: React.FC<RotaryKnobProps> = ({
  label,
  value,
  min,
  max,
  defaultValue,
  step = 0.01,
  bipolar = false,
  centerValue,
  accentBoost = false,
  formatValue,
  onChange,
}) => {
  const knobRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<{ active: boolean; startY: number; startVal: number; pointerId: number }>({
    active: false,
    startY: 0,
    startVal: value,
    pointerId: -1,
  });
  const [dragging, setDragging] = useState(false);

  const clamped = Math.max(min, Math.min(max, value));
  const norm = (clamped - min) / (max - min);
  const angleDeg = START_DEG + norm * SWEEP_DEG;

  const anchorVal = centerValue ?? (bipolar ? (min + max) / 2 : min);
  const anchorNorm = (anchorVal - min) / (max - min);
  const anchorDeg = START_DEG + anchorNorm * SWEEP_DEG;

  const isModified = Math.abs(clamped - defaultValue) > step * 0.6;

  const commitValue = (nextRaw: number) => {
    const bounded = Math.max(min, Math.min(max, nextRaw));
    const snapped = Math.round(bounded / step) * step;
    onChange(Number(snapped.toFixed(3)));
  };

  const wheelStateRef = useRef({ clamped, min, max, commitValue });
  wheelStateRef.current = { clamped, min, max, commitValue };

  useEffect(() => {
    const el = knobRef.current;
    if (!el) return;
    const onWheelNative = (e: WheelEvent) => {
      e.preventDefault();
      const { clamped: c, min: mn, max: mx, commitValue: commit } = wheelStateRef.current;
      const dir = e.deltaY < 0 ? 1 : -1;
      commit(c + (mx - mn) * 0.04 * dir);
    };
    el.addEventListener('wheel', onWheelNative, { passive: false });
    return () => el.removeEventListener('wheel', onWheelNative);
  }, []);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    e.preventDefault();
    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      startY: e.clientY,
      startVal: clamped,
      pointerId: e.pointerId,
    };
    setDragging(true);
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const dy = dragRef.current.startY - e.clientY; // drag UP increases value
    const range = max - min;
    const sensitivity = e.shiftKey ? 280 : 125;
    commitValue(dragRef.current.startVal + (dy / sensitivity) * range);
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    dragRef.current.active = false;
    setDragging(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if released
    }
  };

  const trackPath = describeArc(28, 28, 22, START_DEG, START_DEG + SWEEP_DEG);
  const activePath = describeArc(28, 28, 22, anchorDeg, angleDeg);

  return (
    <div className="flex flex-col items-center select-none">
      <div
        ref={knobRef}
        role="slider"
        tabIndex={0}
        aria-label={`${label} DSP knob`}
        aria-valuemin={min}
        aria-valuemax={max}
        aria-valuenow={Number(clamped.toFixed(2))}
        title={`${label}: ${formatValue(clamped)} (drag vertically, scroll, or double-click to reset)`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        onDoubleClick={() => onChange(defaultValue)}
        onKeyDown={(e) => {
          const inc = (max - min) * 0.05;
          if (e.key === 'ArrowUp' || e.key === 'ArrowRight') {
            e.preventDefault();
            commitValue(clamped + inc);
          } else if (e.key === 'ArrowDown' || e.key === 'ArrowLeft') {
            e.preventDefault();
            commitValue(clamped - inc);
          } else if (e.key === '0' || e.key === 'Backspace') {
            e.preventDefault();
            onChange(defaultValue);
          }
        }}
        className={`group relative flex h-[54px] w-[54px] items-center justify-center rounded-full touch-none focus:outline-none ${
          dragging ? 'cursor-ns-resize' : 'cursor-grab'
        }`}
      >
        {/* Precision Illuminated SVG Value Arc */}
        <svg viewBox="0 0 56 56" className="pointer-events-none absolute inset-0 h-full w-full">
          <path
            d={trackPath}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth="3"
            strokeLinecap="round"
          />
          {activePath && (
            <path
              d={activePath}
              fill="none"
              stroke={
                accentBoost && isModified
                  ? clamped >= 220
                    ? '#FFAE42'
                    : '#FF7A1A'
                  : dragging
                    ? '#FF8A42'
                    : '#FF5D0A'
              }
              strokeWidth="3.2"
              strokeLinecap="round"
              style={{
                filter: isModified
                  ? accentBoost
                    ? 'drop-shadow(0 0 6px rgba(255,148,48,0.9))'
                    : 'drop-shadow(0 0 4px rgba(255,93,10,0.75))'
                  : undefined,
              }}
            />
          )}
        </svg>

        {/* Machined Anodized Rotary Knob Cap */}
        <div
          className={`studio-knob-cap relative flex h-[34px] w-[34px] items-center justify-center rounded-full border transition-transform ${
            dragging
              ? 'scale-[0.96] border-[#FF5D0A]/70'
              : accentBoost && isModified
                ? 'border-amber-400/65 shadow-[0_0_14px_rgba(255,140,36,0.42)]'
                : 'border-white/10 group-hover:border-white/25'
          }`}
          style={{ transform: `rotate(${angleDeg}deg)` }}
        >
          {/* Glowing Orange/White Position Pointer Notch */}
          <span
            className={`absolute top-[4px] h-[9px] w-[2.5px] rounded-full ${
              accentBoost && isModified
                ? 'bg-amber-300 shadow-[0_0_8px_rgba(251,191,36,0.95)]'
                : isModified || dragging
                  ? 'bg-[#FF5D0A] shadow-[0_0_6px_rgba(255,93,10,0.95)]'
                  : 'bg-white/85'
            }`}
          />
        </div>
      </div>

      <span
        className={`mt-0.5 text-[9.5px] font-bold tracking-[0.12em] uppercase ${
          accentBoost && isModified ? 'text-amber-300' : 'text-white/60'
        }`}
      >
        {label}
      </span>
      <span
        className={`tabular-nums text-[10px] font-medium leading-tight ${
          accentBoost && isModified
            ? 'text-amber-300'
            : isModified || dragging
              ? 'text-[#FF8C42]'
              : 'text-white/45'
        }`}
      >
        {formatValue(clamped)}
      </span>
    </div>
  );
};

export interface HardwareFxRackProps {
  compact?: boolean;
}

export const HardwareFxRack: React.FC<HardwareFxRackProps> = ({ compact = false }) => {
  const { dsp, updateDsp, applyDspPreset, t } = useStudio();

  return (
    <div
      className={`studio-hardware-well rounded-[20px] ${
        compact ? 'px-3.5 pt-2.5 pb-3 lg:pb-3.5' : 'px-4 py-3'
      }`}
    >
      {/* Top Row: 6 Glowing DSP Preset Pills (incl. Max Boost) + Tactile Vinyl Crackle LED Toggle */}
      <div className="mb-2.5 flex items-center justify-between gap-2 lg:mb-2">
        <div className="studio-scroll-x flex min-w-0 flex-1 flex-nowrap items-center gap-1.5">
          {DSP_PRESET_ORDER.map((presetName) => {
            const active = dsp.preset === presetName;
            const isMaxBoost = presetName === 'Max Boost';
            return (
              <button
                key={presetName}
                type="button"
                onClick={() => applyDspPreset(presetName)}
                className={`inline-flex shrink-0 cursor-pointer items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10.5px] font-semibold tracking-tight transition active:scale-95 ${
                  active
                    ? isMaxBoost
                      ? 'border-amber-400/80 bg-amber-500/22 text-amber-200 shadow-[0_0_14px_rgba(255,140,36,0.36)]'
                      : 'border-[#FF5D0A]/75 bg-[#FF5D0A]/22 text-[#FF8D47] shadow-[0_0_12px_rgba(255,93,10,0.28)]'
                    : isMaxBoost
                      ? 'border-amber-400/25 bg-amber-500/[0.06] text-amber-200/80 hover:border-amber-400/50 hover:text-amber-200'
                      : 'border-white/[0.08] bg-white/[0.03] text-white/60 hover:border-white/20 hover:bg-white/[0.07] hover:text-white'
                }`}
              >
                {isMaxBoost && <Zap className="h-2.5 w-2.5 fill-current" />}
                <span>{t(PRESET_LABEL_KEY[presetName])}</span>
              </button>
            );
          })}
          {dsp.preset === 'Custom' && (
            <span className="shrink-0 whitespace-nowrap rounded-full border border-[#FF5D0A]/40 bg-[#FF5D0A]/12 px-2 py-0.5 text-[10px] font-semibold text-[#FF8C42]">
              Custom
            </span>
          )}
        </div>

        {/* Tactile Vinyl Crackle Hardware LED Switch */}
        <button
          type="button"
          onClick={() => updateDsp({ vinylCrackle: !dsp.vinylCrackle })}
          aria-pressed={dsp.vinylCrackle}
          title={t('fx.crackle')}
          className={`inline-flex shrink-0 cursor-pointer items-center gap-1.5 whitespace-nowrap rounded-full border px-2.5 py-1 text-[10.5px] font-semibold transition active:scale-95 ${
            dsp.vinylCrackle
              ? 'border-[#FF5D0A]/70 bg-[#FF5D0A]/20 text-white'
              : 'border-white/[0.08] bg-white/[0.03] text-white/55 hover:border-white/20 hover:text-white/85'
          }`}
        >
          <span
            className={`h-2 w-2 rounded-full transition ${
              dsp.vinylCrackle
                ? 'bg-[#FF5D0A] shadow-[0_0_8px_rgba(255,93,10,0.95)]'
                : 'bg-white/20'
            }`}
          />
          <Disc3 className="h-3 w-3" />
          <span>{t('fx.crackle')}</span>
        </button>
      </div>

      {/* 7 Rotary Hardware Knobs (lg: 7-col strip UNCHANGED; < lg: symmetrical 4×2 grid with 8th Reset FX tile) */}
      <div className="grid grid-cols-4 gap-y-3 lg:grid-cols-7 lg:gap-y-2">
        <RotaryKnob
          label={t('fx.knobLow')}
          value={dsp.low}
          min={-12}
          max={12}
          defaultValue={0}
          step={0.5}
          bipolar
          formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
          onChange={(low) => updateDsp({ low })}
        />
        <RotaryKnob
          label={t('fx.knobMid')}
          value={dsp.mid}
          min={-12}
          max={12}
          defaultValue={0}
          step={0.5}
          bipolar
          formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
          onChange={(mid) => updateDsp({ mid })}
        />
        <RotaryKnob
          label={t('fx.knobHigh')}
          value={dsp.high}
          min={-12}
          max={12}
          defaultValue={0}
          step={0.5}
          bipolar
          formatValue={(v) => `${v > 0 ? '+' : ''}${v.toFixed(1)}dB`}
          onChange={(high) => updateDsp({ high })}
        />
        <RotaryKnob
          label={t('fx.knobReverb')}
          value={dsp.reverb}
          min={0}
          max={1}
          defaultValue={0.14}
          step={0.02}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(reverb) => updateDsp({ reverb })}
        />
        <RotaryKnob
          label={t('fx.knobWarmth')}
          value={dsp.warmth}
          min={0}
          max={1}
          defaultValue={0.16}
          step={0.02}
          formatValue={(v) => `${Math.round(v * 100)}%`}
          onChange={(warmth) => updateDsp({ warmth })}
        />
        <RotaryKnob
          label={t('fx.knobSpeed')}
          value={dsp.speed}
          min={0.55}
          max={1.45}
          defaultValue={1.0}
          centerValue={1.0}
          step={0.01}
          formatValue={(v) => `${v.toFixed(2)}×`}
          onChange={(speed) => updateDsp({ speed })}
        />
        <RotaryKnob
          label={t('fx.knobBoost')}
          value={dsp.boost ?? 100}
          min={100}
          max={300}
          defaultValue={100}
          step={5}
          accentBoost
          formatValue={(v) => (v > 100 ? `+${Math.round(v)}%` : '100%')}
          onChange={(boost) => updateDsp({ boost })}
        />

        {/* 8th Mobile/Tablet Symmetrical Grid Tile: Reset FX (< lg ONLY) */}
        <div className="flex flex-col items-center justify-start select-none lg:hidden">
          <button
            type="button"
            onClick={() => applyDspPreset('Original')}
            aria-label={t('fx.resetFx')}
            className="flex h-[54px] w-[54px] cursor-pointer items-center justify-center rounded-full border border-white/12 bg-[#17171C] text-white/75 shadow-[0_6px_14px_rgba(0,0,0,0.45)] transition hover:border-[#FF5D0A]/60 hover:text-[#FF8C42] active:scale-95"
          >
            <RotateCcw className="h-4 w-4" />
          </button>
          <span className="mt-0.5 text-[9.5px] font-bold tracking-[0.1em] text-white/60 uppercase">
            {t('fx.resetFx')}
          </span>
          <span className="text-[10px] font-medium leading-tight text-white/40">
            0 dB
          </span>
        </div>
      </div>
    </div>
  );
};
