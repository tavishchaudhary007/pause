/**
 * Pure math & shared audio-band buffer for the 3D Fibonacci-sphere ListeningOrb.
 * Functions marked `'worklet'` run directly on the UI thread in Reanimated/Skia
 * on native and inside requestAnimationFrame on web.
 */

import type { ListeningState } from '../types/pause';

export const ORB_DOT_COUNT = 460;
export const ORB_BAND_COUNT = 16;

export type OrbDotSpec = {
  /** Base unit vector on the unit sphere. */
  bx: number;
  by: number;
  bz: number;
  /** Latitude in [-PI/2, PI/2]; 0 = equator, +-PI/2 = poles. */
  latitude: number;
  /** Longitude in [-PI, PI]. */
  longitude: number;
  /** Per-dot random phase in [0, 2*PI). */
  phase: number;
  /** Precomputed speech band index [0..ORB_BAND_COUNT-1] mirrored from equator to poles. */
  bandIndex: number;
};

/**
 * Generates `count` evenly distributed points on a unit sphere via a Fibonacci spiral.
 */
export function buildFibonacciSphereDots(count = ORB_DOT_COUNT): OrbDotSpec[] {
  const dots: OrbDotSpec[] = [];
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));
  // Deterministic LCG so dot phases never jump across re-mounts.
  let seed = 0x517cc1b7;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 0x100000000;
  };

  for (let i = 0; i < count; i += 1) {
    const by = 1 - (i / Math.max(1, count - 1)) * 2;
    const ring = Math.sqrt(Math.max(0, 1 - by * by));
    const theta = i * goldenAngle;
    const bx = Math.cos(theta) * ring;
    const bz = Math.sin(theta) * ring;
    const latitude = Math.asin(Math.max(-1, Math.min(1, by)));
    const longitude = Math.atan2(bz, bx);
    const phase = nextRand() * Math.PI * 2;
    const normLat = Math.abs(latitude) / (Math.PI * 0.5);
    const bandIndex = Math.min(ORB_BAND_COUNT - 1, Math.floor(normLat * ORB_BAND_COUNT));

    dots.push({ bx, by, bz, latitude, longitude, phase, bandIndex });
  }
  return dots;
}

// ---------------------------------------------------------------------------
// Fast 3D Simplex Noise (worklet-safe, zero heap allocations per call)
// ---------------------------------------------------------------------------

const GRAD3 = [
  1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1, 0,
  1, 0, 1, -1, 0, 1, 1, 0, -1, -1, 0, -1,
  0, 1, 1, 0, -1, 1, 0, 1, -1, 0, -1, -1,
];

const PERM_BASE = [
  151, 160, 137, 91, 90, 15, 131, 13, 201, 95, 96, 53, 194, 233, 7, 225,
  140, 36, 103, 30, 69, 142, 8, 99, 37, 240, 21, 10, 23, 190, 6, 148,
  247, 120, 234, 75, 0, 26, 197, 62, 94, 252, 219, 203, 117, 35, 11, 32,
  57, 177, 33, 88, 237, 149, 56, 87, 174, 20, 125, 136, 171, 168, 68, 175,
  74, 165, 71, 134, 139, 48, 27, 166, 77, 146, 158, 231, 83, 111, 229, 122,
  60, 211, 133, 230, 220, 105, 92, 41, 55, 46, 245, 40, 244, 102, 143, 54,
  65, 25, 63, 161, 1, 216, 80, 73, 209, 76, 132, 187, 208, 89, 18, 169,
  200, 196, 135, 130, 116, 188, 159, 86, 164, 100, 109, 198, 173, 186, 3, 64,
  52, 217, 226, 250, 124, 123, 5, 202, 38, 147, 118, 126, 255, 82, 85, 212,
  207, 206, 59, 227, 47, 16, 58, 17, 182, 189, 28, 42, 223, 183, 170, 213,
  119, 248, 152, 2, 44, 154, 163, 70, 221, 153, 101, 155, 167, 43, 172, 9,
  129, 22, 39, 253, 19, 98, 108, 110, 79, 113, 224, 232, 178, 185, 112, 104,
  218, 246, 97, 228, 251, 34, 242, 193, 238, 210, 144, 12, 191, 179, 162, 241,
  81, 51, 145, 235, 249, 14, 239, 107, 49, 192, 214, 31, 181, 199, 106, 157,
  184, 84, 204, 176, 115, 121, 50, 45, 127, 4, 150, 254, 138, 236, 205, 93,
  222, 114, 67, 29, 24, 72, 243, 141, 128, 195, 78, 66, 215, 61, 156, 180,
];

