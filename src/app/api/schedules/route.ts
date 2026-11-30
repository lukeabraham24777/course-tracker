import { z } from "zod";
import prisma from "@/lib/prisma";
import { json, err, requireUser } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const term = new URL(req.url).searchParams.get("term");
  const schedules = await prisma.schedule.findMany({
    where: { userId: uid, ...(term ? { term } : {}) },
    include: { sections: { orderBy: { addedAt: "asc" } } },
    orderBy: { createdAt: "asc" },
  });
  const crns = [...new Set(schedules.flatMap((s) => s.sections.map((x) => `${s.term}:${x.crn}`)))];
  const sections = crns.length
    ? await prisma.section.findMany({ where: { OR: crns.map((k) => ({ term: k.split(":")[0], crn: k.split(":")[1] })) } })
    : [];
  return json({ schedules, sections });
}

const Body = z.object({ term: z.string().min(1), name: z.string().trim().min(1).max(60), crns: z.array(z.string().regex(/^\d{5}$/)).optional() });

export async function POST(req: Request) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return err("Please give the schedule a name and term.");
  const { term, name, crns = [] } = parsed.data;
  const existing = await prisma.section.findMany({ where: { term, crn: { in: crns } }, select: { crn: true } });
  const schedule = await prisma.schedule.create({
    data: { userId: uid, term, name, sections: { create: existing.map((s) => ({ crn: s.crn })) } },
    include: { sections: true },
  });
  return json(schedule, 201);
}
