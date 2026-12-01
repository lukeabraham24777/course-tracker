/**
 * Core of the seat monitor.
 *
 * Every cycle pulls a whole term from Howdy and diffs it against an in-memory
 * copy, so a normal cycle does not touch the database at all (this keeps a
 * serverless Postgres like Neon asleep and inside its free compute quota).
 *
 *  - A change to a section someone TRACKS is written and alerted immediately.
 *  - Every other change is batched and written every SYNC_INTERVAL_SECONDS.
 */
import prisma from "./prisma";
import { fetchTermSections, normalizeSection, lastTransport, instructorNames, type NormalizedSection } from "./howdy";
import { notifyChanges, type ChangeEvent } from "./notify";
import { rt, type KnownSection, type TermStatus } from "./runtime";

const FIELDS: (keyof NormalizedSection)[] = [
  "subject", "course", "section", "title", "creditHours", "instructorJson", "meetingsJson", "attributes",
  "instructionType", "scheduleType", "campus", "partOfTerm", "isOpen", "seatsAvailable", "seatsCapacity",
  "seatsTaken", "waitlist",
];

export const syncIntervalMs = () => Math.max(60, Number(process.env.SYNC_INTERVAL_SECONDS || 900)) * 1000;

export interface ScanResult {
  term: string;
  total: number;
  open: number;
  changed: number;
  events: ChangeEvent[];
  durationMs: number;
  firstScan: boolean;
  flushed: boolean;
}

async function loadTerm(term: string): Promise<Map<string, KnownSection>> {
  const rows = await prisma.section.findMany({ where: { term } });
  const m = new Map<string, KnownSection>();
  for (const r of rows) {
    const { firstSeenAt: _f, lastCheckedAt: _l, ...rest } = r;
    m.set(r.crn, { ...rest, inDb: true });
  }
  rt.memory.set(term, m);
  return m;
}

async function getTracked(): Promise<Set<string>> {
  if (!rt.tracked) {
    const rows = await prisma.trackedSection.findMany({ distinct: ["term", "crn"], select: { term: true, crn: true } });
    rt.tracked = new Set(rows.map((r) => `${r.term}:${r.crn}`));
  }
  return rt.tracked;
}

function toRow(s: KnownSection) {
  const { inDb: _i, ...row } = s;
  return row;
}

/** Write the given CRNs (or all dirty ones) and pending events for a term. */
async function persist(term: string, crns: Iterable<string>) {
  const mem = rt.memory.get(term);
  if (!mem) return;
  const dirty = rt.dirty.get(term) ?? new Set<string>();
  const list = [...new Set(crns)].map((c) => mem.get(c)).filter(Boolean) as KnownSection[];
  const creates = list.filter((s) => !s.inDb);
  const updates = list.filter((s) => s.inDb);
  const CHUNK = 500;
  for (let i = 0; i < creates.length; i += CHUNK) {
    await prisma.section.createMany({
      data: creates.slice(i, i + CHUNK).map((s) => ({ ...toRow(s), firstSeenAt: s.updatedAt, lastCheckedAt: s.updatedAt })),
      skipDuplicates: true,
    });
  }
  for (let i = 0; i < updates.length; i += CHUNK) {
    await prisma.$transaction(
      updates.slice(i, i + CHUNK).map((s) => {
        const { term: _t, crn: _c, ...data } = toRow(s);
        return prisma.section.update({ where: { term_crn: { term, crn: s.crn } }, data });
      })
    );
  }
  for (const s of list) {
    s.inDb = true;
    dirty.delete(s.crn);
  }
  // Events whose section row now exists.
  const ready = rt.pendingEvents.filter((e) => e.term === term && mem.get(e.crn)?.inDb);
  if (ready.length) {
    await prisma.sectionEvent.createMany({ data: ready });
    rt.pendingEvents = rt.pendingEvents.filter((e) => !ready.includes(e));
  }
}

async function writeStatus(st: TermStatus) {
  const { term, ...data } = st;
  await prisma.pollerStatus.upsert({ where: { term }, create: st, update: data });
}

/** Persist everything for a term (used on the sync interval and on shutdown). */
export async function flushTerm(term: string) {
  await persist(term, rt.dirty.get(term) ?? []);
  const st = rt.status.get(term);
  if (st) await writeStatus(st);
  rt.lastFlushAt.set(term, Date.now());
}

/** Write one section's latest in-memory state now (e.g. right after someone tracks it). */
export async function persistSectionNow(term: string, crn: string) {
  if (rt.memory.get(term)?.has(crn)) await persist(term, [crn]);
}