const PERM = new Array<number>(512);
const PERM_MOD12 = new Array<number>(512);
for (let i = 0; i < 512; i += 1) {
  const v = PERM_BASE[i & 255];
  PERM[i] = v;
  PERM_MOD12[i] = v % 12;
}

const F3 = 1 / 3;
const G3 = 1 / 6;

export function simplex3D(xin: number, yin: number, zin: number): number {
  'worklet';
  let n0 = 0;
  let n1 = 0;
  let n2 = 0;
  let n3 = 0;

  const s = (xin + yin + zin) * F3;
  const i = Math.floor(xin + s);
  const j = Math.floor(yin + s);
  const k = Math.floor(zin + s);
  const t = (i + j + k) * G3;
  const X0 = i - t;
  const Y0 = j - t;
  const Z0 = k - t;
  const x0 = xin - X0;
  const y0 = yin - Y0;
  const z0 = zin - Z0;

  let i1 = 0;
  let j1 = 0;
  let k1 = 0;
  let i2 = 0;
  let j2 = 0;
  let k2 = 0;

  if (x0 >= y0) {
    if (y0 >= z0) {
      i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
    } else if (x0 >= z0) {
      i1 = 1; j1 = 0; k1 = 0; i2 = 1; j2 = 0; k2 = 1;
    } else {
      i1 = 0; j1 = 0; k1 = 1; i2 = 1; j2 = 0; k2 = 1;
    }
  } else {
    if (y0 < z0) {
      i1 = 0; j1 = 0; k1 = 1; i2 = 0; j2 = 1; k2 = 1;
    } else if (x0 < z0) {
      i1 = 0; j1 = 1; k1 = 0; i2 = 0; j2 = 1; k2 = 1;
    } else {
      i1 = 0; j1 = 1; k1 = 0; i2 = 1; j2 = 1; k2 = 0;
    }
  }

  const x1 = x0 - i1 + G3;
  const y1 = y0 - j1 + G3;
  const z1 = z0 - k1 + G3;
  const x2 = x0 - i2 + 2 * G3;
  const y2 = y0 - j2 + 2 * G3;
  const z2 = z0 - k2 + 2 * G3;
  const x3 = x0 - 1 + 3 * G3;
  const y3 = y0 - 1 + 3 * G3;
  const z3 = z0 - 1 + 3 * G3;

  const ii = i & 255;
  const jj = j & 255;
  const kk = k & 255;

  let t0 = 0.6 - x0 * x0 - y0 * y0 - z0 * z0;
  if (t0 >= 0) {
    const gi0 = PERM_MOD12[ii + PERM[jj + PERM[kk]]] * 3;
    t0 *= t0;
    n0 = t0 * t0 * (GRAD3[gi0] * x0 + GRAD3[gi0 + 1] * y0 + GRAD3[gi0 + 2] * z0);
  }

  let t1 = 0.6 - x1 * x1 - y1 * y1 - z1 * z1;
  if (t1 >= 0) {
    const gi1 = PERM_MOD12[ii + i1 + PERM[jj + j1 + PERM[kk + k1]]] * 3;
    t1 *= t1;
    n1 = t1 * t1 * (GRAD3[gi1] * x1 + GRAD3[gi1 + 1] * y1 + GRAD3[gi1 + 2] * z1);
  }

  let t2 = 0.6 - x2 * x2 - y2 * y2 - z2 * z2;
  if (t2 >= 0) {
    const gi2 = PERM_MOD12[ii + i2 + PERM[jj + j2 + PERM[kk + k2]]] * 3;
    t2 *= t2;
    n2 = t2 * t2 * (GRAD3[gi2] * x2 + GRAD3[gi2 + 1] * y2 + GRAD3[gi2 + 2] * z2);
  }

  let t3 = 0.6 - x3 * x3 - y3 * y3 - z3 * z3;
  if (t3 >= 0) {
    const gi3 = PERM_MOD12[ii + 1 + PERM[jj + 1 + PERM[kk + 1]]] * 3;
    t3 *= t3;
    n3 = t3 * t3 * (GRAD3[gi3] * x3 + GRAD3[gi3 + 1] * y3 + GRAD3[gi3 + 2] * z3);
  }

  return 32 * (n0 + n1 + n2 + n3);
}

