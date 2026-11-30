"use client";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { RiDoorOpenFill, RiDoorClosedFill, RiLoader4Line } from "react-icons/ri";
import { parseInstructors, type Meeting } from "@/lib/howdy-shared";
import { DAYS, meetsOn, parseTime, formatTime, isExam } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import { useDashboard } from "./dashboard-context";
import type { SectionRow } from "./types";

export function Spinner({ className = "" }: { className?: string }) {
  return <RiLoader4Line className={cn("h-5 w-5 animate-spin text-[#500000]", className)} />;
}

export function OpenBadge({ open, className = "" }: { open: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-bold", open ? "bg-green-100 text-green-800" : "bg-red-100 text-red-700", className)}>
      {open ? <RiDoorOpenFill className="h-3 w-3" /> : <RiDoorClosedFill className="h-3 w-3" />}
      {open ? "Open" : "Closed"}
    </span>
  );
}

export function SeatText({ s }: { s: Pick<SectionRow, "seatsAvailable" | "seatsCapacity"> }) {
  if (s.seatsAvailable === null) return null;
  return (
    <span>
      <b>{s.seatsAvailable}</b>
      {s.seatsCapacity !== null && <> / {s.seatsCapacity}</>} seats
    </span>
  );
}

export function Instructors({ json, source }: { json: string | null; source?: string }) {
  const list = parseInstructors(json);
  if (!list.length) return <span>Not assigned</span>;
  return (
    <span>
      {list.map((i, idx) => (
        <span key={String(i.MORE)}>
          <Link className="underline-anim" href={`/dashboard/search/instructors?id=${i.MORE}${source ? `&source=${source}` : ""}`}>
            {i.NAME.replace(/\s*\(P\)\s*$/, "")}
          </Link>
          {idx < list.length - 1 && ", "}
        </span>
      ))}
    </span>
  );
}

export function TermSelect({ className = "" }: { className?: string }) {
  const { terms, term, setTerm } = useDashboard();
  if (!terms.length) return null;
  return (
    <select aria-label="Term" className={cn("input w-auto py-1.5 font-semibold", className)} value={term ?? ""} onChange={(e) => setTerm(e.target.value)}>
      {terms.map((t) => (
        <option key={t.code} value={t.code}>{t.desc}</option>
      ))}
    </select>
  );
}

const DAY_LABEL: Record<string, string> = { M: "MON", T: "TUE", W: "WED", R: "THU", F: "FRI", S: "SAT", U: "SUN" };

/** Day boxes + time + room (like the section page schedule panel). */
export function MeetingTable({ meetings }: { meetings: Meeting[] }) {
  if (!meetings.length) return <p className="text-zinc-500">No scheduled meetings (TBA / online).</p>;
  const showWeekend = meetings.some((m) => meetsOn(m, "S") || meetsOn(m, "U"));
  const days = DAYS.filter((d) => showWeekend || (d !== "S" && d !== "U"));
  return (
    <table>
      <tbody>
        {meetings.map((m, i) => {
          const b = parseTime(m.SSRMEET_BEGIN_TIME);
          const e = parseTime(m.SSRMEET_END_TIME);
          return (
            <tr key={i} className={cn(isExam(m) && "opacity-50")}>
              <td className="py-3 pt-5">
                <div className="flex gap-x-2">
                  {days.map((d) => (
                    <div key={d} className="relative flex flex-col items-center">
                      <div className={cn("absolute -top-4 text-[0.6rem] font-bold opacity-50", meetsOn(m, d) && "text-black opacity-100")}>{DAY_LABEL[d]}</div>
                      <div className={cn("h-6 w-6 border", meetsOn(m, d) && "bg-[#492727]")} />
                    </div>
                  ))}
                </div>
              </td>
              <td className="pl-4 text-xs font-semibold">
                <p className="font-bold text-zinc-800">{m.SSRMEET_MTYP_CODE}</p>
                {b !== null && e !== null && <p>{formatTime(b)} – {formatTime(e)}</p>}
                {m.SSRMEET_BLDG_CODE && <p>{m.SSRMEET_BLDG_CODE} {m.SSRMEET_ROOM_CODE}</p>}
                {isExam(m) && m.SSRMEET_START_DATE && <p>{m.SSRMEET_START_DATE}</p>}
              </td>
            </tr>
          );
        })}
      </tbody>
    </table>
  );
}

/** Five-box CRN input like the original "Add by CRN" popover. */
export function CrnInput({ onSubmit, busy, autoFocus = true, label = "Submit" }: { onSubmit: (crn: string) => Promise<unknown> | void; busy?: boolean; autoFocus?: boolean; label?: string }) {
  const [v, setV] = useState("");
  const ref = useRef<HTMLInputElement>(null);
  useEffect(() => { if (autoFocus) ref.current?.focus(); }, [autoFocus]);
  return (
    <form
      className="flex items-center gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (v.length !== 5) return;
        await onSubmit(v);
        setV("");
      }}
    >
      <div className="relative" onClick={() => ref.current?.focus()}>
        <input
          ref={ref}
          aria-label="CRN"
          inputMode="numeric"
          autoComplete="off"
          value={v}
          onChange={(e) => setV(e.target.value.replace(/\D/g, "").slice(0, 5))}
          className="absolute inset-0 opacity-0"
        />
        <div className="flex">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className={cn("flex h-10 w-9 items-center justify-center border-y border-r text-base font-semibold first:rounded-l-md first:border-l last:rounded-r-md", i === v.length && "ring-2 ring-[#500000]/40")}>
              {v[i] ?? ""}
            </div>
          ))}
        </div>
      </div>
      <button disabled={busy || v.length !== 5} className="btn-primary w-24">{busy ? <Spinner className="text-white" /> : label}</button>
    </form>
  );
}

export function Popover({ trigger, children, align = "left" }: { trigger: React.ReactNode; children: (close: () => void) => React.ReactNode; align?: "left" | "right" }) {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, []);
  return (
    <div className="relative" ref={ref}>
      <div onClick={() => setOpen((o) => !o)}>{trigger}</div>
      {open && <div className={cn("absolute z-20 mt-2 rounded-md border bg-white p-3 shadow-lg", align === "right" ? "right-0" : "left-0")}>{children(() => setOpen(false))}</div>}
    </div>
  );
}
