import prisma from "@/lib/prisma";
import { json, err } from "@/lib/api";

export async function GET(req: Request) {
  const term = new URL(req.url).searchParams.get("term");
  if (!term) return err("Please specify a term.");
  const rows = await prisma.section.findMany({ where: { term }, distinct: ["subject"], select: { subject: true }, orderBy: { subject: "asc" } });
  return json(rows.map((r) => r.subject));
}