// ---------------------------------------------------------------------------
// Speech Frequency Band Grouping (80 Hz .. 4000 Hz -> 16 bands)
// ---------------------------------------------------------------------------

export function computeSpeechBandRanges(
  sampleRate: number,
  fftSize: number,
  bandCount = ORB_BAND_COUNT
): Array<{ startBin: number; endBin: number }> {
  const hzPerBin = sampleRate / fftSize;
  const maxBin = Math.floor(fftSize / 2) - 1;
  const minHz = 80;
  const maxHz = 4000;
  const ranges: Array<{ startBin: number; endBin: number }> = [];

  for (let b = 0; b < bandCount; b += 1) {
    // Mildly logarithmic speech spacing so lower formants get good resolution.
    const f0 = minHz * Math.pow(maxHz / minHz, b / bandCount);
    const f1 = minHz * Math.pow(maxHz / minHz, (b + 1) / bandCount);
    const startBin = Math.max(1, Math.min(maxBin, Math.floor(f0 / hzPerBin)));
    const endBin = Math.max(startBin, Math.min(maxBin, Math.ceil(f1 / hzPerBin)));
    ranges.push({ startBin, endBin });
  }
  return ranges;
}

export function extractSpeechBandsFromBins(
  freqBytes: Uint8Array,
  ranges: Array<{ startBin: number; endBin: number }>,
  out: number[]
): void {
  for (let b = 0; b < ranges.length; b += 1) {
    const { startBin, endBin } = ranges[b];
    let sum = 0;
    let count = 0;
    for (let k = startBin; k <= endBin; k += 1) {
      sum += freqBytes[k] ?? 0;
      count += 1;
    }
    const raw = count > 0 ? sum / (count * 255) : 0;
    const prev = out[b] ?? 0;
    const alpha = raw > prev ? 0.35 : 0.14;
    out[b] = prev + (raw - prev) * alpha;
  }
}

// ---------------------------------------------------------------------------
// Zero-allocation shared band state (updated by audio services, read by orb)
// ---------------------------------------------------------------------------

const sharedBands = new Array<number>(ORB_BAND_COUNT).fill(0);
let sharedBandsUpdatedAt = 0;
const bandListeners = new Set<(bands: number[]) => void>();

export function publishSpeechBands(bands: ArrayLike<number>): void {
  const len = Math.min(ORB_BAND_COUNT, bands.length);
  for (let i = 0; i < len; i += 1) {
    const v = Number(bands[i]);
    sharedBands[i] = Number.isFinite(v) ? Math.max(0, Math.min(1, v)) : 0;
  }
  sharedBandsUpdatedAt = Date.now();
  for (const listener of bandListeners) {
    listener(sharedBands);
  }
}

export function clearSpeechBands(): void {
  for (let i = 0; i < ORB_BAND_COUNT; i += 1) {
    sharedBands[i] = 0;
  }
  sharedBandsUpdatedAt = 0;
  for (const listener of bandListeners) {
    listener(sharedBands);
  }
}

export function subscribeSpeechBands(listener: (bands: number[]) => void): () => void {
  bandListeners.add(listener);
  return () => {
    bandListeners.delete(listener);
  };
}

export function hasFreshSpeechBands(now = Date.now()): boolean {
  return sharedBandsUpdatedAt > 0 && now - sharedBandsUpdatedAt < 450;
}

export function getLatestSpeechBands(): number[] {
  return sharedBands;
}

// ---------------------------------------------------------------------------
// Per-dot motion: rotation, displacement, perspective and depth layering
// ---------------------------------------------------------------------------

