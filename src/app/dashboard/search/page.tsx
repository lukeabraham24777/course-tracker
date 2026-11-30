"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RiSearch2Line } from "react-icons/ri";
import { useDashboard } from "@/components/dashboard-context";
import { Instructors, OpenBadge, SeatText, Spinner } from "@/components/ui";
import type { SectionRow } from "@/components/types";
import { parseMeetings } from "@/lib/howdy-shared";
import { DAYS, meetsOn, parseTime, formatTime, isExam } from "@/lib/schedule";
import { cn } from "@/lib/utils";
import TrackButton from "@/components/track-button";

const PAGE = 8;

function when(json: string | null) {
  const ms = parseMeetings(json).filter((m) => !isExam(m));
  if (!ms.length) return "TBA";
  return ms.map((m) => {
    const b = parseTime(m.SSRMEET_BEGIN_TIME), e = parseTime(m.SSRMEET_END_TIME);
    return `${DAYS.filter((d) => meetsOn(m, d)).join("")} ${b !== null && e !== null ? `${formatTime(b)}–${formatTime(e)}` : ""}`;
  }).join(" · ");
}

function SearchInner() {
  const router = useRouter();
  const params = useSearchParams();
  const { terms, term: ctxTerm, setTerm } = useDashboard();
  const term = params.get("term") ?? ctxTerm ?? "";
  const [subject, setSubject] = useState(params.get("subject") ?? "");
  const [course, setCourse] = useState(params.get("course") ?? "");
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [openOnly, setOpenOnly] = useState(params.get("open") === "1");
  const [subjects, setSubjects] = useState<string[]>([]);
  const [courses, setCourses] = useState<{ course: string; title: string }[]>([]);
  const [results, setResults] = useState<SectionRow[] | undefined>();
  const [searching, setSearching] = useState(false);
  const [page, setPage] = useState(0);

  useEffect(() => {
    if (!term) return;
    fetch(`/api/data/subjects?term=${term}`).then((r) => r.json()).then(setSubjects);
  }, [term]);
  useEffect(() => {
    setCourses([]);
    if (!term || !subject) return;
    fetch(`/api/data/courses?term=${term}&subject=${subject}`).then((r) => r.json()).then(setCourses);
  }, [term, subject]);

  async function run(p = { term, subject, course, query, openOnly }) {
    if (!p.term || (!p.subject && !p.query)) return;
    setSearching(true);
    const qs = new URLSearchParams({ term: p.term, ...(p.subject && { subject: p.subject }), ...(p.course && { course: p.course }), ...(p.query && { q: p.query }), ...(p.openOnly && { open: "1" }) });
    router.replace(`/dashboard/search?${qs}`);
    const r = await fetch("/api/search", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(p) });
    setResults(await r.json());
    setPage(0);
    setSearching(false);
  }

  // Re-run a search restored from the URL (e.g. coming back from a section page).
  useEffect(() => {
    if (params.get("term") && (params.get("subject") || params.get("q"))) run();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const maxPage = results ? Math.max(0, Math.ceil(results.length / PAGE) - 1) : 0;

  return (
    <div className="flex flex-col gap-6 lg:flex-row">
      <form
        className="flex w-full shrink-0 flex-col gap-4 lg:w-72"
        onSubmit={(e) => { e.preventDefault(); run(); }}
      >
        <h3 className="text-xl font-bold">Search</h3>
        <div>
          <label className="label">Term</label>
          <select className="input" value={term} onChange={(e) => { setTerm(e.target.value); setSubject(""); setCourse(""); setResults(undefined); router.replace(`/dashboard/search?term=${e.target.value}`); }}>
            {terms.map((t) => <option key={t.code} value={t.code}>{t.desc}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Subject</label>
          <input className="input" list="subjects" placeholder="e.g. CSCE" value={subject} onChange={(e) => { setSubject(e.target.value.toUpperCase()); setCourse(""); }} />
          <datalist id="subjects">{subjects.map((s) => <option key={s} value={s} />)}</datalist>
        </div>
        <div>
          <label className="label">Course</label>
          <select className="input" value={course} onChange={(e) => setCourse(e.target.value)} disabled={!courses.length}>
            <option value="">All courses</option>
            {courses.map((c) => <option key={c.course} value={c.course}>{c.course}: {c.title}</option>)}
          </select>
        </div>
        <div>
          <label className="label">Or keyword / CRN / instructor</label>
          <input className="input" placeholder="e.g. 31042, MATH 304, Smith" value={query} onChange={(e) => setQuery(e.target.value)} />
        </div>
        <label className="flex items-center gap-2 text-sm font-medium">
          <input type="checkbox" className="accent-[#500000]" checked={openOnly} onChange={(e) => setOpenOnly(e.target.checked)} /> Only show open sections
        </label>
        <button className="btn-primary" disabled={searching || !term || (!subject && !query)}>
          {searching ? <Spinner className="text-white" /> : <RiSearch2Line />} Search
        </button>
      </form>

      <div className="flex min-w-0 flex-1 flex-col">
        {results === undefined ? (
          <div className="mt-4 text-sm lg:mt-12">Choose from the filters to begin your search!</div>
        ) : results.length === 0 ? (
          <div className="mt-4 text-sm lg:mt-12">No sections match your search.</div>
        ) : (
          <>
            <p className="mb-3 text-xs font-semibold text-zinc-500 lg:mt-10">{results.length} sections · {results.filter((r) => r.isOpen).length} open</p>
            <div className="flex flex-col gap-1.5 text-xs">
              {results.slice(page * PAGE, page * PAGE + PAGE).map((s) => (
                <div key={s.crn} className={cn("card flex flex-col gap-2 p-3 sm:flex-row sm:items-center", s.isOpen && "border-green-200")}>
                  <Link href={`/dashboard/search/sections?term=${s.term}&crn=${s.crn}&source=search`} className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="maroon-gradient bg-clip-text text-sm font-extrabold text-transparent">{s.subject} {s.course}-{s.section}</span>
                      <span className="truncate text-sm font-semibold">{s.title}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-x-4 gap-y-0.5 text-zinc-600">
                      <span>CRN <b>{s.crn}</b></span>
                      <span onClick={(e) => e.stopPropagation()}><Instructors json={s.instructorJson} /></span>
                      <span>{when(s.meetingsJson)}</span>
                      {s.creditHours && <span>{s.creditHours} hrs</span>}
                      {s.instructionType && <span>{s.instructionType}</span>}
                    </div>
                  </Link>
                  <div className="flex items-center gap-3">
                    <SeatText s={s} />
                    <OpenBadge open={s.isOpen} />
                    <TrackButton s={s} compact />
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 flex justify-between">
              <div className="self-center text-xs font-bold">Page {page + 1} of {maxPage + 1}</div>
              <div className="flex gap-2">
                <button className="btn-primary" disabled={page === 0} onClick={() => setPage(page - 1)}>Back</button>
                <button className="btn-primary" disabled={page === maxPage} onClick={() => setPage(page + 1)}>Next</button>
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

export default function Search() {
  return <Suspense><SearchInner /></Suspense>;
}
