import prisma from "@/lib/prisma";
import { json } from "@/lib/api";
import { rt } from "@/lib/runtime";

export const dynamic = "force-dynamic";

/** Monitor health. Served from memory when the monitor runs in this process (no DB wake-up). */
export async function GET() {
  const interval = Number(process.env.POLL_INTERVAL_SECONDS || 30);
  const terms = rt.status.size
    ? [...rt.status.values()].sort((a, b) => b.term.localeCompare(a.term))
    : await prisma.pollerStatus.findMany({ orderBy: { term: "desc" } });
  // Standalone monitors only write status on the sync interval.
  const graceMs = rt.status.size ? Math.max(interval * 4, 120) * 1000 : Number(process.env.SYNC_INTERVAL_SECONDS || 900) * 2000;
  const healthy = terms.some((r) => r.lastSuccessAt && Date.now() - new Date(r.lastSuccessAt).getTime() < graceMs);
  return json({ interval, healthy, terms });
}
