"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { RiDoorClosedFill, RiDoorOpenFill, RiHome3Line, RiPencilFill, RiSearch2Line, RiSpyFill, RiTimeFill, RiUserFill, RiUserStarFill, RiCalendarScheduleLine, RiPulseLine, RiGroup2Fill } from "react-icons/ri";
import { MeetingTable, Spinner } from "@/components/ui";
import TrackButton from "@/components/track-button";
import { useDashboard } from "@/components/dashboard-context";
import { parseInstructors, parseMeetings } from "@/lib/howdy-shared";
import { timeAgo } from "@/lib/utils";
import type { SectionRow } from "@/components/types";

interface Details {
  COURSE_TITLE?: string;
  COURSE_DESCRIPTION?: string;
  SECTION_NOTES?: string | null;
  INSTRUCTIONAL_METHOD?: string;
  SCHEDULE_TYPE_DESC?: string;
  HRS_LOW?: number;
  HRS_HIGH?: number | null;
  SWV_CLASS_SEARCH_INSTRCTR_JSON?: string;
  SWV_CLASS_SEARCH_JSON_CLOB?: string;
  ATTRIBUTES?: { SSRATTR_ATTR_CODE: string; STVATTR_DESC: string }[];
}
interface Data {
  section: SectionRow;
  details: Details | null;
  detailsError: string | null;
  watching: number;
  events: { id: number; type: string; detail: string | null; createdAt: string }[];
  lastChecked: string | null;
}

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <h2 className="border-b text-lg font-semibold text-black">{title}</h2>
      <div className="py-4">{children}</div>
    </div>
  );
}

const EVENT_LABEL: Record<string, string> = { OPENED: "Opened", CLOSED: "Closed", INSTRUCTOR_CHANGED: "Instructor changed", REMOVED: "Removed from Howdy" };

function AddToSchedule({ term, crn }: { term: string; crn: string }) {
  const [schedules, setSchedules] = useState<{ id: string; name: string; sections: { crn: string }[] }[]>([]);
  const [sel, setSel] = useState("");
  useEffect(() => {
    fetch(`/api/schedules?term=${term}`).then((r) => r.json()).then((d) => setSchedules(d.schedules ?? []));
  }, [term]);
  async function add() {
    const id = sel;
    if (sel === "__new") {
      const r = await fetch("/api/schedules", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ term, name: `Schedule ${schedules.length + 1}`, crns: [crn] }) });
      if (r.ok) toast.success("Created a new experimental schedule with this section.");
      return;
    }
    if (!id) return;
    const r = await fetch(`/api/schedules/${id}/sections`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ crn }) });
    if (r.ok) toast.success(`Added to ${schedules.find((s) => s.id === id)?.name}.`);
    else toast.error((await r.json()).message);
  }
  return (
    <div className="card flex flex-col gap-2 p-4">
      <p className="flex items-center gap-2 text-sm font-semibold"><RiCalendarScheduleLine /> Add to experimental schedule</p>
      <div className="flex gap-2">
        <select className="input py-1.5" value={sel} onChange={(e) => setSel(e.target.value)}>
          <option value="">Choose a schedule…</option>
          {schedules.map((s) => <option key={s.id} value={s.id} disabled={s.sections.some((x) => x.crn === crn)}>{s.name}{s.sections.some((x) => x.crn === crn) ? " (added)" : ""}</option>)}
          <option value="__new">+ New schedule</option>
        </select>
        <button className="btn-outline" disabled={!sel} onClick={add}>Add</button>
      </div>
    </div>
  );
}

