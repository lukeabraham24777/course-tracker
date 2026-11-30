import prisma from "./prisma";
import { fetchTerms } from "./howdy";

export interface TermInfo {
  code: string;
  desc: string;
  startDate: string | null;
  endDate: string | null;
}

/** Refresh the Term table from Howdy (at most every 6h) and return it. */
export async function getTerms(force = false): Promise<TermInfo[]> {
  const newest = await prisma.term.findFirst({ orderBy: { updatedAt: "desc" } });
  const stale = !newest || Date.now() - newest.updatedAt.getTime() > 6 * 3600_000;
  if (force || stale) {
    try {
      const raw = await fetchTerms();
      for (const t of raw) {
        const data = {
          desc: t.STVTERM_DESC,
          startDate: t.STVTERM_START_DATE ? new Date(t.STVTERM_START_DATE) : null,
          endDate: t.STVTERM_END_DATE ? new Date(t.STVTERM_END_DATE) : null,
        };
        await prisma.term.upsert({ where: { code: t.STVTERM_CODE }, create: { code: t.STVTERM_CODE, ...data }, update: data });
      }
    } catch (e) {
      console.warn("[terms] refresh failed:", (e as Error).message);
    }
  }
  const rows = await prisma.term.findMany({ orderBy: { code: "desc" } });
  return rows.map((r) => ({
    code: r.code,
    desc: r.desc,
    startDate: r.startDate?.toISOString() ?? null,
    endDate: r.endDate?.toISOString() ?? null,
  }));
}

/**
 * Terms the poller should scan: SCAN_TERMS if set, otherwise College Station
 * terms that haven't ended and start within ~8 months, plus any term that
 * has tracked sections or schedules.
 */
export async function getActiveTermCodes(): Promise<string[]> {
  const set = new Set<string>();
  const env = (process.env.SCAN_TERMS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  env.forEach((t) => set.add(t));
  if (!env.length) {
    const terms = await getTerms();
    const now = Date.now();
    for (const t of terms) {
      if (!/college station/i.test(t.desc)) continue;
      const end = t.endDate ? new Date(t.endDate).getTime() : null;
      const start = t.startDate ? new Date(t.startDate).getTime() : null;
      if (end !== null && end < now) continue;
      if (start !== null && start > now + 240 * 86400_000) continue;
      set.add(t.code);
    }
  }
  const tracked = await prisma.trackedSection.findMany({ distinct: ["term"], select: { term: true } });
  tracked.forEach((t) => set.add(t.term));
  const sched = await prisma.schedule.findMany({ distinct: ["term"], select: { term: true } });
  sched.forEach((t) => set.add(t.term));
  return [...set].sort().reverse();
}

/** Default term for the UI: the newest term that has scanned sections. */
export async function getDefaultTerm(): Promise<string | null> {
  const env = (process.env.SCAN_TERMS ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const statuses = await prisma.pollerStatus.findMany({ where: { sectionCount: { gt: 0 } }, orderBy: { term: "desc" } });
  const cs = await prisma.term.findMany({ where: { code: { in: statuses.map((s) => s.term) } } });
  const preferred = cs.filter((t) => /college station/i.test(t.desc)).map((t) => t.code).sort().reverse();
  return preferred[0] ?? statuses[0]?.term ?? env[0] ?? null;
}
