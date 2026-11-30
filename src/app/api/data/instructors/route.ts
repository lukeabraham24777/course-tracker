import prisma from "@/lib/prisma";
import { json, err } from "@/lib/api";
import { parseInstructors } from "@/lib/howdy";

export async function GET(req: Request) {
  const p = new URL(req.url).searchParams;
  const id = p.get("id");
  const term = p.get("term");
  if (!id || !/^\d+$/.test(id)) return err("Please specify an instructor id");
  const rows = await prisma.section.findMany({
    where: { ...(term ? { term } : {}), instructorJson: { contains: id } },
    orderBy: [{ term: "desc" }, { subject: "asc" }, { course: "asc" }, { section: "asc" }],
  });
  // Exact match (avoid prefix collisions like 1234 vs 12345).
  const sections = rows.filter((r) => parseInstructors(r.instructorJson).some((i) => String(i.MORE) === id));
  const name = sections.length ? parseInstructors(sections[0].instructorJson).find((i) => String(i.MORE) === id)?.NAME.replace(/\s*\(P\)$/, "") : null;
  return json({ id, name, sections });
}
