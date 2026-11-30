import prisma from "@/lib/prisma";
import { json, err } from "@/lib/api";
import type { Prisma } from "@prisma/client";

export async function POST(req: Request) {
  const { term, subject, course, openOnly, query } = await req.json().catch(() => ({}));
  if (!term) return err("Please specify a term.");
  const where: Prisma.SectionWhereInput = {
    term,
    ...(subject ? { subject } : {}),
    ...(course ? { course } : {}),
    ...(openOnly ? { isOpen: true } : {}),
  };
  if (query) {
    const q = String(query).trim();
    const m = q.toUpperCase().match(/^([A-Z]{3,4})\s*(\d{3})?$/);
    if (/^\d{5}$/.test(q)) where.crn = q;
    else if (m) Object.assign(where, { subject: m[1], ...(m[2] ? { course: m[2] } : {}) });
    else where.OR = [{ title: { contains: q, mode: "insensitive" } }, { instructorJson: { contains: q, mode: "insensitive" } }];
  }
  const sections = await prisma.section.findMany({
    where,
    orderBy: [{ subject: "asc" }, { course: "asc" }, { section: "asc" }],
    take: 2000,
  });
  return json(sections);
}
