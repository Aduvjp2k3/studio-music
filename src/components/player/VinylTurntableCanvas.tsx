import React, { useEffect, useRef, useState } from 'react';
import { useStudio } from '../../context/StudioContext';
import type { RealtimeAudioMetrics, VisualizerMode } from '../../types/studio';

export interface VinylTurntableCanvasProps {
  mode: VisualizerMode;
  coverUrl?: string | null;
  isPlaying: boolean;
  currentTime?: number;
  duration?: number;
  speed: number;
  fxExpanded?: boolean;
  onScratchDelta?: (deltaSec: number) => void;
  onTogglePlay?: () => void;
  stageMode?: boolean;
  className?: string;
}

interface OrbitalParticle {
  angle: number;
  radiusFrac: number;
  speed: number;
  size: number;
  hueShift: number;
  orbitIdx: number;
}

const ORBITAL_PARTICLES: OrbitalParticle[] = Array.from({ length: 38 }, (_, i) => ({
  angle: (i / 38) * Math.PI * 2 + (i % 3) * 0.4,
  radiusFrac: 0.28 + ((i * 19) % 100) / 150,
  speed: (0.28 + ((i * 7) % 10) * 0.055) * (i % 2 === 0 ? 1 : -0.82),
  size: 1.5 + (i % 4) * 0.85,
  hueShift: i % 3,
  orbitIdx: i % 5,
}));

