import prisma from "@/lib/prisma";
import { json } from "@/lib/api";

export const dynamic = "force-dynamic";

export async function GET() {
  const rows = await prisma.pollerStatus.findMany({ orderBy: { term: "desc" } });
  const interval = Number(process.env.POLL_INTERVAL_SECONDS || 30);
  const healthy = rows.some((r) => r.lastSuccessAt && Date.now() - r.lastSuccessAt.getTime() < Math.max(interval * 4, 120) * 1000);
  return json({ interval, healthy, terms: rows });
}
