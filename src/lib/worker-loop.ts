/**
 * The seat-monitor loop. Runs either standalone (scripts/worker.ts) or
 * embedded in the web server (src/instrumentation.ts, when RUN_WORKER=1).
 */
import os from "node:os";
import prisma from "./prisma";
import { scanTerm } from "./poller";
import { getActiveTermCodes, getTerms } from "./terms";
import { smtpConfigured } from "./email";
import { isMock } from "./howdy";

async function cycle(terms: string[]) {
  for (const term of terms) {
    try {
      const r = await scanTerm(term);
      const evs = r.events.map((e) => `${e.type}:${e.crn}`).join(" ");
      console.log(
        `[worker] ${new Date().toISOString()} term ${term}: ${r.total} sections, ${r.open} open, ${r.changed} changed in ${r.durationMs}ms${r.firstScan ? " (initial import)" : ""}${evs ? ` | ${r.events.length} events: ${evs.slice(0, 300)}` : ""}`
      );
    } catch (e) {
      console.error(`[worker] term ${term} failed: ${(e as Error).message}`);
    }
  }
}

// Stable per machine + mode, so a restarted server reclaims its own lease immediately
// (docker-compose pins the container hostname), while a second machine waits.
const HOLDER = `${process.env.WORKER_ID || os.hostname()}:${process.env.RUN_WORKER === "1" ? "web" : "cli"}`;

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
    return false; // row exists and is held by someone else
  }
}

export async function runWorker(opts: { once?: boolean; shouldStop?: () => boolean } = {}) {
  const interval = Math.max(5, Number(process.env.POLL_INTERVAL_SECONDS || 30)) * 1000;
  const stop = opts.shouldStop ?? (() => false);
  console.log(`[worker] starting. interval=${interval / 1000}s mock=${isMock()} smtp=${smtpConfigured() ? "configured" : "NOT configured (emails go to data/outbox)"}`);

  const ttl = Math.max(interval * 4, 120_000);
  while (!(await acquireLease(ttl))) {
    if (opts.once || stop()) return;
    console.log("[worker] another poller is active; standing by…");
    await new Promise((r) => setTimeout(r, 30_000));
  }

  await getTerms(true);
  let terms = await getActiveTermCodes();
  let termsRefreshedAt = Date.now();
  console.log(`[worker] scanning terms: ${terms.join(", ") || "(none)"}`);

  while (!stop()) {
    const t0 = Date.now();
    try {
      if (!(await acquireLease(ttl))) {
        console.log("[worker] lost the lease to another poller; standing by…");
        await new Promise((r) => setTimeout(r, 30_000));
        continue;
      }
      if (Date.now() - termsRefreshedAt > 60_000) {
        terms = await getActiveTermCodes();
        termsRefreshedAt = Date.now();
      }
      await cycle(terms);
    } catch (e) {
      console.error("[worker] cycle error:", (e as Error).message);
    }
    if (opts.once) break;
    await new Promise((r) => setTimeout(r, Math.max(1000, interval - (Date.now() - t0))));
  }
}
