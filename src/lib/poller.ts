/**
 * Core of the seat monitor: pull a whole term from Howdy, diff it against the
 * database, record state changes and fire notifications.
 */
import prisma from "./prisma";
import { fetchTermSections, normalizeSection, lastTransport, instructorNames, type NormalizedSection } from "./howdy";
import { notifyChanges, type ChangeEvent } from "./notify";

const FIELDS: (keyof NormalizedSection)[] = [
  "subject", "course", "section", "title", "creditHours", "instructorJson", "meetingsJson", "attributes",
  "instructionType", "scheduleType", "campus", "partOfTerm", "isOpen", "seatsAvailable", "seatsCapacity",
  "seatsTaken", "waitlist",
];

export interface ScanResult {
  term: string;
  total: number;
  open: number;
  changed: number;
  events: ChangeEvent[];
  durationMs: number;
  firstScan: boolean;
}

export async function scanTerm(term: string, opts: { notify?: boolean } = {}): Promise<ScanResult> {
  const started = Date.now();
  await prisma.pollerStatus.upsert({ where: { term }, create: { term, lastRunAt: new Date() }, update: { lastRunAt: new Date() } });
  try {
    const raw = await fetchTermSections(term);
    const fresh = new Map<string, NormalizedSection>();
    for (const r of raw) {
      const n = normalizeSection(r, term);
      if (n) fresh.set(n.crn, { ...n, term });
    }
    const detectedAt = new Date();

    const existingRows = await prisma.section.findMany({ where: { term } });
    const existing = new Map(existingRows.map((r) => [r.crn, r]));
    const firstScan = existingRows.length === 0;

    // Guard against partial/empty responses wiping state or spamming "closed".
    if (!firstScan && fresh.size < existing.size * 0.5) {
      throw new Error(`Suspicious response: ${fresh.size} sections vs ${existing.size} known. Skipping diff.`);
    }

    const events: ChangeEvent[] = [];
    const creates: NormalizedSection[] = [];
    const updates: { crn: string; data: Record<string, unknown> }[] = [];

    for (const [crn, n] of fresh) {
      const old = existing.get(crn);
      if (!old) {
        creates.push(n);
        continue;
      }
      const data: Record<string, unknown> = {};
      for (const f of FIELDS) {
        if ((old as Record<string, unknown>)[f] !== n[f]) data[f] = n[f];
      }
      if (Object.keys(data).length === 0) continue;
      data.updatedAt = detectedAt;
      if ("isOpen" in data) {
        if (n.isOpen) data.lastOpenedAt = detectedAt;
        else data.lastClosedAt = detectedAt;
        events.push({ term, crn, type: n.isOpen ? "OPENED" : "CLOSED", detectedAt, section: n, detail: seatDetail(n) });
      }
      if ("instructorJson" in data && old.instructorJson !== null) {
        events.push({
          term, crn, type: "INSTRUCTOR_CHANGED", detectedAt, section: n,
          detail: `${instructorNames(old.instructorJson)} → ${instructorNames(n.instructorJson)}`,
        });
      }
      updates.push({ crn, data });
    }

    // Sections that vanished from Howdy (cancelled).
    for (const [crn, old] of existing) {
      if (!fresh.has(crn) && old.isOpen) {
        updates.push({ crn, data: { isOpen: false, updatedAt: detectedAt, lastClosedAt: detectedAt } });
        events.push({ term, crn, type: "REMOVED", detectedAt, section: { ...old, isOpen: false } as NormalizedSection, detail: "Section no longer listed on Howdy" });
      }
    }

    // Persist in chunks inside transactions (SQLite friendly).
    const CHUNK = 500;
    for (let i = 0; i < creates.length; i += CHUNK) {
      const chunk = creates.slice(i, i + CHUNK);
      await prisma.$transaction(
        chunk.map((n) =>
          prisma.section.create({
            data: { ...n, firstSeenAt: detectedAt, updatedAt: detectedAt, lastCheckedAt: detectedAt, lastOpenedAt: n.isOpen ? detectedAt : null },
          })
        )
      );
    }
    for (let i = 0; i < updates.length; i += CHUNK) {
      const chunk = updates.slice(i, i + CHUNK);
      await prisma.$transaction(chunk.map((u) => prisma.section.update({ where: { term_crn: { term, crn: u.crn } }, data: u.data })));
    }
    if (events.length) {
      await prisma.sectionEvent.createMany({
        data: events.map((e) => ({ term: e.term, crn: e.crn, type: e.type, detail: e.detail ?? null, createdAt: e.detectedAt })),
      });
    }

    const openCount = [...fresh.values()].filter((s) => s.isOpen).length;
    const durationMs = Date.now() - started;
    await prisma.pollerStatus.update({
      where: { term },
      data: { lastSuccessAt: new Date(), lastError: null, sectionCount: fresh.size, openCount, durationMs, source: lastTransport },
    });

    if (opts.notify !== false && events.length) await notifyChanges(events);

    return { term, total: fresh.size, open: openCount, changed: updates.length + creates.length, events, durationMs, firstScan };
  } catch (e) {
    await prisma.pollerStatus.update({ where: { term }, data: { lastError: (e as Error).message.slice(0, 500) } });
    throw e;
  }
}

function seatDetail(n: NormalizedSection) {
  if (n.seatsAvailable === null) return null;
  return n.seatsCapacity !== null ? `${n.seatsAvailable}/${n.seatsCapacity} seats available` : `${n.seatsAvailable} seats available`;
}
