"use client";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { RiAddLine, RiDeleteBinLine, RiFileCopyLine, RiEyeFill, RiMagicLine, RiCloseLine, RiCheckboxCircleFill, RiErrorWarningFill, RiTimeLine, RiPencilLine } from "react-icons/ri";
import { useDashboard } from "@/components/dashboard-context";
import { CrnInput, Instructors, OpenBadge, Spinner, TermSelect } from "@/components/ui";
import WeekCalendar, { COLORS, type CalItem } from "@/components/week-calendar";
import type { SectionRow } from "@/components/types";
import { parseMeetings } from "@/lib/howdy-shared";
import { findConflicts, meetingBlocks, parseTime, type Day, type TimeBlock } from "@/lib/schedule";
import { cn } from "@/lib/utils";

interface Schedule {
  id: string;
  name: string;
  term: string;
  sections: { crn: string }[];
}

const post = (url: string, body: unknown, method = "POST") =>
  fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

function credits(list: SectionRow[]) {
  return list.reduce((a, s) => a + (parseFloat(s.creditHours ?? "0") || 0), 0);
}

function toCal(list: SectionRow[], colorOf: (s: SectionRow) => string): CalItem[] {
  return list.map((s) => ({ crn: s.crn, label: `${s.subject} ${s.course}`, color: colorOf(s), isOpen: s.isOpen, blocks: meetingBlocks(parseMeetings(s.meetingsJson)) }));
}

// ---------------------------------------------------------------- generator

interface Want { subject: string; course: string }

