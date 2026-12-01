/**
 * Process-wide state shared between the embedded seat monitor and the web
 * routes (they run in the same Node process when RUN_WORKER=1, but Next.js
 * bundles them separately, so state lives on globalThis).
 */
import type { NormalizedSection } from "./howdy";

export interface KnownSection extends NormalizedSection {
  lastOpenedAt: Date | null;
  lastClosedAt: Date | null;
  updatedAt: Date;
  inDb: boolean;
}

export interface TermStatus {
  term: string;
  lastRunAt: Date | null;
  lastSuccessAt: Date | null;
  lastError: string | null;
  sectionCount: number;
  openCount: number;
  durationMs: number | null;
  source: string | null;
}

export interface PendingEvent {
  term: string;
  crn: string;
  type: string;
  detail: string | null;
  createdAt: Date;
}

interface Runtime {
  /** Latest Howdy state per term, keyed by CRN. */
  memory: Map<string, Map<string, KnownSection>>;
  /** CRNs changed in memory but not yet written to the database. */
  dirty: Map<string, Set<string>>;
  /** Status-history events not yet written. */
  pendingEvents: PendingEvent[];
  /** "term:crn" keys someone tracks. null = reload from DB on next cycle. */
  tracked: Set<string> | null;
  /** Live monitor status (no DB round-trip needed to show it). */
  status: Map<string, TermStatus>;
  lastFlushAt: Map<string, number>;
  workerRunning: boolean;
}

const g = globalThis as unknown as { __courseTrackerRuntime?: Runtime };
export const rt: Runtime = (g.__courseTrackerRuntime ??= {
  memory: new Map(),
  dirty: new Map(),
  pendingEvents: [],
  tracked: null,
  status: new Map(),
  lastFlushAt: new Map(),
  workerRunning: false,
});

/** Call after anyone tracks/untracks so the monitor reloads the tracked set. */
export function invalidateTracked() {
  rt.tracked = null;
}