function SectionPage() {
  const params = useSearchParams();
  const router = useRouter();
  const term = params.get("term");
  const crn = params.get("crn");
  const source = params.get("source");
  const { termDesc } = useDashboard();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    if (!term || !crn) return router.push("/dashboard/search");
    const load = () =>
      fetch(`/api/data/sections?term=${term}&crn=${crn}`).then(async (r) => {
        if (!r.ok) return setError(true);
        setData(await r.json());
      });
    load();
    const id = setInterval(load, 30_000);
    return () => clearInterval(id);
  }, [term, crn, router]);

  const back =
    source === "dashboard" ? (
      <Link href="/dashboard" className="group mb-4 inline-flex items-center gap-2 font-bold"><RiHome3Line /> Back to Dashboard</Link>
    ) : (
      <button onClick={() => router.back()} className="mb-4 inline-flex items-center gap-2 font-bold hover:underline"><RiSearch2Line /> Back to Search</button>
    );

  if (error) return <div>{back}<p>Section {crn} was not found in {termDesc(term ?? "")}.</p></div>;
  if (!data) return <div className="flex justify-center py-10"><Spinner /></div>;

  const { section: s, details: d } = data;
  const instructors = parseInstructors(d?.SWV_CLASS_SEARCH_INSTRCTR_JSON ?? s.instructorJson);
  const meetings = parseMeetings(d?.SWV_CLASS_SEARCH_JSON_CLOB ?? s.meetingsJson);
  const hrsLow = d?.HRS_LOW ?? s.creditHours;
  const hrsHigh = d?.HRS_HIGH;

  return (
    <div className="flex h-full flex-col gap-4 text-sm lg:grid lg:grid-cols-[5fr_2fr] xl:grid-cols-[9fr_4fr]">
      <div>
        {back}
        <div className="border-b pb-3">
          <p className="text-xs font-bold uppercase tracking-wider text-zinc-500">{s.subject} {s.course}-{s.section} · CRN {s.crn} · {termDesc(s.term)}</p>
          <div className="maroon-gradient inline-block bg-clip-text text-2xl font-black tracking-wide text-transparent">{d?.COURSE_TITLE || s.title}</div>
        </div>
        <div className="flex flex-col gap-y-2 text-zinc-600">
          <p className="py-4">{d?.COURSE_DESCRIPTION ?? (data.detailsError ? "Course description unavailable (Howdy could not be reached)." : "")}</p>
          <Panel title="Schedule"><MeetingTable meetings={meetings} /></Panel>
          {(d?.ATTRIBUTES?.length ?? 0) > 0 && (
            <Panel title="Attributes">
              <div className="-mt-2 flex flex-wrap gap-2">
                {d!.ATTRIBUTES!.map((a) => <span key={a.SSRATTR_ATTR_CODE} className="rounded-full bg-red-950 px-2.5 py-0.5 text-xs font-semibold text-white">{a.STVATTR_DESC}</span>)}
              </div>
            </Panel>
          )}
          {d?.SECTION_NOTES && <Panel title="Notes"><p className="whitespace-pre-line">{d.SECTION_NOTES}</p></Panel>}
          <Panel title="Status history">
            {data.events.length ? (
              <ol className="space-y-1.5">
                {data.events.map((e) => (
                  <li key={e.id} className="flex flex-wrap items-center gap-2">
                    <span className={`h-2 w-2 rounded-full ${e.type === "OPENED" ? "bg-green-500" : e.type === "CLOSED" ? "bg-red-500" : "bg-zinc-400"}`} />
                    <b className="text-zinc-800">{EVENT_LABEL[e.type] ?? e.type}</b>
                    <span>{new Date(e.createdAt).toLocaleString()}</span>
                    {e.detail && <span className="text-zinc-500">({e.detail})</span>}
                  </li>
                ))}
              </ol>
            ) : (
              <p>No status changes recorded since monitoring began.</p>
            )}
          </Panel>
        </div>
      </div>

      <div className="flex h-full flex-col gap-y-2">
        <div className="card flex flex-col gap-y-2 p-6">
          <div className="border-b border-b-neutral-300 pb-2">
            {instructors.length ? instructors.map((i) => (
              <div key={String(i.MORE)} className="flex items-center gap-x-4">
                {i.NAME.endsWith("(P)") ? <RiUserStarFill className="h-4 w-4" /> : <RiUserFill className="h-4 w-4" />}
                <Link className="underline-anim" href={`/dashboard/search/instructors?id=${i.MORE}`}>{i.NAME}</Link>
              </div>
            )) : <div className="flex items-center gap-x-4"><RiUserFill className="h-4 w-4" /><p>Not assigned</p></div>}
          </div>
          <div className="flex items-center gap-x-4 border-b border-b-neutral-300 pb-2">
            {s.isOpen ? <><RiDoorOpenFill className="h-4 w-4 text-green-700" /><p className="font-semibold text-green-700">Open</p></> : <><RiDoorClosedFill className="h-4 w-4 text-red-500" /><p className="text-red-500">Closed</p></>}
          </div>
          {s.seatsAvailable !== null && (
            <div className="flex items-center gap-x-4 border-b border-b-neutral-300 pb-2">
              <RiGroup2Fill className="h-4 w-4" />
              <p><span className="text-base font-semibold">{s.seatsAvailable}</span> seats available{s.seatsCapacity !== null && <> of {s.seatsCapacity}</>}{s.waitlist ? `, ${s.waitlist} waitlisted` : ""}</p>
            </div>
          )}
          <div className="flex items-center gap-x-4 border-b border-b-neutral-300 pb-2">
            <RiTimeFill className="h-4 w-4" />
            <p><span className="text-base font-semibold">{hrsLow}</span>{hrsHigh ? <span className="text-base font-semibold"> - {hrsHigh}</span> : null} credit hour{String(hrsLow) !== "1" || hrsHigh ? "s" : ""}</p>
          </div>
          <div className="flex items-center gap-x-4 border-b border-b-neutral-300 pb-2">
            <RiPencilFill className="h-4 w-4" /><p>{d?.INSTRUCTIONAL_METHOD || s.instructionType || "Unknown"}</p>
          </div>
          <div className="flex items-center gap-x-4 border-b border-b-neutral-300 pb-2">
            <RiSpyFill className="h-4 w-4" /><p><span className="text-base font-semibold">{data.watching}</span> student{data.watching !== 1 && "s"} watching</p>
          </div>
          <div className="flex items-center gap-x-4 text-xs text-zinc-500">
            <RiPulseLine className="h-4 w-4" /><p>Status checked {timeAgo(data.lastChecked)}</p>
          </div>
        </div>
        <TrackButton s={s} />
        <AddToSchedule term={s.term} crn={s.crn} />
      </div>
    </div>
  );
}

export default function Page() {
  return <Suspense><SectionPage /></Suspense>;
}