function Generator({ term, fixed, onSave, sectionsCache }: { term: string; fixed: string[]; onSave: (name: string, crns: string[]) => Promise<void>; sectionsCache: Map<string, SectionRow> }) {
  const [wants, setWants] = useState<Want[]>([]);
  const [subject, setSubject] = useState("");
  const [course, setCourse] = useState("");
  const [openOnly, setOpenOnly] = useState(false);
  const [keepFixed, setKeepFixed] = useState(true);
  const [earliest, setEarliest] = useState("");
  const [latest, setLatest] = useState("");
  const [daysOff, setDaysOff] = useState<Day[]>([]);
  const [results, setResults] = useState<string[][] | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [idx, setIdx] = useState(0);
  const [busy, setBusy] = useState(false);
  const [lookup, setLookup] = useState<Map<string, SectionRow>>(new Map());

  async function addWant(e: React.FormEvent) {
    e.preventDefault();
    const s = subject.trim().toUpperCase(), c = course.trim();
    if (!s || !c) return;
    if (wants.some((w) => w.subject === s && w.course === c)) return;
    const r = await post("/api/search", { term, subject: s, course: c });
    const rows: SectionRow[] = await r.json();
    if (!rows.length) return toast.error(`No sections of ${s} ${c} this term.`);
    setLookup((m) => { const n = new Map(m); rows.forEach((x) => n.set(x.crn, x)); return n; });
    setWants([...wants, { subject: s, course: c }]);
    setCourse("");
  }

  async function generate() {
    setBusy(true);
    const blocked: Omit<TimeBlock, "type" | "location">[] = [];
    const days: Day[] = ["M", "T", "W", "R", "F"];
    const e = parseTime(earliest), l = parseTime(latest);
    for (const d of days) {
      if (daysOff.includes(d)) blocked.push({ day: d, start: 0, end: 24 * 60 });
      else {
        if (e !== null) blocked.push({ day: d, start: 0, end: e });
        if (l !== null) blocked.push({ day: d, start: l, end: 24 * 60 });
      }
    }
    const r = await post("/api/schedules/generate", { term, courses: wants, fixedCrns: keepFixed ? fixed : [], openOnly, blocked, limit: 200 });
    const d = await r.json();
    setBusy(false);
    if (!r.ok) return toast.error(d.message);
    setResults(d.results);
    setMessage(d.message);
    setIdx(0);
  }

  const current = results?.[idx] ?? [];
  const all = new Map([...sectionsCache, ...lookup]);
  const curSecs = current.map((c) => all.get(c)).filter(Boolean) as SectionRow[];
  const courseKeys = [...new Set(curSecs.map((s) => `${s.subject} ${s.course}`))];
  const blockedPreview: TimeBlock[] = useMemo(() => {
    const out: TimeBlock[] = [];
    const e = parseTime(earliest), l = parseTime(latest);
    (["M", "T", "W", "R", "F"] as Day[]).forEach((d) => {
      if (daysOff.includes(d)) out.push({ day: d, start: 0, end: 1440, type: "", location: "" });
      else {
        if (e !== null) out.push({ day: d, start: 0, end: e, type: "", location: "" });
        if (l !== null) out.push({ day: d, start: l, end: 1440, type: "", location: "" });
      }
    });
    return out;
  }, [earliest, latest, daysOff]);

  return (
    <div className="card mt-6 p-4">
      <h3 className="mb-1 flex items-center gap-2 text-lg font-bold"><RiMagicLine className="text-[#500000]" /> Schedule generator</h3>
      <p className="mb-4 text-xs text-zinc-500">List the courses you want. The generator finds every combination of sections with no time conflicts. Include closed sections to plan around the seats you&apos;re waiting on.</p>
      <form onSubmit={addWant} className="flex flex-wrap items-end gap-2">
        <div><label className="label">Subject</label><input className="input w-24" placeholder="CSCE" value={subject} onChange={(e) => setSubject(e.target.value.toUpperCase())} /></div>
        <div><label className="label">Course #</label><input className="input w-24" placeholder="221" value={course} onChange={(e) => setCourse(e.target.value)} /></div>
        <button className="btn-outline"><RiAddLine /> Add course</button>
      </form>
      {wants.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-2">
          {wants.map((w) => (
            <span key={w.subject + w.course} className="inline-flex items-center gap-1 rounded-full bg-[#500000] px-3 py-1 text-xs font-semibold text-white">
              {w.subject} {w.course}
              <button onClick={() => setWants(wants.filter((x) => x !== w))} aria-label="Remove"><RiCloseLine /></button>
            </span>
          ))}
        </div>
      )}
      <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#500000]" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Open sections only</label>
        <label className="flex items-center gap-2"><input type="checkbox" className="accent-[#500000]" checked={keepFixed} onChange={(e) => setKeepFixed(e.target.checked)} /> Keep this schedule&apos;s sections ({fixed.length})</label>
        <div className="flex items-center gap-2"><span className="text-xs font-semibold text-zinc-500">No class before</span><input type="time" className="input w-28 py-1" value={earliest} onChange={(e) => setEarliest(e.target.value)} /></div>
        <div className="flex items-center gap-2"><span className="text-xs font-semibold text-zinc-500">or after</span><input type="time" className="input w-28 py-1" value={latest} onChange={(e) => setLatest(e.target.value)} /></div>
      </div>
      <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
        <span className="font-semibold text-zinc-500">Days off:</span>
        {(["M", "T", "W", "R", "F"] as Day[]).map((d) => (
          <button key={d} type="button" onClick={() => setDaysOff(daysOff.includes(d) ? daysOff.filter((x) => x !== d) : [...daysOff, d])} className={cn("h-7 w-7 rounded border font-bold", daysOff.includes(d) ? "border-[#500000] bg-[#500000] text-white" : "bg-white")}>{d}</button>
        ))}
      </div>
      <button className="btn-primary mt-4" disabled={!wants.length || busy} onClick={generate}>{busy ? <Spinner className="text-white" /> : <RiMagicLine />} Generate schedules</button>

      {results && (
        <div className="mt-6">
          {results.length === 0 ? (
            <p className="text-sm font-semibold text-red-700">{message}</p>
          ) : (
            <>
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">Option {idx + 1} of {results.length}{results.length >= 200 ? "+" : ""} · {credits(curSecs)} credit hours · {curSecs.filter((s) => !s.isOpen).length} closed</p>
                <div className="flex gap-2">
                  <button className="btn-outline" disabled={idx === 0} onClick={() => setIdx(idx - 1)}>Prev</button>
                  <button className="btn-outline" disabled={idx === results.length - 1} onClick={() => setIdx(idx + 1)}>Next</button>
                  <button className="btn-primary" onClick={() => onSave(`Generated option ${idx + 1}`, current)}>Save as schedule</button>
                </div>
              </div>
              <div className="mb-3 flex flex-wrap gap-2 text-xs">
                {curSecs.map((s) => (
                  <span key={s.crn} className="rounded border bg-white px-2 py-1">
                    <b>{s.subject} {s.course}-{s.section}</b> · {s.crn} · <span className={s.isOpen ? "text-green-700" : "text-red-600"}>{s.isOpen ? "Open" : "Closed"}</span>
                  </span>
                ))}
              </div>
              <WeekCalendar compact items={toCal(curSecs, (s) => COLORS[courseKeys.indexOf(`${s.subject} ${s.course}`) % COLORS.length])} blocked={blockedPreview} />
            </>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------- page

export default function Schedules() {
  const { term, termDesc, track, isTracked } = useDashboard();
  const [schedules, setSchedules] = useState<Schedule[] | null>(null);
  const [sections, setSections] = useState<Map<string, SectionRow>>(new Map());
  const [activeId, setActiveId] = useState<string | null>(null);
  const [renaming, setRenaming] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    if (!term) return;
    const r = await fetch(`/api/schedules?term=${term}`);
    const d = await r.json();
    setSchedules(d.schedules);
    setSections(new Map((d.sections as SectionRow[]).map((s) => [s.crn, s])));
    setActiveId((cur) => (cur && d.schedules.some((s: Schedule) => s.id === cur) ? cur : d.schedules[0]?.id ?? null));
  }, [term]);

  useEffect(() => {
    setSchedules(null);
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [load]);

  const active = schedules?.find((s) => s.id === activeId) ?? null;
  const list = (active?.sections.map((x) => sections.get(x.crn)).filter(Boolean) ?? []) as SectionRow[];
  const courseKeys = [...new Set(list.map((s) => `${s.subject} ${s.course}`))];
  const colorOf = (s: SectionRow) => COLORS[courseKeys.indexOf(`${s.subject} ${s.course}`) % COLORS.length];
  const cal = toCal(list, colorOf);
  const conflicts = findConflicts(cal);
  const conflictCrns = new Set(conflicts.flat());
  const closed = list.filter((s) => !s.isOpen);
  const untrackedClosed = closed.filter((s) => !isTracked(s.crn));

  async function create(name = `Schedule ${(schedules?.length ?? 0) + 1}`, crns: string[] = []) {
    const r = await post("/api/schedules", { term, name, crns });
    if (!r.ok) return toast.error((await r.json()).message);
    const s = await r.json();
    toast.success(`Created "${name}".`);
    await load();
    setActiveId(s.id);
  }

  async function addCrn(crn: string) {
    if (!active) return;
    setBusy(true);
    const r = await post(`/api/schedules/${active.id}/sections`, { crn });
    setBusy(false);
    if (!r.ok) return toast.error((await r.json()).message);
    await load();
  }

  async function removeCrn(crn: string) {
    if (!active) return;
    await post(`/api/schedules/${active.id}/sections`, { crn }, "DELETE");
    load();
  }

  async function trackAllClosed() {
    for (const s of untrackedClosed) await track(s.crn, s.term);
  }

  if (!term) return <p className="text-sm">No term data yet. Start the background monitor first.</p>;

  return (
    <div>
      <div className="mb-6 flex flex-col justify-between gap-3 border-b pb-4 sm:flex-row sm:items-center">
        <div>
          <h3 className="text-xl font-bold">Experimental Schedules</h3>
          <p className="text-xs text-zinc-500">Plan what-if schedules for {termDesc(term)}. Seat status updates live.</p>
        </div>
        <div className="flex items-center gap-3">
          <TermSelect />
          <button className="btn-primary" onClick={() => create()}><RiAddLine /> New schedule</button>
        </div>
      </div>

      {schedules === null ? (
        <div className="flex justify-center py-10"><Spinner /></div>
      ) : (
        <>
          {schedules.length > 0 && (
            <div className="mb-5 flex flex-wrap gap-2">
              {schedules.map((s) => (
                <button key={s.id} onClick={() => { setActiveId(s.id); setRenaming(false); }} className={cn("rounded-full border px-4 py-1.5 text-sm font-semibold", s.id === activeId ? "border-[#500000] bg-[#500000] text-white" : "bg-white hover:bg-zinc-50")}>
                  {s.name} <span className="opacity-60">({s.sections.length})</span>
                </button>
              ))}
            </div>
          )}

          {!active ? (
            <div className="py-6 text-center text-sm text-zinc-500">No experimental schedules yet. Create one, or use the generator below.</div>
          ) : (
            <div>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                {renaming ? (
                  <form
                    onSubmit={async (e) => {
                      e.preventDefault();
                      const name = new FormData(e.currentTarget).get("name");
                      await post(`/api/schedules/${active.id}`, { name }, "PATCH");
                      setRenaming(false);
                      load();
                    }}
                    className="flex gap-2"
                  >
                    <input name="name" defaultValue={active.name} className="input py-1" autoFocus maxLength={60} />
                    <button className="btn-primary py-1">Save</button>
                  </form>
                ) : (
                  <h2 className="flex items-center gap-2 text-lg font-bold">{active.name}<button onClick={() => setRenaming(true)} aria-label="Rename" className="text-zinc-400 hover:text-zinc-700"><RiPencilLine /></button></h2>
                )}
                <div className="flex gap-2">
                  <button className="btn-outline py-1.5" onClick={async () => { await post(`/api/schedules/${active.id}`, {}); toast.success("Duplicated."); load(); }}><RiFileCopyLine /> Duplicate</button>
                  <button className="btn-outline py-1.5 text-red-600" onClick={async () => { if (!confirm(`Delete "${active.name}"?`)) return; await fetch(`/api/schedules/${active.id}`, { method: "DELETE" }); setActiveId(null); load(); }}><RiDeleteBinLine /> Delete</button>
                </div>
              </div>

              <div className="mb-4 grid gap-3 sm:grid-cols-4">
                <div className="card p-3"><p className="label">Credit hours</p><p className="text-2xl font-black">{credits(list)}</p></div>
                <div className="card p-3"><p className="label">Sections</p><p className="text-2xl font-black">{list.length}</p></div>
                <div className={cn("card p-3", closed.length && "border-red-200 bg-red-50")}><p className="label">Still closed</p><p className="text-2xl font-black">{closed.length}</p></div>
                <div className={cn("card p-3", conflicts.length && "border-red-200 bg-red-50")}><p className="label">Time conflicts</p><p className="text-2xl font-black">{conflicts.length}</p></div>
              </div>

              {list.length > 0 && (
                <div className={cn("mb-4 flex flex-wrap items-center justify-between gap-3 rounded-md p-3 text-sm font-semibold", !closed.length && !conflicts.length ? "bg-green-50 text-green-800" : "bg-amber-50 text-amber-900")}>
                  <span className="flex items-center gap-2">
                    {!closed.length && !conflicts.length ? <><RiCheckboxCircleFill /> Every section is open and nothing conflicts. You can register this schedule now.</> : <><RiErrorWarningFill /> {conflicts.length ? `${conflicts.length} time conflict${conflicts.length > 1 ? "s" : ""}. ` : ""}{closed.length ? `Waiting on ${closed.length} closed section${closed.length > 1 ? "s" : ""}.` : ""}</>}
                  </span>
                  {untrackedClosed.length > 0 && <button className="btn-primary py-1.5" onClick={trackAllClosed}><RiEyeFill /> Track {untrackedClosed.length} closed section{untrackedClosed.length > 1 ? "s" : ""}</button>}
                </div>
              )}

              <div className="mb-4 flex flex-wrap items-center gap-4">
                <span className="text-sm font-semibold">Add section by CRN:</span>
                <CrnInput busy={busy} autoFocus={false} label="Add" onSubmit={addCrn} />
                <Link href="/dashboard/search" className="text-sm font-semibold underline-anim">or find sections in Search</Link>
              </div>

              {list.length > 0 && (
                <div className="mb-6 overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b text-zinc-500">
                      <tr><th className="py-2" /><th>Course</th><th>CRN</th><th>Instructor</th><th>Hrs</th><th>Status</th><th>Alerts</th><th /></tr>
                    </thead>
                    <tbody>
                      {list.map((s) => (
                        <tr key={s.crn} className={cn("border-b", conflictCrns.has(s.crn) && "bg-red-50")}>
                          <td className="py-2 pr-2"><span className="block h-3 w-3 rounded-sm" style={{ background: colorOf(s) }} /></td>
                          <td className="pr-3"><Link className="font-bold underline-anim" href={`/dashboard/search/sections?term=${s.term}&crn=${s.crn}&source=search`}>{s.subject} {s.course}-{s.section}</Link><div className="text-zinc-500">{s.title}</div>{conflictCrns.has(s.crn) && <div className="flex items-center gap-1 font-semibold text-red-600"><RiTimeLine /> Time conflict</div>}</td>
                          <td className="pr-3">{s.crn}</td>
                          <td className="pr-3"><Instructors json={s.instructorJson} /></td>
                          <td className="pr-3">{s.creditHours}</td>
                          <td className="pr-3"><OpenBadge open={s.isOpen} /></td>
                          <td className="pr-3">{isTracked(s.crn) ? <span className="font-semibold text-green-700">Tracking</span> : <button className="font-semibold text-[#500000] underline-anim" onClick={() => track(s.crn, s.term)}>Track</button>}</td>
                          <td><button onClick={() => removeCrn(s.crn)} aria-label="Remove" className="p-1 text-zinc-400 hover:text-red-600"><RiCloseLine /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}

              <WeekCalendar items={cal} />
              <p className="mt-2 text-xs text-zinc-500">Striped blocks are closed sections. Red outlines mark time conflicts. Exams aren&apos;t shown.</p>
            </div>
          )}

          <Generator term={term} fixed={active?.sections.map((s) => s.crn) ?? []} sectionsCache={sections} onSave={async (name, crns) => { await create(name, crns); }} />
        </>
      )}
    </div>
  );
}
