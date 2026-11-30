"use client";
import { formatTime, blocksOverlap, type TimeBlock, type Day } from "@/lib/schedule";
import { cn } from "@/lib/utils";

export const COLORS = ["#7c2d12", "#1e3a8a", "#065f46", "#6b21a8", "#9f1239", "#0e7490", "#854d0e", "#3f3f46", "#be185d", "#166534"];

export interface CalItem {
  crn: string;
  label: string;
  sub?: string;
  color: string;
  isOpen: boolean;
  blocks: TimeBlock[];
}

const DAY_NAMES: Record<Day, string> = { M: "Mon", T: "Tue", W: "Wed", R: "Thu", F: "Fri", S: "Sat", U: "Sun" };

export default function WeekCalendar({ items, compact = false, blocked = [] }: { items: CalItem[]; compact?: boolean; blocked?: TimeBlock[] }) {
  const all = items.flatMap((i) => i.blocks);
  const weekend = all.some((b) => b.day === "S" || b.day === "U");
  const days: Day[] = weekend ? ["M", "T", "W", "R", "F", "S"] : ["M", "T", "W", "R", "F"];
  const minStart = Math.min(8 * 60, ...all.map((b) => b.start));
  const maxEnd = Math.max(17 * 60, ...all.map((b) => b.end));
  const start = Math.floor(minStart / 60) * 60;
  const end = Math.ceil(maxEnd / 60) * 60;
  const pxPerMin = compact ? 0.45 : 0.9;
  const height = (end - start) * pxPerMin;
  const hours = Array.from({ length: (end - start) / 60 + 1 }, (_, i) => start + i * 60);

  const conflicted = (crn: string, b: TimeBlock) =>
    items.some((o) => o.crn !== crn && o.blocks.some((x) => blocksOverlap(x, b)));

  return (
    <div className="w-full overflow-x-auto">
      <div className="flex min-w-[520px]" style={{ height: height + 40 }}>
        <div className="relative w-12 shrink-0 pt-6 text-[10px] text-zinc-400">
          {hours.map((h) => (
            <div key={h} className="absolute right-1 -translate-y-1/2" style={{ top: 24 + (h - start) * pxPerMin }}>
              {formatTime(h).replace(":00", "")}
            </div>
          ))}
        </div>
        {days.map((d) => (
          <div key={d} className="relative flex-1 border-l border-zinc-200">
            <div className="h-6 text-center text-xs font-bold text-zinc-600">{DAY_NAMES[d]}</div>
            <div className="relative" style={{ height }}>
              {hours.map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-zinc-100" style={{ top: (h - start) * pxPerMin }} />
              ))}
              {blocked.filter((b) => b.day === d).map((b, i) => (
                <div key={`blk${i}`} className="absolute inset-x-0 bg-zinc-200/70 [background-image:repeating-linear-gradient(45deg,transparent,transparent_4px,rgba(0,0,0,.06)_4px,rgba(0,0,0,.06)_8px)]" style={{ top: (b.start - start) * pxPerMin, height: (b.end - b.start) * pxPerMin }} />
              ))}
              {items.flatMap((it) =>
                it.blocks
                  .filter((b) => b.day === d)
                  .map((b, i) => {
                    const bad = conflicted(it.crn, b);
                    return (
                      <div
                        key={it.crn + i}
                        title={`${it.label} (CRN ${it.crn}) ${b.type} ${formatTime(b.start)}–${formatTime(b.end)} ${b.location}${bad ? " — TIME CONFLICT" : ""}`}
                        className={cn("absolute inset-x-0.5 overflow-hidden rounded px-1 py-0.5 leading-tight text-white shadow-sm", compact ? "text-[9px]" : "text-[11px]", bad && "ring-2 ring-red-500 ring-offset-1", !it.isOpen && "opacity-60")}
                        style={{
                          top: (b.start - start) * pxPerMin,
                          height: Math.max(14, (b.end - b.start) * pxPerMin - 1),
                          background: it.isOpen ? it.color : `repeating-linear-gradient(45deg, ${it.color}, ${it.color} 6px, ${it.color}cc 6px, ${it.color}cc 12px)`,
                        }}
                      >
                        <div className="font-bold">{it.label}</div>
                        {!compact && <div className="opacity-90">{formatTime(b.start)}–{formatTime(b.end)}</div>}
                        {!compact && b.location && <div className="opacity-80">{b.location}</div>}
                      </div>
                    );
                  })
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
