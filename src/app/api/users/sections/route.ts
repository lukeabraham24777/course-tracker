import prisma from "@/lib/prisma";
import { json, err, requireUser } from "@/lib/api";
import { ensureSection } from "@/lib/sections";
import { CRN_RE } from "@/lib/utils";
import { invalidateTracked } from "@/lib/runtime";
import { persistSectionNow } from "@/lib/poller";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const term = new URL(req.url).searchParams.get("term");
  const rows = await prisma.trackedSection.findMany({
    where: { userId: uid, ...(term ? { term } : {}) },
    include: { section: true },
    orderBy: { createdAt: "asc" },
  });
  return json(rows);
}

export async function POST(req: Request) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const { term, crn } = await req.json().catch(() => ({}));
  if (!term || !CRN_RE.test(String(crn ?? ""))) return err("Please specify a term and a 5-digit CRN.");
  let section;
  try {
    section = await ensureSection(String(term), String(crn));
  } catch (e) {
    return err(`Could not reach Howdy to look up this section: ${(e as Error).message}`, 502);
  }
  if (!section) return err(`Section ${crn} does not exist in this term.`, 404);
  const row = await prisma.trackedSection.upsert({
    where: { userId_term_crn: { userId: uid, term, crn } },
    create: { userId: uid, term, crn },
    update: {},
    include: { section: true },
  });
  // Tell the in-process monitor, and write the latest live state for this section.
  invalidateTracked();
  await persistSectionNow(String(term), String(crn)).catch(() => {});
  const fresh = await prisma.section.findUnique({ where: { term_crn: { term, crn } } });
  return json({ ...row, section: fresh ?? row.section }, 201);
}

export async function DELETE(req: Request) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const { term, crn } = await req.json().catch(() => ({}));
  if (!term || !crn) return err("Please specify a term and CRN.");
  await prisma.trackedSection.deleteMany({ where: { userId: uid, term, crn } });
  invalidateTracked();
  return json({ ok: true });
}
