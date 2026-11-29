import React, { useEffect, useMemo, useState } from 'react';
import { AppState } from 'react-native';
import { Canvas, Points } from '@shopify/react-native-skia';
import { useDerivedValue, useFrameCallback, useSharedValue } from 'react-native-reanimated';
import {
  ORB_BAND_COUNT,
  ORB_DEPTH_LAYERS,
  buildFibonacciSphereDots,
  buildOrbLayers,
  getOrbFlags,
  subscribeSpeechBands,
  type OrbLayer,
} from '../../engine/orbPhysics';
import type { ListeningOrbCanvasProps } from './types';

/**
 * Android/iOS renderer: one Skia canvas, one point cloud per depth bucket, all
 * 400+ dots moved on the UI thread by a Reanimated frame callback. No per-dot
 * React components, and no React re-render per frame.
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
  const dots = useMemo(() => buildFibonacciSphereDots(dotCount), [dotCount]);
  const flags = useMemo(() => getOrbFlags(state), [state]);

  const dotsSv = useSharedValue(dots);
  const flagsSv = useSharedValue(flags);
  const levelSv = useSharedValue(level);
  const bandsSv = useSharedValue<number[]>(new Array(ORB_BAND_COUNT).fill(0));
  const smoothSv = useSharedValue<number[]>(new Array(dots.length).fill(0));
  const timeSv = useSharedValue(0);
  const layersSv = useSharedValue<OrbLayer[]>([]);

  const [appActive, setAppActive] = useState(true);

  useEffect(() => {
    dotsSv.value = dots;
    smoothSv.value = new Array(dots.length).fill(0);
  }, [dots, dotsSv, smoothSv]);

  useEffect(() => {
    flagsSv.value = flags;
  }, [flags, flagsSv]);

  useEffect(() => {
    levelSv.value = level;
  }, [level, levelSv]);

  // Kotlin emits 16 FFT bands at ~15 Hz; expo-speech-recognition only a volume.
  useEffect(
    () =>
      subscribeSpeechBands((bands) => {
        bandsSv.value = bands.slice(0, ORB_BAND_COUNT);
      }),
    [bandsSv]
  );

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      setAppActive(next === 'active');
    });
    return () => sub.remove();
  }, []);

  // Draw a still sphere for idle, reduced motion and the first frame.
  useEffect(() => {
    layersSv.value = buildOrbLayers(
      dots,
      new Array(dots.length).fill(0),
      0,
      0,
      null,
      getOrbFlags('idle'),
      diameter,
      dotSize
    );
  }, [dots, diameter, dotSize, layersSv]);

  const frameCallback = useFrameCallback((info) => {
    'worklet';
    const delta = Math.min(0.05, Math.max(0, (info.timeSincePreviousFrame ?? 16) / 1000));
    timeSv.value = timeSv.value + delta;
    layersSv.value = buildOrbLayers(
      dotsSv.value,
      smoothSv.value,
      levelSv.value,
      timeSv.value,
      bandsSv.value,
      flagsSv.value,
      diameter,
      dotSize
    );
  }, false);

  useEffect(() => {
    const animate = !reducedMotion && appActive && state !== 'idle' && state !== 'error';
    frameCallback.setActive(animate);
    return () => frameCallback.setActive(false);
  }, [appActive, frameCallback, reducedMotion, state]);

  const layer0 = useDerivedValue(() => layersSv.value[0]?.points ?? []);
  const layer1 = useDerivedValue(() => layersSv.value[1]?.points ?? []);
  const layer2 = useDerivedValue(() => layersSv.value[2]?.points ?? []);
  const layer3 = useDerivedValue(() => layersSv.value[3]?.points ?? []);
  const layer4 = useDerivedValue(() => layersSv.value[4]?.points ?? []);
  const layerPoints = [layer0, layer1, layer2, layer3, layer4];

  return (
    <Canvas style={{ width: diameter, height: diameter }}>
      {layerPoints.map((points, index) => {
        const depth = (index + 0.5) / ORB_DEPTH_LAYERS;
        return (
          <Points
            key={index}
            points={points}
            mode="points"
            color={color}
            opacity={0.16 + 0.7 * depth}
            strokeWidth={Math.max(0.6, dotSize * (0.42 + 0.5 * depth) * 1.4)}
            strokeCap="round"
          />
        );
      })}
    </Canvas>
  );
}