export async function scanTerm(term: string, opts: { notify?: boolean; forceFlush?: boolean } = {}): Promise<ScanResult> {
  const started = Date.now();
  const status: TermStatus = rt.status.get(term) ?? {
    term, lastRunAt: null, lastSuccessAt: null, lastError: null, sectionCount: 0, openCount: 0, durationMs: null, source: null,
  };
  status.lastRunAt = new Date();
  rt.status.set(term, status);

  try {
    const raw = await fetchTermSections(term);
    const fresh = new Map<string, NormalizedSection>();
    for (const r of raw) {
      const n = normalizeSection(r, term);
      if (n) fresh.set(n.crn, { ...n, term });
    }
    const detectedAt = new Date();

    const mem = rt.memory.get(term) ?? (await loadTerm(term));
    const firstScan = mem.size === 0;
    if (!firstScan && fresh.size < mem.size * 0.5) {
      throw new Error(`Suspicious response: ${fresh.size} sections vs ${mem.size} known. Skipping diff.`);
    }

    const dirty = rt.dirty.get(term) ?? new Set<string>();
    rt.dirty.set(term, dirty);
    const events: ChangeEvent[] = [];

    for (const [crn, n] of fresh) {
      const old = mem.get(crn);
      if (!old) {
        mem.set(crn, { ...n, updatedAt: detectedAt, lastOpenedAt: n.isOpen ? detectedAt : null, lastClosedAt: null, inDb: false });
        dirty.add(crn);
        continue;
      }
      const changed = FIELDS.filter((f) => old[f] !== n[f]);
      if (!changed.length) continue;
      const prevInstructor = old.instructorJson;
      Object.assign(old, n, { updatedAt: detectedAt });
      dirty.add(crn);
      if (changed.includes("isOpen")) {
        if (n.isOpen) old.lastOpenedAt = detectedAt;
        else old.lastClosedAt = detectedAt;
        events.push({ term, crn, type: n.isOpen ? "OPENED" : "CLOSED", detectedAt, section: n, detail: seatDetail(n) });
      }
      if (changed.includes("instructorJson") && prevInstructor !== null) {
        events.push({ term, crn, type: "INSTRUCTOR_CHANGED", detectedAt, section: n, detail: `${instructorNames(prevInstructor)} → ${instructorNames(n.instructorJson)}` });
      }
    }
    for (const [crn, old] of mem) {
      if (!fresh.has(crn) && old.isOpen) {
        Object.assign(old, { isOpen: false, updatedAt: detectedAt, lastClosedAt: detectedAt });
        dirty.add(crn);
        events.push({ term, crn, type: "REMOVED", detectedAt, section: { ...old }, detail: "Section no longer listed on Howdy" });
      }
    }
    rt.pendingEvents.push(...events.map((e) => ({ term, crn: e.crn, type: e.type, detail: e.detail ?? null, createdAt: e.detectedAt })));

    let openCount = 0;
    for (const s of fresh.values()) if (s.isOpen) openCount++;
    Object.assign(status, { lastSuccessAt: new Date(), lastError: null, sectionCount: fresh.size, openCount, durationMs: Date.now() - started, source: lastTransport });

    // Decide what to write.
    const due = firstScan || opts.forceFlush || Date.now() - (rt.lastFlushAt.get(term) ?? 0) >= syncIntervalMs();
    let urgent: ChangeEvent[] = [];
    if (events.length) {
      const tracked = await getTracked();
      urgent = events.filter((e) => tracked.has(`${term}:${e.crn}`));
    }
    if (due) {
      rt.tracked = null; // refresh the tracked set while the DB is awake anyway
      await flushTerm(term);
    } else if (urgent.length) {
      await persist(term, urgent.map((e) => e.crn));
      await writeStatus(status);
    }

    if (opts.notify !== false && urgent.length) await notifyChanges(urgent);

    return { term, total: fresh.size, open: openCount, changed: dirty.size, events, durationMs: Date.now() - started, firstScan, flushed: Boolean(due) };
  } catch (e) {
    status.lastError = (e as Error).message.slice(0, 500);
    // Surface errors in the DB at most once per sync interval.
    if (Date.now() - (rt.lastFlushAt.get(term) ?? 0) >= syncIntervalMs()) {
      await writeStatus(status).catch(() => {});
      rt.lastFlushAt.set(term, Date.now());
    }
    throw e;
  }
}

function seatDetail(n: NormalizedSection) {
  if (n.seatsAvailable === null) return null;
  return n.seatsCapacity !== null ? `${n.seatsAvailable}/${n.seatsCapacity} seats available` : `${n.seatsAvailable} seats available`;
}
