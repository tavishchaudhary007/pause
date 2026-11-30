/**
 * In-memory diagnostics for the background overlay pipeline.
 *
 * The headless task and the in-app developer panel share one JS runtime, so the panel
 * can read stage status, RMS, both transcripts and the last score while a call runs.
 * Nothing here is persisted and no transcript text is stored beyond the current call.
 */
import type { OverlayPipelineStatus } from '../engine/overlayPipeline';

type Listener = (status: OverlayPipelineStatus | null) => void;

let current: OverlayPipelineStatus | null = null;
const listeners = new Set<Listener>();

export function publishOverlayDiagnostics(status: OverlayPipelineStatus | null): void {
  current = status;
  listeners.forEach((listener) => {
    try {
      listener(current);
    } catch {
      // A panel that unmounted mid-call must not break scoring.
    }
  });
}

export function readOverlayDiagnostics(): OverlayPipelineStatus | null {
  return current;
}

export function subscribeOverlayDiagnostics(listener: Listener): () => void {
  listeners.add(listener);
  listener(current);
  return () => {
    listeners.delete(listener);
  };
}
