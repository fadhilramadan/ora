export type SyncStatus = 'syncing' | 'synchronized' | 'fallback';

export interface TimeApiResponse {
  unix_ms: number;
  utc: string;
  sync_status: string;
}

export interface SyncSample {
  /** Estimated server UTC timestamp at client's anchor monotonic time */
  serverUnixMs: number;
  /** Client monotonic timestamp (`performance.now()`) captured on arrival */
  anchorPerfMs: number;
  /** Measured network round-trip latency in ms */
  rttMs: number;
  /** Estimated difference (server - client Date.now()) in ms */
  offsetMs: number;
  /** Client wall-clock time when synced */
  syncedAtClientMs: number;
}

/**
 * Computes SNTP-style midpoint offset estimate from a single HTTP round trip:
 *   t0: client perf/wall before fetch
 *   serverUnixMs: server UTC epoch timestamp inside /api/time response
 *   t1: client perf/wall after fetch completes
 */
export function calculateSyncSample(
  requestPerfMs: number,
  responsePerfMs: number,
  requestClientWallMs: number,
  responseClientWallMs: number,
  serverUnixMs: number
): SyncSample {
  const rttMs = Math.max(0, responsePerfMs - requestPerfMs);
  const oneWayDelayMs = rttMs / 2;
  const estimatedClientMidpointWallMs = requestClientWallMs + (responseClientWallMs - requestClientWallMs) / 2;
  const estimatedServerAtArrivalMs = serverUnixMs + oneWayDelayMs;
  const offsetMs = Math.round(estimatedServerAtArrivalMs - (estimatedClientMidpointWallMs + oneWayDelayMs));

  return {
    serverUnixMs: estimatedServerAtArrivalMs,
    anchorPerfMs: responsePerfMs,
    rttMs: Math.round(rttMs),
    offsetMs,
    syncedAtClientMs: responseClientWallMs,
  };
}

/**
 * Projects current UTC epoch ms using a monotonic clock delta since the last
 * synchronization anchor, falling back cleanly to `Date.now()` if unsynced.
 */
export function getSynchronizedNowMs(
  sample: SyncSample | null,
  currentPerfMs: number,
  fallbackClientWallMs: number
): number {
  if (!sample) return fallbackClientWallMs;
  const elapsedMs = Math.max(0, currentPerfMs - sample.anchorPerfMs);
  return sample.serverUnixMs + elapsedMs;
}

/**
 * Validates that a parsed JSON payload matches the `/api/time` contract.
 */
export function parseTimeApiResponse(payload: unknown): TimeApiResponse | null {
  if (!payload || typeof payload !== 'object') return null;
  const record = payload as Record<string, unknown>;
  if (typeof record.unix_ms !== 'number' || !Number.isFinite(record.unix_ms)) {
    return null;
  }
  if (typeof record.utc !== 'string') return null;
  const syncStatus = typeof record.sync_status === 'string' ? record.sync_status : 'synchronized';

  return {
    unix_ms: record.unix_ms,
    utc: record.utc,
    sync_status: syncStatus,
  };
}

export function formatOffsetMs(offsetMs: number): string {
  const rounded = Math.round(offsetMs);
  if (rounded === 0) return '0 ms';
  const sign = rounded > 0 ? '+' : '−';
  return `${sign}${Math.abs(rounded)} ms`;
}
