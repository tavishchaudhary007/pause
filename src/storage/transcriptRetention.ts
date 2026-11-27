import { APP_CONFIG } from '../constants/app';
import type { CallSummary, StoredTranscriptRecord } from '../types/pause';

export function buildExpiryTimestamp(from = Date.now()): number {
  return from + APP_CONFIG.TRANSCRIPT_RETENTION_MS;
}

export function purgeExpiredTranscriptRecords(
  records: StoredTranscriptRecord[],
  summaries: CallSummary[],
  now = Date.now()
): {
  validRecords: StoredTranscriptRecord[];
  updatedSummaries: CallSummary[];
  removedCount: number;
  changed: boolean;
} {
  const validRecords = records.filter((r) => r.expiresAt > now);
  const removedIds = new Set(records.filter((r) => r.expiresAt <= now).map((r) => r.callId));
  let summariesChanged = false;

  const updatedSummaries = summaries.map((s) => {
    if (!s.transcriptDeleted && (removedIds.has(s.id) || s.transcriptExpiresAt <= now)) {
      summariesChanged = true;
      return { ...s, transcriptDeleted: true };
    }
    return s;
  });

  return {
    validRecords,
    updatedSummaries,
    removedCount: removedIds.size,
    changed: removedIds.size > 0 || summariesChanged,
  };
}