/** One full Y rotation takes about 15 s (the brief asks for 12-20 s). */
export const ORB_TURN_SECONDS = 15;
/** Fixed X tilt so the globe reads as a sphere rather than a flat disc. */
export const ORB_TILT = 0.38;
/** Camera distance in sphere radii for the simple perspective divide. */
export const ORB_CAMERA_DISTANCE = 3.4;
/** Displacement at a fully-lit speech band, per unit of level. */
export const ORB_BAND_AMPLITUDE = 0.42;
export const ORB_NOISE_AMOUNT = 0.5;
export const ORB_NOISE_SPATIAL = 1.6;
export const ORB_NOISE_SPEED = 0.85;
export const ORB_IDLE_WOBBLE = 0.014;
export const ORB_PROCESSING_WAVE = 0.08;
/** Peaks snap out quickly and fall back softly. */
export const ORB_RISE_SMOOTHING = 0.2;
export const ORB_FALL_SMOOTHING = 0.08;
export const ORB_MAX_DISPLACEMENT = 0.6;
/** The whole sphere may grow by at most 5 percent; the dots do the moving. */
export const ORB_MAX_GLOBAL_SCALE = 1.05;
/** Depth buckets used for back-to-front drawing and per-layer alpha. */
export const ORB_DEPTH_LAYERS = 5;

export type OrbFlags = {
  /** Level and speech bands should drive the dots. */
  reactive: boolean;
  /** Slow travelling wave instead of audio (final transcript scoring). */
  processing: boolean;
  /** Dots settle to a still, grey sphere (idle, error, can't hear). */
  flat: boolean;
};

export function getOrbFlags(state: ListeningState): OrbFlags {
  if (state === 'processing') {
    return { reactive: false, processing: true, flat: false };
  }
  if (
    state === 'starting' ||
    state === 'listening' ||
    state === 'hearing'
  ) {
    return { reactive: true, processing: false, flat: false };
  }
  return { reactive: false, processing: false, flat: true };
}

export function orbYawAt(timeSeconds: number): number {
  'worklet';
  return (timeSeconds / ORB_TURN_SECONDS) * Math.PI * 2;
}

/** Simple perspective divide; z is the rotated depth in [-1, 1]. */
export function orbPerspective(z: number): number {
  'worklet';
  const denominator = ORB_CAMERA_DISTANCE - z;
  return ORB_CAMERA_DISTANCE / (denominator > 0.6 ? denominator : 0.6);
}

/** Front dots are bigger and brighter than the ones behind the sphere. */
export function orbDepthAlpha(depth: number): number {
  'worklet';
  return 0.16 + 0.7 * depth;
}

/**
 * Unique radius offset for one dot this frame.
 *
 * `level * bandEnergy * amplitude` gives the latitude-ring response,
 * `level * noise * amount` a 3D simplex field so neighbours ripple together,
 * plus a slow idle wobble so a quiet mic still looks alive. Every term is
 * worklet-safe and allocation free.
 */
export function orbTargetDisplacement(
  bx: number,
  by: number,
  bz: number,
  phase: number,
  bandIndex: number,
  level: number,
  time: number,
  bands: ArrayLike<number> | null,
  flags: OrbFlags
): number {
  'worklet';
  if (flags.flat) return 0;

  if (flags.processing) {
    const longitude = Math.atan2(bz, bx);
    const wave = Math.sin(longitude * 2 + by * 2.4 - time * 1.9);
    return ORB_PROCESSING_WAVE * (0.35 + 0.5 * (0.5 + 0.5 * wave));
  }

  if (!flags.reactive) return 0;

  const clampedLevel = level > 1 ? 1 : level < 0 ? 0 : level;
  const idle = ORB_IDLE_WOBBLE * Math.sin(time * 0.9 + phase);
  if (clampedLevel <= 0.001) return idle;

  // Android without the FFT stream reports a single volume: band = 1 and the
  // noise field carries the per-dot variation.
  const bandTerm = bands
    ? (bands[bandIndex] ?? 0) * ORB_BAND_AMPLITUDE
    : ORB_BAND_AMPLITUDE * 0.4;

  const noise = simplex3D(
    bx * ORB_NOISE_SPATIAL + phase * 0.07,
    by * ORB_NOISE_SPATIAL - phase * 0.03,
    bz * ORB_NOISE_SPATIAL + time * (ORB_NOISE_SPEED + clampedLevel * 1.4)
  );
  const noiseAmount = ORB_NOISE_AMOUNT * (0.65 + clampedLevel * 0.9);

  return idle + clampedLevel * (bandTerm + noise * noiseAmount);
}

