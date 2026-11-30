import prisma from "@/lib/prisma";
import { json, err } from "@/lib/api";
import { getUserId } from "@/lib/auth";
import { fetchSectionDetails } from "@/lib/howdy";
import { ensureSection } from "@/lib/sections";

export const dynamic = "force-dynamic";

const cache = new Map<string, { at: number; data: unknown }>();

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const term = p.get("term");
  const crn = p.get("crn");
  if (!term || !crn) return err("Please specify a CRN and term");

  const section = await ensureSection(term, crn).catch(() => null);
  if (!section) return err("Section not found", 404);

  const key = `${term}:${crn}`;
  let details = cache.get(key)?.at && Date.now() - cache.get(key)!.at < 10 * 60_000 ? cache.get(key)!.data : undefined;
  let detailsError: string | null = null;
  if (details === undefined) {
    try {
      details = await fetchSectionDetails(term, crn);
      cache.set(key, { at: Date.now(), data: details });
    } catch (e) {
      details = null;
      detailsError = (e as Error).message;
    }
  }

  const uid = await getUserId();
  const [watching, events, tracked, status] = await Promise.all([
    prisma.trackedSection.count({ where: { term, crn } }),
    prisma.sectionEvent.findMany({ where: { term, crn }, orderBy: { createdAt: "desc" }, take: 50 }),
    uid ? prisma.trackedSection.findUnique({ where: { userId_term_crn: { userId: uid, term, crn } } }) : null,
    prisma.pollerStatus.findUnique({ where: { term } }),
  ]);
  return json({ section, details, detailsError, watching, events, tracked: Boolean(tracked), lastChecked: status?.lastSuccessAt ?? null });
}