export const VinylTurntableCanvas: React.FC<VinylTurntableCanvasProps> = ({
  mode,
  coverUrl,
  isPlaying,
  currentTime,
  duration,
  speed,
  fxExpanded = true,
  onScratchDelta,
  onTogglePlay,
  stageMode = false,
  className = '',
}) => {
  const { audioEngine } = useStudio();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Live prop refs so the 120Hz–165Hz rAF loop never restarts unnecessarily
  const propsRef = useRef({
    mode,
    isPlaying,
    currentTime,
    duration,
    speed,
    fxExpanded,
    stageMode,
    onScratchDelta,
    onTogglePlay,
  });
  propsRef.current = {
    mode,
    isPlaying,
    currentTime,
    duration,
    speed,
    fxExpanded,
    stageMode,
    onScratchDelta,
    onTogglePlay,
  };

  // Offscreen cover image cache
  const coverImgRef = useRef<HTMLImageElement | null>(null);
  const coverLoadedRef = useRef(false);

  // Physics & animation state inside rAF
  const vinylAngleRef = useRef(0);
  const angularVelRef = useRef(0);
  const tonearmAngleRef = useRef(-0.1); // parked cleanly on tonearm rest cradle
  const platterScaleRef = useRef(fxExpanded ? 0.88 : 1.05);
  const radialSmoothRef = useRef<Float32Array>(new Float32Array(72));
  const spectrumPeaksRef = useRef<Float32Array>(new Float32Array(32));
  const spectrumSmoothRef = useRef<Float32Array>(new Float32Array(32));
  const scratchGlowRef = useRef(0);
  const platterGeomRef = useRef({ cx: 0, cy: 0, r: 100 });

  // Pointer drag scratching state
  const dragRef = useRef<{
    active: boolean;
    pointerId: number;
    lastAngle: number;
    totalMove: number;
    startX: number;
    startY: number;
  }>({
    active: false,
    pointerId: -1,
    lastAngle: 0,
    totalMove: 0,
    startX: 0,
    startY: 0,
  });

  const [isScratching, setIsScratching] = useState(false);
  const wakeLoopRef = useRef<() => void>(() => {});

  // Load album artwork into HTMLImageElement (supports data: URLs, blob: URLs, local WebP & remote CORS/non-CORS covers)
  useEffect(() => {
    let cancelled = false;
    coverLoadedRef.current = false;
    if (!coverUrl) {
      coverImgRef.current = null;
      wakeLoopRef.current();
      return;
    }

    const loadImage = (useCors: boolean) => {
      const img = new Image();
      if (useCors) {
        img.crossOrigin = 'anonymous';
      }
      img.onload = () => {
        if (cancelled) return;
        if (img.naturalWidth > 0 && img.naturalHeight > 0) {
          coverImgRef.current = img;
          coverLoadedRef.current = true;
          wakeLoopRef.current();
        }
      };
      img.onerror = () => {
        if (cancelled) return;
        if (useCors) {
          loadImage(false);
        } else {
          coverImgRef.current = null;
          coverLoadedRef.current = false;
          wakeLoopRef.current();
        }
      };
      img.src = coverUrl;
    };

    const isInlineOrBlob = coverUrl.startsWith('data:') || coverUrl.startsWith('blob:');
    loadImage(!isInlineOrBlob);

    return () => {
      cancelled = true;
    };
  }, [coverUrl]);

  // Wake rAF loop immediately when playback state, mode, speed, fxExpanded, or stage changes
  useEffect(() => {
    wakeLoopRef.current();
  }, [isPlaying, mode, speed, fxExpanded, stageMode, currentTime, duration]);

  // High-DPI ResizeObserver + Battery-Guarded 120Hz–165Hz Canvas Render Loop
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    let width = container.clientWidth || 640;
    let height = container.clientHeight || 300;
    let dpr = Math.min(window.devicePixelRatio || 1, 2);

    let rafId = 0;
    let isLoopRunning = false;
    let idleSettleFrames = 0;
    let lastTs = performance.now();

    const resize = () => {
      if (!container || !canvas) return;
      width = Math.max(240, container.clientWidth);
      height = Math.max(180, container.clientHeight);
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      wakeLoopRef.current();
    };

    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(container);

    // Cache main 2D context once (zero per-frame lookup overhead)
    const mainCtx = canvas.getContext('2d', { alpha: true });

    // Pre-rendered offscreen vinyl platter cache (rebuilt ONLY when platter radius or DPR changes)
    let platterCacheCanvas: HTMLCanvasElement | null = null;
    let platterCacheKey = '';
    let platterCacheHalf = 0;

    const getPlatterCache = (platterR: number, stage: boolean): HTMLCanvasElement | null => {
      const key = `${Math.round(platterR * 2)}-${dpr}-${stage ? 1 : 0}`;
      if (platterCacheCanvas && platterCacheKey === key) {
        return platterCacheCanvas;
      }

      const half = Math.ceil(platterR * 1.18);
      const size = half * 2;
      const off = document.createElement('canvas');
      off.width = Math.max(2, Math.floor(size * dpr));
      off.height = Math.max(2, Math.floor(size * dpr));
      const octx = off.getContext('2d');
      if (!octx) return null;

      octx.scale(dpr, dpr);
      octx.translate(half, half);

      // Soft symmetrical drop-shadow halo (replaces expensive per-frame shadowBlur!)
      const shadowGrad = octx.createRadialGradient(0, 0, platterR * 0.94, 0, 0, platterR * 1.16);
      shadowGrad.addColorStop(0, 'rgba(0, 0, 0, 0.72)');
      shadowGrad.addColorStop(0.6, 'rgba(0, 0, 0, 0.28)');
      shadowGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      octx.fillStyle = shadowGrad;
      octx.beginPath();
      octx.arc(0, 0, platterR * 1.16, 0, Math.PI * 2);
      octx.fill();

      // Machined anodized aluminum beveled outer rim
      const rimGrad = octx.createLinearGradient(-platterR, -platterR, platterR, platterR);
      rimGrad.addColorStop(0, '#3D3D45');
      rimGrad.addColorStop(0.45, '#19191E');
      rimGrad.addColorStop(1, '#2E2E35');
      octx.fillStyle = rimGrad;
      octx.beginPath();
      octx.arc(0, 0, platterR * 1.032, 0, Math.PI * 2);
      octx.fill();

      // 48 Technics-style Strobe Pitch Dots baked onto the rotating rim
      const strobeDots = 48;
      const strobeR = platterR * 1.015;
      for (let i = 0; i < strobeDots; i++) {
        const a = (i / strobeDots) * Math.PI * 2;
        octx.fillStyle = i % 4 === 0 ? 'rgba(255, 140, 72, 0.48)' : 'rgba(255, 255, 255, 0.18)';
        octx.beginPath();
        octx.arc(
          Math.cos(a) * strobeR,
          Math.sin(a) * strobeR,
          i % 4 === 0 ? 1.35 : 0.9,
          0,
          Math.PI * 2,
        );
        octx.fill();
      }

      // Pitch-black vinyl disc body
      const discGrad = octx.createRadialGradient(0, 0, platterR * 0.25, 0, 0, platterR);
      discGrad.addColorStop(0, '#141418');
      discGrad.addColorStop(0.42, '#0B0B0D');
      discGrad.addColorStop(0.85, '#121216');
      discGrad.addColorStop(1, '#08080A');
      octx.fillStyle = discGrad;
      octx.beginPath();
      octx.arc(0, 0, platterR, 0, Math.PI * 2);
      octx.fill();

      // Procedural concentric vinyl micro-grooves + LP track separator bands
      const labelR = platterR * 0.42;
      const grooveStart = labelR * 1.12;
      const grooveEnd = platterR * 0.965;
      const grooveCount = stage ? 44 : 34;
      for (let i = 0; i < grooveCount; i++) {
        const frac = i / (grooveCount - 1);
        const r = grooveStart + frac * (grooveEnd - grooveStart);
        const isGap = i === 10 || i === 22 || i === 33;
        octx.strokeStyle = isGap
          ? 'rgba(255, 255, 255, 0.085)'
          : i % 2 === 0
            ? 'rgba(255, 255, 255, 0.036)'
            : 'rgba(0, 0, 0, 0.55)';
        octx.lineWidth = isGap ? 1.35 : 0.75;
        octx.beginPath();
        octx.arc(0, 0, r, 0, Math.PI * 2);
        octx.stroke();
      }

      platterCacheCanvas = off;
      platterCacheKey = key;
      platterCacheHalf = half;
      return off;
    };

    // Tiny 1x4px repeating CRT scanline pattern (1 fillRect instead of 80+ per frame)
    let scanlinePattern: CanvasPattern | null = null;
    if (mainCtx) {
      const scanTile = document.createElement('canvas');
      scanTile.width = 1;
      scanTile.height = 4;
      const sctx = scanTile.getContext('2d');
      if (sctx) {
        sctx.fillStyle = 'rgba(0, 0, 0, 0.16)';
        sctx.fillRect(0, 0, 1, 1);
        scanlinePattern = mainCtx.createPattern(scanTile, 'repeat');
      }
    }

    const drawVinylHalo = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      dt: number,
      nowSec: number,
      m: RealtimeAudioMetrics,
    ): boolean => {
      const {
        isPlaying: playing,
        currentTime: propCur,
        duration: propDur,
        speed: spd,
        fxExpanded: isFxOpen,
        stageMode: stage,
      } = propsRef.current;
      const snap = audioEngine.getSnapshot();
      const cur = propCur ?? snap.currentTime;
      const dur = propDur ?? snap.duration;

      const isCompact = !stage && w < 440;
      const targetScale = stage || isCompact ? 1 : isFxOpen ? 0.88 : 1.05;
      platterScaleRef.current +=
        (targetScale - platterScaleRef.current) * (1 - Math.exp(-8.5 * dt));

      const cx = stage ? w * 0.49 : isCompact ? w * 0.44 : w * 0.485;
      const cy = isCompact ? h * 0.48 : h * 0.51;
      const minDim = Math.min(w, h);
      const topSafeMargin = isCompact ? 16 : 12;
      const bottomSafeMargin = isCompact ? 26 : 14;
      const maxOuterR = Math.max(
        60,
        Math.min(cy - topSafeMargin, h - cy - bottomSafeMargin, cx - 12),
      );
      const baseR = isCompact
        ? Math.max(46, Math.min(w * 0.25, (maxOuterR - 4) / 1.32))
        : Math.max(68, minDim * (stage ? 0.345 : 0.365));
      const platterR = isCompact || stage
        ? baseR
        : Math.min(minDim * 0.41, Math.max(62, baseR * platterScaleRef.current));
      platterGeomRef.current = { cx, cy, r: platterR };

      // 1. True delta-time physics inertia spin (identical feel at 60Hz, 120Hz, 144Hz, 165Hz)
      const targetVel = playing ? 1.85 * Math.max(0.55, Math.min(1.45, spd)) : 0;
      if (!dragRef.current.active) {
        const accel = playing ? 4.4 : 3.6;
        const velLerp = 1 - Math.exp(-accel * dt);
        angularVelRef.current += (targetVel - angularVelRef.current) * velLerp;
        vinylAngleRef.current = (vinylAngleRef.current + angularVelRef.current * dt) % (Math.PI * 2);
      }
      scratchGlowRef.current = Math.max(0, scratchGlowRef.current - dt * 2.4);

      // 2. Sub-bass breathing ambient Studio Orange bloom behind platter
      const bloomRadius = platterR * (1.58 + m.bass * 0.28 + scratchGlowRef.current * 0.12);
      const bgGlow = ctx.createRadialGradient(cx, cy, platterR * 0.55, cx, cy, bloomRadius);
      bgGlow.addColorStop(0, `rgba(255, 93, 10, ${0.14 + m.bass * 0.24})`);
      bgGlow.addColorStop(0.55, `rgba(255, 93, 10, ${0.04 + m.bass * 0.08})`);
      bgGlow.addColorStop(1, 'rgba(255, 93, 10, 0)');
      ctx.fillStyle = bgGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, bloomRadius, 0, Math.PI * 2);
      ctx.fill();

      // Subtle machined deck guide arc
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.045)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.arc(cx, cy, platterR * 1.15, 0, Math.PI * 2);
      ctx.stroke();

      // 3. 72 Radial Audio-Reactive Studio Orange FFT Halo Bars (clamped cleanly inside safe top/bottom clearance)
      const barCount = 72;
      const innerHaloR = platterR * 1.065;
      const rawMaxBarLen = platterR * (stage ? 0.34 : isCompact ? 0.24 : 0.29);
      const maxBarLen = Math.max(8, Math.min(rawMaxBarLen, maxOuterR - innerHaloR - 3));
      const smooth = radialSmoothRef.current;
      const fftAlpha = 1 - Math.exp(-22 * dt);

      ctx.save();
      ctx.translate(cx, cy);
      ctx.lineWidth = stage ? 2.8 : 2.2;
      ctx.lineCap = 'round';
      for (let i = 0; i < barCount; i++) {
        // Mirror lower-to-mid frequency spectrum cleanly around the full circle
        const symIdx = i < barCount / 2 ? i : barCount - 1 - i;
        const binIdx = Math.min(96, Math.floor((symIdx / (barCount / 2)) * 68));
        const rawNorm = m.bins[binIdx] / 255;
        const restingBar = 0.04;
        const target = playing ? Math.max(restingBar, rawNorm * (0.85 + m.bass * 0.35)) : restingBar;
        smooth[i] += (target - smooth[i]) * fftAlpha;

        const barLen = 3 + smooth[i] * maxBarLen;
        const theta = (i / barCount) * Math.PI * 2 - Math.PI / 2;
        const cos = Math.cos(theta);
        const sin = Math.sin(theta);

        const energy = smooth[i];
        const alpha = 0.24 + energy * 0.76;
        ctx.strokeStyle =
          energy > 0.72
            ? `rgba(255, 198, 128, ${alpha})`
            : `rgba(255, 93, 10, ${alpha})`;
        ctx.beginPath();
        ctx.moveTo(cos * innerHaloR, sin * innerHaloR);
        ctx.lineTo(cos * (innerHaloR + barLen), sin * (innerHaloR + barLen));
        ctx.stroke();
      }
      ctx.restore();

      // 4. Single-blit Pre-Rendered Offscreen Vinyl Platter (rim + 48 strobe dots + grooves)
      const cache = getPlatterCache(platterR, stage);
      if (cache) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(vinylAngleRef.current);
        ctx.drawImage(
          cache,
          -platterCacheHalf,
          -platterCacheHalf,
          platterCacheHalf * 2,
          platterCacheHalf * 2,
        );
        ctx.restore();
      }

      const labelR = platterR * 0.42;

      // 5. Dynamic Anisotropic Specular Light Sheen (moves subtly with rotation + bass)
      ctx.save();
      ctx.beginPath();
      ctx.arc(cx, cy, platterR, 0, Math.PI * 2);
      ctx.clip();

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(-0.62 + Math.sin(vinylAngleRef.current * 2) * 0.06);
      const sheenAlpha = 0.075 + m.mid * 0.045;
      for (const offsetAngle of [0, Math.PI]) {
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.arc(0, 0, platterR, offsetAngle - 0.34, offsetAngle + 0.34);
        ctx.closePath();
        const sheenGrad = ctx.createRadialGradient(0, 0, labelR, 0, 0, platterR);
        sheenGrad.addColorStop(0, 'rgba(255, 255, 255, 0)');
        sheenGrad.addColorStop(0.45, `rgba(255, 255, 255, ${sheenAlpha})`);
        sheenGrad.addColorStop(0.82, `rgba(255, 160, 108, ${sheenAlpha * 0.75})`);
        sheenGrad.addColorStop(1, 'rgba(255, 255, 255, 0)');
        ctx.fillStyle = sheenGrad;
        ctx.fill();
      }
      ctx.restore();

      // Scratch interactive tactile highlight ring
      if (scratchGlowRef.current > 0.02 || dragRef.current.active) {
        const sg = Math.max(scratchGlowRef.current, dragRef.current.active ? 0.85 : 0);
        ctx.strokeStyle = `rgba(255, 93, 10, ${sg * 0.75})`;
        ctx.lineWidth = 2.5;
        ctx.beginPath();
        ctx.arc(cx, cy, platterR * 0.985, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore(); // end disc clip

      // 8. Spinning Centered Circular Album Artwork Label
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(vinylAngleRef.current);

      ctx.beginPath();
      ctx.arc(0, 0, labelR, 0, Math.PI * 2);
      ctx.closePath();
      ctx.save();
      ctx.clip();

      if (coverLoadedRef.current && coverImgRef.current) {
        const img = coverImgRef.current;
        const iw = img.naturalWidth || img.width;
        const ih = img.naturalHeight || img.height;
        const side = Math.min(iw, ih);
        const sx = (iw - side) / 2;
        const sy = (ih - side) / 2;
        ctx.drawImage(img, sx, sy, side, side, -labelR, -labelR, labelR * 2, labelR * 2);
      } else {
        const fb = ctx.createLinearGradient(-labelR, -labelR, labelR, labelR);
        fb.addColorStop(0, '#FF5D0A');
        fb.addColorStop(1, '#3B1D7A');
        ctx.fillStyle = fb;
        ctx.fillRect(-labelR, -labelR, labelR * 2, labelR * 2);
      }

      // Subtle glossy vinyl label ring & depth vignette
      const labelVignette = ctx.createRadialGradient(0, 0, labelR * 0.55, 0, 0, labelR);
      labelVignette.addColorStop(0, 'rgba(0,0,0,0)');
      labelVignette.addColorStop(1, 'rgba(0,0,0,0.28)');
      ctx.fillStyle = labelVignette;
      ctx.fillRect(-labelR, -labelR, labelR * 2, labelR * 2);
      ctx.restore();

      // Studio Orange hairline outer ring around center art label
      ctx.strokeStyle = 'rgba(255, 93, 10, 0.75)';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, labelR, 0, Math.PI * 2);
      ctx.stroke();

      // Tiny index notch on label so rotation speed is visually obvious
      ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
      ctx.beginPath();
      ctx.arc(0, -labelR * 0.84, 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 9. Machined Metallic Center Spindle
      const spindleR = Math.max(5.5, platterR * 0.058);
      ctx.save();
      ctx.fillStyle = '#09090B';
      ctx.beginPath();
      ctx.arc(cx, cy, spindleR * 1.55, 0, Math.PI * 2);
      ctx.fill();

      const spindleGrad = ctx.createRadialGradient(
        cx - spindleR * 0.35,
        cy - spindleR * 0.35,
        0.5,
        cx,
        cy,
        spindleR,
      );
      spindleGrad.addColorStop(0, '#F4F4F6');
      spindleGrad.addColorStop(0.55, '#8A8A94');
      spindleGrad.addColorStop(1, '#26262C');
      ctx.fillStyle = spindleGrad;
      ctx.beginPath();
      ctx.arc(cx, cy, spindleR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // 10. Articulated Silver-Titanium Tonearm (tracks exact vinyl groove 0.91R -> 0.45R)
      const progressFrac = dur > 0 ? Math.min(1, Math.max(0, cur / dur)) : 0;
      const engaged = playing || progressFrac > 0.005;
      const targetArmAngle = engaged
        ? 0.16 + progressFrac * 0.36 + (playing ? Math.sin(nowSec * 9) * m.bass * 0.006 : 0)
        : -0.1;
      tonearmAngleRef.current +=
        (targetArmAngle - tonearmAngleRef.current) * (1 - Math.exp(-6.8 * dt));

      const pivotX = cx + platterR * 1.16;
      const pivotY = cy - platterR * 0.64;
      const armLen = platterR * 1.32;

      // Machined Tonearm Park Rest Cradle
      ctx.fillStyle = '#1E1E24';
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(cx + platterR * 1.02, cy + platterR * 0.48, 12, 6, 3);
      ctx.fill();
      ctx.stroke();

      // Tonearm Gimbal Base (fast layered shadow without shadowBlur)
      ctx.save();
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.arc(pivotX + 1.5, pivotY + 3, platterR * 0.185, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#18181D';
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, platterR * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(255,255,255,0.14)';
      ctx.lineWidth = 1.2;
      ctx.stroke();

      // Inner brushed gimbal ring
      ctx.fillStyle = '#2B2B33';
      ctx.beginPath();
      ctx.arc(pivotX, pivotY, platterR * 0.1, 0, Math.PI * 2);
      ctx.fill();

      // Rotate tonearm assembly around pivot
      ctx.translate(pivotX, pivotY);
      ctx.rotate(tonearmAngleRef.current);

      // Rear Knurled Counterweight
      ctx.fillStyle = '#27272E';
      ctx.strokeStyle = 'rgba(255,255,255,0.22)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-platterR * 0.06, -platterR * 0.25, platterR * 0.12, platterR * 0.15, 3);
      ctx.fill();
      ctx.stroke();

      // Soft cast shadow under arm tube
      ctx.strokeStyle = 'rgba(0,0,0,0.42)';
      ctx.lineWidth = Math.max(4, platterR * 0.04);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(2, -platterR * 0.1 + 3);
      ctx.bezierCurveTo(
        platterR * 0.02 + 2,
        armLen * 0.42 + 3,
        -platterR * 0.04 + 2,
        armLen * 0.72 + 3,
        -platterR * 0.24 + 2,
        armLen * 0.94 + 3,
      );
      ctx.stroke();

      // Metallic S-Curve Arm Tube
      const tubeGrad = ctx.createLinearGradient(-4, 0, 4, armLen);
      tubeGrad.addColorStop(0, '#E4E4EA');
      tubeGrad.addColorStop(0.5, '#9A9AA6');
      tubeGrad.addColorStop(1, '#D4D4DC');

      ctx.strokeStyle = tubeGrad;
      ctx.lineWidth = Math.max(3, platterR * 0.032);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(0, -platterR * 0.1);
      ctx.bezierCurveTo(
        platterR * 0.02,
        armLen * 0.42,
        -platterR * 0.04,
        armLen * 0.72,
        -platterR * 0.24,
        armLen * 0.94,
      );
      ctx.stroke();

      // Headshell + Orange Cartridge Accent + Glowing Cue LED
      ctx.save();
      ctx.translate(-platterR * 0.24, armLen * 0.94);
      ctx.rotate(0.46);

      ctx.fillStyle = '#1B1B20';
      ctx.strokeStyle = 'rgba(255,255,255,0.2)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.roundRect(-7, -3, 14, 24, 3.5);
      ctx.fill();
      ctx.stroke();

      // Studio Orange Cartridge Stripe
      ctx.fillStyle = '#FF5D0A';
      ctx.fillRect(-5, 11, 10, 4.5);

      // Fast 2-layer Glowing Stylus Cue LED (zero shadowBlur!)
      if (engaged) {
        ctx.fillStyle = 'rgba(255, 93, 10, 0.34)';
        ctx.beginPath();
        ctx.arc(0, 19, 5.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FF944D';
        ctx.beginPath();
        ctx.arc(0, 19, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();

      // Pivot Center Screw Cap
      ctx.fillStyle = '#E0E0E8';
      ctx.beginPath();
      ctx.arc(0, 0, platterR * 0.045, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      // Return true when platter, tonearm, scratch glow, and FFT halo are fully settled at rest
      if (playing || dragRef.current.active) return false;
      let maxBarDelta = 0;
      for (let i = 0; i < barCount; i++) {
        const d = Math.abs(smooth[i] - 0.04);
        if (d > maxBarDelta) maxBarDelta = d;
      }
      return (
        Math.abs(angularVelRef.current) < 0.008 &&
        Math.abs(targetArmAngle - tonearmAngleRef.current) < 0.003 &&
        Math.abs(targetScale - platterScaleRef.current) < 0.004 &&
        scratchGlowRef.current < 0.01 &&
        m.bass < 0.012 &&
        maxBarDelta < 0.012
      );
    };

    const drawOscilloscope = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      nowSec: number,
      m: RealtimeAudioMetrics,
    ) => {
      const { isPlaying: playing } = propsRef.current;

      // CRT Phosphor Ambient Radial Warmth
      const crtGlow = ctx.createRadialGradient(w * 0.5, h * 0.5, 10, w * 0.5, h * 0.5, w * 0.6);
      crtGlow.addColorStop(0, `rgba(255, 93, 10, ${0.07 + m.bass * 0.1})`);
      crtGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = crtGlow;
      ctx.fillRect(0, 0, w, h);

      // Precision Oscilloscope Graticule Grid
      const cols = 12;
      const rows = 6;
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 140, 72, 0.08)';
      ctx.lineWidth = 1;
      for (let i = 1; i < cols; i++) {
        const x = (i / cols) * w;
        ctx.beginPath();
        ctx.moveTo(x, 0);
        ctx.lineTo(x, h);
        ctx.stroke();
      }
      for (let j = 1; j < rows; j++) {
        const y = (j / rows) * h;
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }

      // Center Axis Crosshairs with Micro Ticks
      ctx.strokeStyle = 'rgba(255, 140, 72, 0.18)';
      ctx.beginPath();
      ctx.moveTo(0, h / 2);
      ctx.lineTo(w, h / 2);
      ctx.moveTo(w / 2, 0);
      ctx.lineTo(w / 2, h);
      ctx.stroke();

      // Embedded Lissajous Stereo Harmonic Knot in Center Reticle
      const knotR = Math.min(w, h) * 0.34;
      ctx.strokeStyle = 'rgba(255, 93, 10, 0.14)';
      ctx.beginPath();
      ctx.arc(w / 2, h / 2, knotR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.save();
      ctx.translate(w / 2, h / 2);
      ctx.beginPath();
      const waveLen = m.wave.length;
      const phaseOffset = Math.floor(waveLen * 0.25);
      for (let i = 0; i < waveLen; i += 2) {
        const sx = (m.wave[i] - 128) / 128;
        const sy = (m.wave[(i + phaseOffset) % waveLen] - 128) / 128;
        const idleX = Math.sin(nowSec * 1.4 + i * 0.08) * 0.18;
        const idleY = Math.cos(nowSec * 1.1 + i * 0.12) * 0.18;
        const px = (playing ? sx * 0.92 + idleX * 0.2 : idleX) * knotR;
        const py = (playing ? sy * 0.92 + idleY * 0.2 : idleY) * knotR;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      const knotAlpha = playing ? 0.45 + m.mid * 0.35 : 0.2;
      ctx.strokeStyle = `rgba(255, 93, 10, ${knotAlpha * 0.28})`;
      ctx.lineWidth = 4.6;
      ctx.stroke();
      ctx.strokeStyle = `rgba(255, 132, 62, ${knotAlpha})`;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.restore();

      // Primary Stereo CRT Phosphor Waveform (fast 3-layer bloom, zero shadowBlur)
      const padX = 24;
      const spanW = w - padX * 2;
      const amp = h * 0.36;

      ctx.beginPath();
      for (let i = 0; i < waveLen; i++) {
        const x = padX + (i / (waveLen - 1)) * spanW;
        const sample = (m.wave[i] - 128) / 128;
        const idleSig = Math.sin(i * 0.075 + nowSec * 2.1) * 0.045;
        const y = h / 2 + (playing ? sample : sample + idleSig) * amp;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.lineJoin = 'round';
      ctx.strokeStyle = 'rgba(255, 93, 10, 0.16)';
      ctx.lineWidth = 10;
      ctx.stroke();

      ctx.strokeStyle = 'rgba(255, 93, 10, 0.52)';
      ctx.lineWidth = 4.4;
      ctx.stroke();

      ctx.strokeStyle = '#FFD4B3';
      ctx.lineWidth = 1.85;
      ctx.stroke();

      // Single-pass CRT scanline pattern
      if (scanlinePattern) {
        ctx.fillStyle = scanlinePattern;
        ctx.fillRect(0, 0, w, h);
      }

      // Micro OLED Scope Telemetry Readout
      const isCompact = w < 440;
      ctx.fillStyle = 'rgba(255, 138, 71, 0.65)';
      ctx.font = '600 10px "Inter", monospace';
      ctx.fillText(isCompact ? 'CRT-SCOPE' : 'CRT-SCOPE · CH1/CH2', 14, h - 12);
      ctx.textAlign = 'right';
      ctx.fillText(
        isCompact
          ? `B ${Math.round(m.bass * 100)}% M ${Math.round(m.mid * 100)}%`
          : `BASS ${Math.round(m.bass * 100)}%  MID ${Math.round(m.mid * 100)}%  HI ${Math.round(m.treble * 100)}%`,
        w - (isCompact ? 42 : 52),
        h - 12,
      );
      ctx.restore();
    };

    const drawSpectrum3D = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      dt: number,
      nowSec: number,
      m: RealtimeAudioMetrics,
    ) => {
      const { isPlaying: playing, stageMode: stage } = propsRef.current;
      const horizonY = h * (stage ? 0.78 : 0.8);

      // Sub-bass horizon bloom
      const bloom = ctx.createRadialGradient(
        w * 0.5,
        horizonY,
        12,
        w * 0.5,
        horizonY,
        w * 0.55,
      );
      bloom.addColorStop(0, `rgba(255, 93, 10, ${0.18 + m.bass * 0.28})`);
      bloom.addColorStop(0.55, `rgba(255, 93, 10, ${0.05 + m.bass * 0.08})`);
      bloom.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = bloom;
      ctx.fillRect(0, 0, w, h);

      // Perspective Studio Floor Grid
      ctx.save();
      ctx.strokeStyle = 'rgba(255, 118, 48, 0.14)';
      ctx.lineWidth = 1;
      for (let i = -7; i <= 7; i++) {
        ctx.beginPath();
        ctx.moveTo(w * 0.5 + i * (w * 0.045), horizonY);
        ctx.lineTo(w * 0.5 + i * (w * 0.135), h);
        ctx.stroke();
      }
      for (let r = 0; r < 5; r++) {
        const y = horizonY + Math.pow((r + 1) / 5, 1.55) * (h - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
      ctx.restore();

      // 32 Perspective 3D Neon-Orange Frequency Columns with Peak-Hold Caps
      const isCompact = !stage && w < 440;
      const count = isCompact ? 20 : 32;
      const padLeft = isCompact ? 14 : 24;
      const padRight = isCompact ? 42 : 56;
      const availW = w - padLeft - padRight;
      const slotW = availW / count;
      const barW = Math.max(5, slotW * 0.62);
      // Keep columns cleanly below the top-left track plaque in deck mode while soaring in Stage Mode
      const maxBarH = stage
        ? h * 0.54
        : Math.min(h * (isCompact ? 0.42 : 0.48), Math.max(64, horizonY - 96));
      const smooth = spectrumSmoothRef.current;
      const peaks = spectrumPeaksRef.current;
      const specAlpha = 1 - Math.exp(-28 * dt);

      // Shared column vertical gradient (reused across all bars — zero per-bar allocations)
      const sharedColGrad = ctx.createLinearGradient(0, horizonY - maxBarH, 0, horizonY);
      sharedColGrad.addColorStop(0, '#FFB570');
      sharedColGrad.addColorStop(0.32, '#FF5D0A');
      sharedColGrad.addColorStop(1, '#5A1B04');

      for (let i = 0; i < count; i++) {
        const binIdx = Math.min(96, Math.floor((i / count) * 74));
        const raw = m.bins[binIdx] / 255;
        const restingBar = 0.055;
        const target = playing ? Math.max(restingBar, raw * (0.9 + m.bass * 0.22)) : restingBar;
        smooth[i] += (target - smooth[i]) * specAlpha;

        if (smooth[i] > peaks[i]) {
          peaks[i] = smooth[i];
        } else {
          peaks[i] = Math.max(smooth[i], peaks[i] - dt * 0.42);
        }

        const x = padLeft + i * slotW + (slotW - barW) / 2;
        const barH = Math.max(4, smooth[i] * maxBarH);
        const y = horizonY - barH;
        const skew = (i - count / 2) * 0.18;
        const barX = x + skew * 0.15;

        // Soft floor reflection (fast flat translucent fill)
        const reflH = barH * 0.28;
        ctx.fillStyle = `rgba(255, 93, 10, ${(0.18 * smooth[i]).toFixed(3)})`;
        ctx.fillRect(barX, horizonY + 2, barW, reflH);

        // 3D extruded side face for subtle hardware depth
        ctx.fillStyle = 'rgba(180, 52, 0, 0.48)';
        ctx.beginPath();
        ctx.moveTo(barX + barW, y);
        ctx.lineTo(barX + barW + 3.5, y - 3);
        ctx.lineTo(barX + barW + 3.5, horizonY - 3);
        ctx.lineTo(barX + barW, horizonY);
        ctx.closePath();
        ctx.fill();

        // Main luminous bar column
        ctx.fillStyle = sharedColGrad;
        ctx.beginPath();
        ctx.roundRect(barX, y, barW, barH, [3, 3, 1, 1]);
        ctx.fill();

        // Peak-hold floating LED cap (fast 2-layer glow, zero shadowBlur in hot loop!)
        const peakY = horizonY - Math.max(6, peaks[i] * maxBarH) - 5;
        ctx.fillStyle = 'rgba(255, 106, 26, 0.28)';
        ctx.fillRect(barX - 1.5, peakY - 1.5, barW + 3, 5.6);
        ctx.fillStyle = peaks[i] > 0.65 ? '#FFF1E6' : '#FF7E38';
        ctx.beginPath();
        ctx.roundRect(barX, peakY, barW, 2.6, 1.5);
        ctx.fill();
      }
    };

    const drawOrbitalSynth = (
      ctx: CanvasRenderingContext2D,
      w: number,
      h: number,
      dt: number,
      nowSec: number,
      m: RealtimeAudioMetrics,
    ) => {
      const { isPlaying: playing, stageMode: stage } = propsRef.current;
      const isCompact = !stage && w < 440;
      const cx = isCompact ? w * 0.46 : w * 0.485;
      const cy = isCompact ? h * 0.57 : h * 0.5;
      const maxR = Math.min(w, h) * (stage ? 0.44 : isCompact ? 0.36 : 0.45);

      // Deep luminous harmonic aura
      const aura = ctx.createRadialGradient(cx, cy, maxR * 0.1, cx, cy, maxR * 1.15);
      aura.addColorStop(0, `rgba(255, 93, 10, ${0.22 + m.bass * 0.25})`);
      aura.addColorStop(0.5, `rgba(147, 51, 234, ${0.06 + m.mid * 0.1})`);
      aura.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = aura;
      ctx.beginPath();
      ctx.arc(cx, cy, maxR * 1.15, 0, Math.PI * 2);
      ctx.fill();

      // 5 Concentric Audio-Deformed Harmonic Rings
      const ringSpecs = [
        { base: 0.34, color: 'rgba(255, 198, 148, 0.72)', width: 1.8, amp: 14, freq: 3 },
        { base: 0.5, color: 'rgba(255, 93, 10, 0.82)', width: 2.2, amp: 20, freq: 5 },
        { base: 0.66, color: 'rgba(255, 128, 64, 0.52)', width: 1.6, amp: 18, freq: 7 },
        { base: 0.82, color: 'rgba(226, 78, 149, 0.34)', width: 1.3, amp: 16, freq: 9 },
        { base: 0.96, color: 'rgba(255, 255, 255, 0.14)', width: 1.0, amp: 12, freq: 4 },
      ];

      ctx.save();
      ctx.translate(cx, cy);
      ringSpecs.forEach((ring, rIdx) => {
        const segments = 72;
        const bandBoost = rIdx === 0 ? m.bass : rIdx < 3 ? m.mid : m.treble;
        ctx.beginPath();

        for (let i = 0; i <= segments; i++) {
          const theta = (i / segments) * Math.PI * 2;
          const binVal = m.bins[(i + rIdx * 9) % 72] / 255;
          const harmonic =
            Math.sin(theta * ring.freq + nowSec * (1.2 + rIdx * 0.45) * (rIdx % 2 === 0 ? 1 : -1)) *
            (playing ? 0.55 + bandBoost : 0.25);
          const radialOffset = (binVal * ring.amp + harmonic * 7) * (stage ? 1.25 : 0.95);
          const r = maxR * ring.base + radialOffset + m.bass * 7;
          const x = Math.cos(theta) * r;
          const y = Math.sin(theta) * r;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.closePath();

        // Fast layered glow for inner rings (zero shadowBlur!)
        if (rIdx <= 1) {
          ctx.strokeStyle = 'rgba(255, 93, 10, 0.22)';
          ctx.lineWidth = ring.width + 4;
          ctx.stroke();
        }
        ctx.strokeStyle = ring.color;
        ctx.lineWidth = ring.width;
        ctx.stroke();
      });

      // 38 Orbiting Beat Particles with Luminous Comet Trails
      const velScale = playing ? 1 + m.bass * 1.85 + m.treble * 0.75 : 0.22;
      ORBITAL_PARTICLES.forEach((p) => {
        p.angle += p.speed * dt * velScale;
        const pulseR = maxR * p.radiusFrac * (1 + m.bass * 0.14);
        const x = Math.cos(p.angle) * pulseR;
        const y = Math.sin(p.angle) * pulseR;

        // Trail arc
        const trailAngle = p.angle - Math.sign(p.speed) * (0.14 + m.mid * 0.18);
        const tx = Math.cos(trailAngle) * pulseR;
        const ty = Math.sin(trailAngle) * pulseR;

        const color =
          p.hueShift === 0
            ? '#FF5D0A'
            : p.hueShift === 1
              ? '#FFB26B'
              : '#FFFFFF';

        ctx.strokeStyle = p.hueShift === 0 ? 'rgba(255, 93, 10, 0.42)' : 'rgba(255, 210, 170, 0.28)';
        ctx.lineWidth = p.size * 0.75;
        ctx.beginPath();
        ctx.moveTo(tx, ty);
        ctx.lineTo(x, y);
        ctx.stroke();

        ctx.fillStyle = color;
        ctx.beginPath();
        ctx.arc(x, y, p.size * (1 + m.treble * 0.4), 0, Math.PI * 2);
        ctx.fill();
      });

      // Center Pulsing Cover Art Core Medallion
      const coreR = maxR * (0.23 + m.bass * 0.035);
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, coreR, 0, Math.PI * 2);
      ctx.clip();
      if (coverLoadedRef.current && coverImgRef.current) {
        ctx.rotate(nowSec * (playing ? 0.38 : 0.06));
        ctx.drawImage(coverImgRef.current, -coreR, -coreR, coreR * 2, coreR * 2);
      } else {
        ctx.fillStyle = '#FF5D0A';
        ctx.fillRect(-coreR, -coreR, coreR * 2, coreR * 2);
      }
      ctx.restore();

      ctx.strokeStyle = 'rgba(255, 93, 10, 0.85)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, coreR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    };

    const stopLoop = () => {
      if (rafId !== 0) {
        window.cancelAnimationFrame(rafId);
        rafId = 0;
      }
      isLoopRunning = false;
    };

    const renderFrame = (nowMs: number) => {
      rafId = 0;
      if (document.hidden) {
        isLoopRunning = false;
        return;
      }

      const dt = Math.min(0.05, Math.max(0.001, (nowMs - lastTs) / 1000));
      lastTs = nowMs;
      const nowSec = nowMs / 1000;

      let modeSettled = false;

      if (mainCtx) {
        mainCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        mainCtx.clearRect(0, 0, width, height);

        const metrics = audioEngine.getRealtimeMetrics();
        const activeMode = propsRef.current.mode;
        const playing = propsRef.current.isPlaying;

        if (activeMode === 'vinyl') {
          modeSettled = drawVinylHalo(mainCtx, width, height, dt, nowSec, metrics);
        } else if (activeMode === 'oscilloscope') {
          drawOscilloscope(mainCtx, width, height, nowSec, metrics);
          modeSettled = !playing && metrics.bass < 0.012 && metrics.mid < 0.012 && metrics.treble < 0.012;
        } else if (activeMode === 'spectrum3d') {
          drawSpectrum3D(mainCtx, width, height, dt, nowSec, metrics);
          if (!playing && metrics.bass < 0.012) {
            const sm = spectrumSmoothRef.current;
            const pk = spectrumPeaksRef.current;
            let maxDelta = 0;
            for (let i = 0; i < sm.length; i++) {
              const d = Math.max(Math.abs(sm[i] - 0.055), Math.abs(pk[i] - 0.055));
              if (d > maxDelta) maxDelta = d;
            }
            modeSettled = maxDelta < 0.012;
          }
        } else {
          drawOrbitalSynth(mainCtx, width, height, dt, nowSec, metrics);
          modeSettled = !playing && metrics.bass < 0.012 && metrics.mid < 0.012 && metrics.treble < 0.012;
        }
      }

      // Battery Guard: once paused animations settle cleanly, draw final settled frame and stop rAF (0% idle CPU/GPU)
      if (modeSettled && !propsRef.current.isPlaying && !dragRef.current.active) {
        idleSettleFrames += 1;
        if (idleSettleFrames >= 2) {
          isLoopRunning = false;
          return;
        }
      } else {
        idleSettleFrames = 0;
      }

      rafId = window.requestAnimationFrame(renderFrame);
    };

    let appBackgrounded = false;

    const startLoop = () => {
      if (document.hidden || appBackgrounded) return;
      idleSettleFrames = 0;
      if (isLoopRunning) return;
      isLoopRunning = true;
      lastTs = performance.now();
      rafId = window.requestAnimationFrame(renderFrame);
    };

    wakeLoopRef.current = startLoop;

    const handleVisibilityChange = () => {
      if (document.hidden || appBackgrounded) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    const handleAppBackground = (evt: Event) => {
      const detail = (evt as CustomEvent<{ backgrounded?: boolean }>).detail;
      appBackgrounded = Boolean(detail?.backgrounded);
      if (appBackgrounded) {
        stopLoop();
      } else {
        startLoop();
      }
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    window.addEventListener('yourmusic:appbackground', handleAppBackground);
    // Wake briefly on track seeks while paused so tonearm glides to the new groove
    const unsubAudio = audioEngine.subscribe(() => {
      startLoop();
    });

    startLoop();
    return () => {
      stopLoop();
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      window.removeEventListener('yourmusic:appbackground', handleAppBackground);
      unsubAudio();
      ro.disconnect();
      wakeLoopRef.current = () => {};
    };
  }, [audioEngine]);

  // Pointer-drag interactive vinyl scratching (clockwise / counter-clockwise)
  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (mode !== 'vinyl') return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const { cx, cy, r } = platterGeomRef.current;
    const dist = Math.hypot(x - cx, y - cy);
    if (dist > r * 1.12) return;

    e.currentTarget.setPointerCapture(e.pointerId);
    dragRef.current = {
      active: true,
      pointerId: e.pointerId,
      lastAngle: Math.atan2(y - cy, x - cx),
      totalMove: 0,
      startX: x,
      startY: y,
    };
    setIsScratching(true);
    wakeLoopRef.current();
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    const { cx, cy } = platterGeomRef.current;

    const angle = Math.atan2(y - cy, x - cx);
    let delta = angle - dragRef.current.lastAngle;
    if (delta > Math.PI) delta -= Math.PI * 2;
    if (delta < -Math.PI) delta += Math.PI * 2;

    dragRef.current.lastAngle = angle;
    dragRef.current.totalMove += Math.hypot(x - dragRef.current.startX, y - dragRef.current.startY);

    vinylAngleRef.current = (vinylAngleRef.current + delta) % (Math.PI * 2);
    scratchGlowRef.current = 1;

    if (Math.abs(delta) > 0.002 && propsRef.current.onScratchDelta) {
      propsRef.current.onScratchDelta(delta * 2.6);
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!dragRef.current.active || dragRef.current.pointerId !== e.pointerId) return;
    const moved = dragRef.current.totalMove;
    dragRef.current.active = false;
    setIsScratching(false);
    try {
      e.currentTarget.releasePointerCapture(e.pointerId);
    } catch {
      // Ignore if capture already released
    }
    if (moved < 6 && propsRef.current.onTogglePlay) {
      propsRef.current.onTogglePlay();
    }
  };

  return (
    <div ref={containerRef} className={`relative h-full w-full ${className}`}>
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerCancel={handlePointerUp}
        className={`block h-full w-full touch-none ${
          mode === 'vinyl' ? (isScratching ? 'cursor-grabbing' : 'cursor-grab') : 'cursor-default'
        }`}
      />
      {mode === 'vinyl' && isScratching && (
        <span className="pointer-events-none absolute top-3 left-1/2 -translate-x-1/2 rounded-full border border-[#FF5D0A]/50 bg-[#FF5D0A]/20 px-2.5 py-0.5 text-[10px] font-bold tracking-[0.14em] text-[#FF8C42] uppercase backdrop-blur-md">
          Vinyl Scratch
        </span>
      )}
    </div>
  );
};