/** Asymmetric smoothing: rise fast toward peaks, decay slowly away from them. */
export function stepOrbDisplacement(current: number, target: number): number {
  'worklet';
  const alpha = target > current ? ORB_RISE_SMOOTHING : ORB_FALL_SMOOTHING;
  return current + (target - current) * alpha;
}

export type OrbPoint = { x: number; y: number; r: number };

export type OrbLayer = {
  /** 0 at the back of the sphere, 1 at the front. */
  depth: number;
  /** Opacity for every dot in this depth bucket. */
  alpha: number;
  points: OrbPoint[];
};

/**
 * Projects every dot once and buckets it by depth, back to front. The web
 * canvas fills one path per bucket; native Skia draws one point cloud per
 * bucket, so both platforms share exactly the same motion.
 *
 * `smooth` is the mutable per-dot displacement state and is advanced here.
 */
export function buildOrbLayers(
  dots: OrbDotSpec[],
  smooth: number[],
  level: number,
  time: number,
  bands: ArrayLike<number> | null,
  flags: OrbFlags,
  diameter: number,
  dotSize: number
): OrbLayer[] {
  'worklet';
  const layers: OrbLayer[] = [];
  for (let l = 0; l < ORB_DEPTH_LAYERS; l += 1) {
    const depth = (l + 0.5) / ORB_DEPTH_LAYERS;
    layers.push({ depth, alpha: orbDepthAlpha(depth), points: [] });
  }

  const center = diameter / 2;
  const clampedLevel = level > 1 ? 1 : level < 0 ? 0 : level;
  const growth = flags.reactive ? (ORB_MAX_GLOBAL_SCALE - 1) * clampedLevel : 0;
  const radius = center * 0.88 * (1 + growth);

  const yaw = orbYawAt(time);
  const cosY = Math.cos(yaw);
  const sinY = Math.sin(yaw);
  const cosT = Math.cos(ORB_TILT);
  const sinT = Math.sin(ORB_TILT);

  for (let i = 0; i < dots.length; i += 1) {
    const dot = dots[i];

    // Spin around Y, then apply the fixed X tilt.
    const x1 = dot.bx * cosY + dot.bz * sinY;
    const z1 = dot.bz * cosY - dot.bx * sinY;
    const y2 = dot.by * cosT - z1 * sinT;
    const z2 = dot.by * sinT + z1 * cosT;

    const target = orbTargetDisplacement(
      dot.bx,
      dot.by,
      dot.bz,
      dot.phase,
      dot.bandIndex,
      clampedLevel,
      time,
      bands,
      flags
    );
    let displacement = stepOrbDisplacement(smooth[i] ?? 0, target);
    if (displacement > ORB_MAX_DISPLACEMENT) displacement = ORB_MAX_DISPLACEMENT;
    else if (displacement < -ORB_MAX_DISPLACEMENT) displacement = -ORB_MAX_DISPLACEMENT;
    smooth[i] = displacement;

    const perspective = orbPerspective(z2);
    const dotRadius = radius * (1 + displacement);
    const depth = Math.min(1, Math.max(0, (z2 + 1) * 0.5));
    let layerIndex = (depth * ORB_DEPTH_LAYERS) | 0;
    if (layerIndex < 0) layerIndex = 0;
    else if (layerIndex >= ORB_DEPTH_LAYERS) layerIndex = ORB_DEPTH_LAYERS - 1;

    layers[layerIndex].points.push({
      x: center + x1 * dotRadius * perspective,
      y: center + y2 * dotRadius * perspective,
      r: Math.max(0.35, dotSize * 0.5 * (0.42 + 0.5 * depth) * perspective),
    });
  }

  return layers;
}
