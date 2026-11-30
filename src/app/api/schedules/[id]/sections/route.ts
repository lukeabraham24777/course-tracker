import prisma from "@/lib/prisma";
import { json, err, requireUser } from "@/lib/api";
import { ensureSection } from "@/lib/sections";
import { CRN_RE } from "@/lib/utils";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const { id } = await params;
  const sch = await prisma.schedule.findFirst({ where: { id, userId: uid } });
  if (!sch) return err("Not found", 404);
  const { crn } = await req.json().catch(() => ({}));
  if (!CRN_RE.test(String(crn ?? ""))) return err("Enter a 5-digit CRN.");
  const section = await ensureSection(sch.term, crn).catch(() => null);
  if (!section) return err(`Section ${crn} does not exist in this term.`, 404);
  await prisma.scheduleSection.upsert({ where: { scheduleId_crn: { scheduleId: id, crn } }, create: { scheduleId: id, crn }, update: {} });
  await prisma.schedule.update({ where: { id }, data: { updatedAt: new Date() } });
  return json({ ok: true, section }, 201);
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const { id } = await params;
  if (!(await prisma.schedule.findFirst({ where: { id, userId: uid } }))) return err("Not found", 404);
  const { crn } = await req.json().catch(() => ({}));
  await prisma.scheduleSection.deleteMany({ where: { scheduleId: id, crn: String(crn) } });
  return json({ ok: true });
}
