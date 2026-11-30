"use client";
import Link from "next/link";
import { useState } from "react";
import { RiAddLine, RiRestartLine, RiSearch2Line, RiMoreFill, RiDeleteBinFill, RiGroupFill, RiGroupLine, RiHashtag, RiTimeLine, RiExternalLinkLine } from "react-icons/ri";
import { useDashboard } from "@/components/dashboard-context";
import { CrnInput, Instructors, OpenBadge, Popover, SeatText, Spinner, TermSelect } from "@/components/ui";
import { cn, timeAgo } from "@/lib/utils";
import { parseMeetings } from "@/lib/howdy-shared";
import { DAYS, meetsOn, parseTime, formatTime, isExam } from "@/lib/schedule";
import type { Tracked } from "@/components/types";

function meetingLine(json: string | null) {
  const ms = parseMeetings(json).filter((m) => !isExam(m));
  if (!ms.length) return "TBA";
  return ms
    .map((m) => {
      const b = parseTime(m.SSRMEET_BEGIN_TIME), e = parseTime(m.SSRMEET_END_TIME);
      return `${DAYS.filter((d) => meetsOn(m, d)).join("")} ${b !== null && e !== null ? `${formatTime(b)}–${formatTime(e)}` : ""}`.trim();
    })
    .join(" · ");
}

function ClassCell({ t }: { t: Tracked }) {
  const { untrack } = useDashboard();
  const s = t.section;
  return (
    <div className={cn("card relative w-full p-4 lg:w-[calc(50%-0.5rem)]", s.isOpen && "border-green-300 bg-green-50/60")}>
      <div className="w-[calc(100%-2rem)]">
        <Link href={`/dashboard/search/sections?term=${t.term}&crn=${s.crn}&source=dashboard`} className="group mb-1 inline-block">
          <div className="text-lg font-extrabold leading-tight">
            <span className="maroon-gradient bg-clip-text text-transparent">{s.subject} {s.course}</span>
            <span className="hidden sm:inline">: </span>
            <span className="line-clamp-1 block text-sm font-semibold text-black sm:inline md:text-base">{s.title}</span>
          </div>
        </Link>
        <div className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs">
          <div className="flex items-center gap-x-2">
            {s.instructorJson ? <RiGroupFill className="h-3 w-3" /> : <RiGroupLine className="h-3 w-3" />}
            <Instructors json={s.instructorJson} source="dashboard" />
          </div>
          <div className="flex items-center gap-x-2"><RiHashtag className="h-3 w-3" />Section {s.section}</div>
          <OpenBadge open={s.isOpen} />
          <SeatText s={s} />
        </div>
        <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-zinc-500">
          <span className="flex items-center gap-1"><RiTimeLine className="h-3 w-3" />{meetingLine(s.meetingsJson)}</span>
          <span>{s.isOpen ? `Opened ${timeAgo(s.lastOpenedAt ?? s.updatedAt)}` : s.lastOpenedAt ? `Last open ${timeAgo(s.lastOpenedAt)}` : "Closed since tracking began"}</span>
        </div>
      </div>
      <div className="absolute bottom-1 right-2 text-xs font-medium opacity-30">{s.crn}</div>
      <div className="absolute right-0 top-0">
        <Popover align="right" trigger={<RiMoreFill className="m-2 h-4 w-4 cursor-pointer opacity-30 transition-opacity hover:opacity-100" />}>
          {(close) => (
            <div className="w-max text-xs font-medium">
              <button onClick={() => { close(); untrack(s.crn, t.term); }} className="flex w-full items-center gap-2 rounded p-1.5 hover:bg-zinc-50">
                <RiDeleteBinFill /> Delete Section
              </button>
              <a href="https://howdy.tamu.edu/uPortal/p/TAMU-Registration-Student-Registration.ctf1/max/render.uP" target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded p-1.5 hover:bg-zinc-50">
                <RiExternalLinkLine /> Register in Howdy
              </a>
            </div>
          )}
        </Popover>
      </div>
    </div>
  );
}

export default function Dashboard() {
  const { tracked, loading, refresh, track, busy, term, terms } = useDashboard();
  const [spinning, setSpinning] = useState(false);
  const open = tracked.filter((t) => t.section.isOpen).length;

  return (
    <>
      <div className="mb-6 flex flex-col justify-between gap-3 border-b pb-4 sm:flex-row sm:items-center">
        <div className="flex flex-col gap-2 lg:h-10 lg:flex-row lg:items-center lg:gap-x-10">
          <h3 className="text-xl font-bold">Your Courses</h3>
          <Link href="/dashboard/search" className="flex items-center gap-2 text-sm font-semibold">
            <RiSearch2Line className="h-4 w-4" /><span className="underline-anim">Search for Sections</span>
          </Link>
          <Popover trigger={<div className="flex cursor-pointer items-center gap-2 text-sm font-semibold"><RiAddLine className="h-4 w-4" /><span className="underline-anim">Add by CRN</span></div>}>
            {(close) => <CrnInput busy={busy !== null} onSubmit={async (crn) => { if (await track(crn)) close(); }} />}
          </Popover>
        </div>
        <div className="flex items-center gap-3">
          <TermSelect />
          <button
            aria-label="Refresh"
            onClick={async () => { setSpinning(true); await refresh(); setTimeout(() => setSpinning(false), 400); }}
            className={cn("h-5 w-5", spinning ? "animate-spin opacity-50" : "cursor-pointer")}
          >
            <RiRestartLine className="h-5 w-5" />
          </button>
        </div>
      </div>

      {!loading && tracked.length > 0 && (
        <div className="mb-4 flex flex-wrap gap-2 text-xs font-semibold">
          <span className="rounded-full bg-zinc-100 px-3 py-1">{tracked.length} tracked</span>
          <span className="rounded-full bg-green-100 px-3 py-1 text-green-800">{open} open</span>
          <span className="rounded-full bg-red-100 px-3 py-1 text-red-700">{tracked.length - open} closed</span>
        </div>
      )}

      <section className="flex flex-col items-start justify-between gap-4 lg:flex-row lg:flex-wrap">
        {loading ? (
          <div className="flex w-full justify-center py-10"><Spinner /></div>
        ) : !term && !terms.length ? (
          <div className="w-full py-10 text-center text-sm text-zinc-500">
            No term data yet. Start the background monitor (<code>npm run worker</code>) so it can import sections from Howdy.
          </div>
        ) : tracked.length ? (
          tracked.map((t) => <ClassCell key={t.term + t.crn} t={t} />)
        ) : (
          <div className="w-full py-10 text-center font-medium">You aren&apos;t tracking any sections at the moment.</div>
        )}
      </section>
    </>
  );
}
