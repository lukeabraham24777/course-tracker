import prisma from "@/lib/prisma";
import { json, err } from "@/lib/api";

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const term = p.get("term");
  const subject = p.get("subject");
  if (!term || !subject) return err("Please specify a term and subject.");
  const rows = await prisma.section.findMany({ where: { term, subject }, select: { subject: true, course: true, title: true }, orderBy: { course: "asc" } });
  // Most common title per course number (special-topics sections differ).
  const by = new Map<string, Map<string, number>>();
  for (const r of rows) {
    const m = by.get(r.course) ?? new Map();
    m.set(r.title, (m.get(r.title) ?? 0) + 1);
    by.set(r.course, m);
  }
  return json([...by].map(([course, titles]) => ({ subject, course, title: [...titles].sort((a, b) => b[1] - a[1])[0][0], sections: [...titles.values()].reduce((a, b) => a + b, 0) })));
}
