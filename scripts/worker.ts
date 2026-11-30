import "./env";
/**
 * Background seat monitor. Run alongside the web app:  npm run worker
 * Polls Howdy every POLL_INTERVAL_SECONDS for every active term and sends
 * notifications the moment a tracked section changes state.
 */
import prisma from "../src/lib/prisma";
import { scanTerm } from "../src/lib/poller";
import { getActiveTermCodes, getTerms } from "../src/lib/terms";
import { smtpConfigured } from "../src/lib/email";
import { isMock } from "../src/lib/howdy";

const interval = Math.max(5, Number(process.env.POLL_INTERVAL_SECONDS || 30)) * 1000;
const once = process.argv.includes("--once");
let stopping = false;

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

async function main() {
  console.log(`[worker] starting. interval=${interval / 1000}s mock=${isMock()} smtp=${smtpConfigured() ? "configured" : "NOT configured (emails go to data/outbox)"}`);
  await getTerms(true);
  let terms = await getActiveTermCodes();
  let termsRefreshedAt = Date.now();
  console.log(`[worker] scanning terms: ${terms.join(", ") || "(none)"}`);

  while (!stopping) {
    const t0 = Date.now();
    if (Date.now() - termsRefreshedAt > 60_000) {
      terms = await getActiveTermCodes();
      termsRefreshedAt = Date.now();
    }
    await cycle(terms);
    if (once) break;
    const wait = Math.max(1000, interval - (Date.now() - t0));
    await new Promise((r) => setTimeout(r, wait));
  }
  await prisma.$disconnect();
  process.exit(0);
}

process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
