import { rt } from "@/lib/runtime";

export const dynamic = "force-dynamic";

/** Cheap liveness endpoint for keep-alive pingers. Never touches the database. */
export function GET() {
  const last = [...rt.status.values()].map((s) => s.lastSuccessAt?.getTime() ?? 0).sort().pop() ?? 0;
  return Response.json({ ok: true, monitor: rt.workerRunning, lastCheckSecondsAgo: last ? Math.round((Date.now() - last) / 1000) : null });
}
