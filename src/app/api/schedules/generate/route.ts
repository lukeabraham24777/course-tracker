import { z } from "zod";
import prisma from "@/lib/prisma";
import { json, err, requireUser } from "@/lib/api";
import { parseMeetings } from "@/lib/howdy";
import { generateSchedules, meetingBlocks, type SchedItem, type TimeBlock } from "@/lib/schedule";

const Body = z.object({
  term: z.string(),
  courses: z.array(z.object({ subject: z.string(), course: z.string(), crns: z.array(z.string()).optional() })).min(1).max(10),
  fixedCrns: z.array(z.string()).default([]),
  openOnly: z.boolean().default(false),
  blocked: z.array(z.object({ day: z.enum(["M", "T", "W", "R", "F", "S", "U"]), start: z.number(), end: z.number() })).default([]),
  limit: z.number().min(1).max(500).default(100),
});

export async function POST(req: Request) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return err("Pick between 1 and 10 courses.");
  const { term, courses, fixedCrns, openOnly, blocked, limit } = parsed.data;

  const toItem = (s: { crn: string; meetingsJson: string | null }): SchedItem => ({ crn: s.crn, blocks: meetingBlocks(parseMeetings(s.meetingsJson)) });
  const groups: SchedItem[][] = [];
  const empty: string[] = [];
  for (const c of courses) {
    const rows = await prisma.section.findMany({
      where: { term, subject: c.subject, course: c.course, ...(openOnly ? { isOpen: true } : {}), ...(c.crns?.length ? { crn: { in: c.crns } } : {}) },
    });
    if (!rows.length) empty.push(`${c.subject} ${c.course}`);
    groups.push(rows.map(toItem));
  }
  if (empty.length) return json({ results: [], message: `No ${openOnly ? "open " : ""}sections for ${empty.join(", ")}.` });
  const fixed = (await prisma.section.findMany({ where: { term, crn: { in: fixedCrns } } })).map(toItem);
  const results = generateSchedules({
    groups,
    fixed,
    blocked: blocked.map((b) => ({ ...b, type: "Blocked", location: "" }) as TimeBlock),
    limit,
  });
  return json({ results: results.map((r) => [...fixedCrns, ...r]), message: results.length ? null : "No conflict-free combination exists with these constraints." });
}
