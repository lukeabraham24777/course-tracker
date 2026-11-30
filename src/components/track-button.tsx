"use client";
import { RiEyeFill, RiEyeCloseFill } from "react-icons/ri";
import { useDashboard } from "./dashboard-context";
import { Spinner } from "./ui";
import type { SectionRow } from "./types";
import { cn } from "@/lib/utils";

export default function TrackButton({ s, compact = false }: { s: SectionRow; compact?: boolean }) {
  const { isTracked, track, untrack, busy, term } = useDashboard();
  const tracked = isTracked(s.crn) && term === s.term;
  const working = busy === s.crn;
  return (
    <button
      onClick={() => (tracked ? untrack(s.crn, s.term) : track(s.crn, s.term))}
      disabled={working}
      className={cn(compact ? "btn px-2.5 py-1.5 text-xs" : "btn px-6", tracked ? "bg-red-600 text-white hover:bg-red-700" : "bg-[#500000] text-white hover:bg-[#6b1010]")}
      title={tracked ? "Untrack section" : "Track section"}
    >
      {working ? <Spinner className="h-4 w-4 text-white" /> : tracked ? <RiEyeCloseFill className="h-4 w-4" /> : <RiEyeFill className="h-4 w-4" />}
      {compact ? (tracked ? "Untrack" : "Track") : tracked ? "Untrack Section" : "Track Section"}
    </button>
  );
}

