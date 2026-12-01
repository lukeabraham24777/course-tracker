/**
 * The seat-monitor loop. Runs either standalone (scripts/worker.ts) or
 * embedded in the web server (src/instrumentation.ts, when RUN_WORKER=1).
 */
import os from "node:os";
import prisma from "./prisma";
import { scanTerm, flushTerm, syncIntervalMs } from "./poller";
import { getActiveTermCodes, getTerms } from "./terms";
import { smtpConfigured } from "./email";
import { isMock } from "./howdy";
import { rt } from "./runtime";

// Stable identity: a restarted/redeployed instance of the same service reclaims
// its own lease immediately; a genuinely different machine waits.
const HOLDER = `${process.env.WORKER_ID || process.env.RENDER_SERVICE_ID || os.hostname()}:${process.env.RUN_WORKER === "1" ? "web" : "cli"}`;

/** Take or renew the single-poller lease. Two pollers would double-email users. */
async function acquireLease(ttlMs: number): Promise<boolean> {
  const now = new Date();
  const expiresAt = new Date(now.getTime() + ttlMs);
  const { count } = await prisma.workerLease.updateMany({
    where: { id: "main", OR: [{ holder: HOLDER }, { expiresAt: { lt: now } }] },
    data: { holder: HOLDER, expiresAt },
  });
  if (count) return true;
  try {
    await prisma.workerLease.create({ data: { id: "main", holder: HOLDER, expiresAt } });
    return true;
  } catch {
    return false;
  }
}

async function cycle(terms: string[]) {
  for (const term of terms) {
    try {
      const r = await scanTerm(term);
      const evs = r.events.map((e) => `${e.type}:${e.crn}`).join(" ");
      if (r.events.length || r.flushed || r.firstScan || process.env.WORKER_VERBOSE === "1") {
        console.log(
          `[worker] ${new Date().toISOString()} term ${term}: ${r.total} sections, ${r.open} open in ${r.durationMs}ms${r.firstScan ? " (initial import)" : ""}${r.flushed ? " [synced to DB]" : ""}${evs ? ` | ${r.events.length} events: ${evs.slice(0, 300)}` : ""}`
        );
      }
    } catch (e) {
      console.error(`[worker] term ${term} failed: ${(e as Error).message}`);
    }
  }
}

// ---------------------------------------------------------------- keep-alive

/**
 * Free hosts (e.g. Render free) sleep after ~15 min without inbound traffic.
 * Ping our own public URL through the host's edge so it counts as traffic.
 * External pingers (GitHub Actions, cron-job.org) back this up in case the
 * instance is already asleep.
 */
function startKeepAlive() {
  const base = (process.env.KEEPALIVE_URL || process.env.RENDER_EXTERNAL_URL || "").replace(/\/$/, "");
  if (!base || process.env.KEEPALIVE === "0") return;
  const everyMs = Math.max(60, Number(process.env.KEEPALIVE_SECONDS || 240)) * 1000;
  let failures = 0;
  const ping = async () => {
    for (let attempt = 1; attempt <= 3; attempt++) {
      try {
        const r = await fetch(`${base}/api/health?src=self`, { cache: "no-store", signal: AbortSignal.timeout(20_000) });
        if (r.ok) {
          if (failures) console.log(`[keepalive] recovered after ${failures} failed pings`);
          failures = 0;
          return;
        }
        throw new Error(`HTTP ${r.status}`);
      } catch (e) {
        if (attempt === 3) {
          failures++;
          console.warn(`[keepalive] ping failed (${failures} in a row): ${(e as Error).message}`);
        } else await new Promise((r) => setTimeout(r, 5000 * attempt));
      }
    }
  };
  console.log(`[keepalive] pinging ${base}/api/health every ${everyMs / 1000}s`);
  setInterval(ping, everyMs).unref?.();
  setTimeout(ping, 30_000).unref?.();
}

// ---------------------------------------------------------------- loop

export async function runWorker(opts: { once?: boolean; shouldStop?: () => boolean } = {}) {
  if (rt.workerRunning) return;
  rt.workerRunning = true;
  const interval = Math.max(5, Number(process.env.POLL_INTERVAL_SECONDS || 30)) * 1000;
  const sync = syncIntervalMs();
  const ttl = sync * 3;
  const stop = opts.shouldStop ?? (() => false);
  console.log(`[worker] starting as ${HOLDER}. check every ${interval / 1000}s, DB sync every ${sync / 1000}s, mock=${isMock()}, smtp=${smtpConfigured() ? "configured" : "NOT configured (emails go to data/outbox)"}`);
  if (!opts.once) startKeepAlive();

  while (!(await acquireLease(ttl).catch(() => false))) {
    if (opts.once || stop()) return;
    console.log("[worker] another poller is active; standing by…");
    await new Promise((r) => setTimeout(r, 60_000));
  }

  await getTerms(true);
  let terms = await getActiveTermCodes();
  let lastHousekeeping = Date.now();
  console.log(`[worker] scanning terms: ${terms.join(", ") || "(none)"}`);

  const shutdown = async () => {
    for (const t of terms) await flushTerm(t).catch(() => {});
  };
  process.once("SIGTERM", () => void shutdown());

  while (!stop()) {
    const t0 = Date.now();
    try {
      // DB housekeeping only on the sync interval, so routine cycles keep the DB asleep.
      if (Date.now() - lastHousekeeping >= sync) {
        lastHousekeeping = Date.now();
        if (!(await acquireLease(ttl))) {
          console.log("[worker] lost the lease to another poller; standing by…");
          await new Promise((r) => setTimeout(r, 60_000));
          continue;
        }
        terms = await getActiveTermCodes();
      }
      await cycle(terms);
    } catch (e) {
      console.error("[worker] cycle error:", (e as Error).message);
    }
    if (opts.once) {
      await shutdown();
      break;
    }
    await new Promise((r) => setTimeout(r, Math.max(1000, interval - (Date.now() - t0))));
  }
  rt.workerRunning = false;
}
