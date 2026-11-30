import prisma from "@/lib/prisma";
import { json } from "@/lib/api";
import { getTerms, getDefaultTerm } from "@/lib/terms";

export const dynamic = "force-dynamic";

/** Terms that have section data (scanned by the poller), newest first. */
export async function GET(req: Request) {
  const all = new URL(req.url).searchParams.get("all") === "1";
  const terms = await getTerms();
  const scanned = new Set((await prisma.pollerStatus.findMany({ where: { sectionCount: { gt: 0 } } })).map((s) => s.term));
  const list = all ? terms : terms.filter((t) => scanned.has(t.code));
  return json({ terms: list, defaultTerm: await getDefaultTerm() });
}
