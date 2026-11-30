"use client";
import { useEffect, useState } from "react";
import { timeAgo } from "@/lib/utils";

interface Status {
  interval: number;
  healthy: boolean;
  terms: { term: string; lastSuccessAt: string | null; lastError: string | null; sectionCount: number }[];
}

/** Shows whether the background monitor is alive. */
export default function PollerStatus({ dark = true }: { dark?: boolean }) {
  const [s, setS] = useState<Status | null>(null);
  const [, tick] = useState(0);
  useEffect(() => {
    const load = () => fetch("/api/status").then((r) => r.json()).then(setS).catch(() => {});
    load();
    const a = setInterval(load, 15_000);
    const b = setInterval(() => tick((x) => x + 1), 1000);
    return () => { clearInterval(a); clearInterval(b); };
  }, []);
  if (!s) return null;
  const last = s.terms.map((t) => t.lastSuccessAt).filter(Boolean).sort().pop() ?? null;
  const error = s.terms.find((t) => t.lastError)?.lastError;
  return (
    <div className={`rounded-md px-3 py-2 text-xs ${dark ? "bg-black/20 text-white/80" : "bg-zinc-100 text-zinc-600"}`} title={error ?? undefined}>
      <div className="flex items-center gap-2 font-semibold">
        <span className={`relative inline-flex h-2 w-2 rounded-full ${s.healthy ? "bg-green-400" : "bg-red-400"}`}>
          {s.healthy && <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-green-400 opacity-60" />}
        </span>
        {s.healthy ? "Monitoring live" : "Monitor offline"}
      </div>
      <p className="mt-0.5">Last check {timeAgo(last)} · every {s.interval}s</p>
      {!s.healthy && error && <p className="mt-1 line-clamp-2 text-red-300">{error}</p>}
    </div>
  );
}
