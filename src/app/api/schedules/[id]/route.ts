import prisma from "@/lib/prisma";
import { json, err, requireUser } from "@/lib/api";

async function own(uid: string, id: string) {
  return prisma.schedule.findFirst({ where: { id, userId: uid } });
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const { id } = await params;
  if (!(await own(uid, id))) return err("Not found", 404);
  const { name } = await req.json().catch(() => ({}));
  if (!name || String(name).trim().length > 60) return err("Invalid name");
  return json(await prisma.schedule.update({ where: { id }, data: { name: String(name).trim() } }));
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const { id } = await params;
  if (!(await own(uid, id))) return err("Not found", 404);
  await prisma.schedule.delete({ where: { id } });
  return json({ ok: true });
}

/** Duplicate a schedule. */
export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const { id } = await params;
  const s = await prisma.schedule.findFirst({ where: { id, userId: uid }, include: { sections: true } });
  if (!s) return err("Not found", 404);
  const copy = await prisma.schedule.create({
    data: { userId: uid, term: s.term, name: `${s.name} (copy)`.slice(0, 60), sections: { create: s.sections.map((x) => ({ crn: x.crn })) } },
  });
  return json(copy, 201);
}
