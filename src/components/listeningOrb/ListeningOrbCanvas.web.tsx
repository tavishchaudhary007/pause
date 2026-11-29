import React, { useEffect, useRef } from 'react';
import type { CSSProperties } from 'react';
import {
  buildFibonacciSphereDots,
  buildOrbLayers,
  getLatestSpeechBands,
  getOrbFlags,
  hasFreshSpeechBands,
} from '../../engine/orbPhysics';
import type { ListeningOrbCanvasProps } from './types';

const TAU = Math.PI * 2;

/**
 * Web renderer: a single 2D `<canvas>` drawing every dot in one requestAnimationFrame
 * pass (one fill per depth bucket, back to front). No per-dot React components.
 */
export function ListeningOrbCanvas({
  state,
  level,
  diameter,
  dotSize,
  dotCount,
  color,
  reducedMotion,
}: ListeningOrbCanvasProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const wakeRef = useRef<() => void>(() => {});
  const live = useRef({ state, level, color });

  useEffect(() => {
    live.current = { state, level, color };
  }, [state, level, color]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    const dpr = Math.min(
      2,
      typeof window !== 'undefined' && window.devicePixelRatio ? window.devicePixelRatio : 1
    );
    const pixelSize = Math.max(1, Math.round(diameter * dpr));
    if (canvas.width !== pixelSize) canvas.width = pixelSize;
    if (canvas.height !== pixelSize) canvas.height = pixelSize;

    const dots = buildFibonacciSphereDots(dotCount);
    // Per-dot displacement memory: peaks snap out, falls decay softly.
    const smooth = new Array<number>(dots.length).fill(0);
    const startedAt =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    let raf = 0;
    let cancelled = false;
    let onScreen = true;

    const isHidden = () => typeof document !== 'undefined' && document.hidden;

    const render = (nowMs: number) => {
      const { state: current, level: currentLevel, color: currentColor } = live.current;
      const flags = getOrbFlags(current);
      const bands =
        flags.reactive && hasFreshSpeechBands() ? getLatestSpeechBands() : null;
      const layers = buildOrbLayers(
        dots,
        smooth,
        currentLevel,
        (nowMs - startedAt) / 1000,
        bands,
        flags,
        diameter,
        dotSize
      );

      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, diameter, diameter);
      ctx.fillStyle = currentColor;

      for (let l = 0; l < layers.length; l += 1) {
        const layer = layers[l];
        if (layer.points.length === 0) continue;
        ctx.globalAlpha = flags.flat ? layer.alpha * 0.62 : layer.alpha;
        ctx.beginPath();
        for (let p = 0; p < layer.points.length; p += 1) {
          const point = layer.points[p];
          const radius = point.r > 0.35 ? point.r : 0.35;
          ctx.moveTo(point.x + radius, point.y);
          ctx.arc(point.x, point.y, radius, 0, TAU);
        }
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    };

    const tick = (nowMs: number) => {
      raf = 0;
      if (cancelled) return;
      // Off screen or backgrounded: stop the loop; listeners restart it.
      if (!onScreen || isHidden()) return;
      render(nowMs);
      const current = live.current.state;
      if (!reducedMotion && current !== 'idle' && current !== 'error') {
        raf = requestAnimationFrame(tick);
      }
    };

    const wake = () => {
      if (cancelled || raf) return;
      if (reducedMotion) {
        render(typeof performance !== 'undefined' ? performance.now() : Date.now());
        return;
      }
      if (!onScreen || isHidden()) return;
      raf = requestAnimationFrame(tick);
    };

    wakeRef.current = wake;
    wake();

    const onVisibility = () => {
      if (!isHidden()) wake();
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibility);
    }

    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver((entries) => {
        onScreen = entries.some((entry) => entry.isIntersecting);
        if (onScreen) wake();
      });
      observer.observe(canvas);
    }

    return () => {
      cancelled = true;
      wakeRef.current = () => {};
      if (raf) cancelAnimationFrame(raf);
      raf = 0;
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibility);
      }
      observer?.disconnect();
    };
  }, [diameter, dotCount, dotSize, reducedMotion]);

  // A new level or state restarts the loop after it parked itself while idle.
  useEffect(() => {
    wakeRef.current();
  }, [state, level]);

  return React.createElement('canvas', {
    ref: canvasRef,
    style: {
      width: diameter,
      height: diameter,
      display: 'block',
    } as CSSProperties,
  });
}
