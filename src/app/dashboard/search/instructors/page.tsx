"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { RiArrowLeftLine, RiUserStarFill } from "react-icons/ri";
import { OpenBadge, Spinner } from "@/components/ui";
import TrackButton from "@/components/track-button";
import { useDashboard } from "@/components/dashboard-context";
import type { SectionRow } from "@/components/types";

function Inner() {
  const id = useSearchParams().get("id");
  const router = useRouter();
  const { termDesc } = useDashboard();
  const [data, setData] = useState<{ name: string | null; sections: SectionRow[] } | null>(null);
  useEffect(() => {
    if (id) fetch(`/api/data/instructors?id=${id}`).then((r) => r.json()).then(setData);
  }, [id]);
  if (!data) return <div className="flex justify-center py-10"><Spinner /></div>;
  const byTerm = data.sections.reduce<Record<string, SectionRow[]>>((a, s) => ((a[s.term] ??= []).push(s), a), {});
  return (
    <div className="text-sm">
      <button onClick={() => router.back()} className="mb-4 inline-flex items-center gap-2 font-bold hover:underline"><RiArrowLeftLine /> Back</button>
      <div className="mb-6 flex items-center gap-3 border-b pb-3">
        <RiUserStarFill className="h-7 w-7 text-[#500000]" />
        <h1 className="maroon-gradient bg-clip-text text-2xl font-black text-transparent">{data.name ?? "Unknown instructor"}</h1>
      </div>
      {Object.keys(byTerm).length === 0 && <p>No sections found for this instructor.</p>}
      {Object.entries(byTerm).map(([term, list]) => (
        <div key={term} className="mb-6">
          <h2 className="mb-2 border-b text-lg font-semibold">{termDesc(term)} <span className="text-sm font-normal text-zinc-500">({list.length} sections)</span></h2>
          <div className="flex flex-col gap-1.5">
            {list.map((s) => (
              <div key={s.crn} className="card flex flex-wrap items-center gap-3 p-3 text-xs">
                <Link href={`/dashboard/search/sections?term=${s.term}&crn=${s.crn}&source=search`} className="min-w-0 flex-1">
                  <span className="maroon-gradient bg-clip-text text-sm font-extrabold text-transparent">{s.subject} {s.course}-{s.section}</span>{" "}
                  <span className="font-semibold">{s.title}</span> <span className="text-zinc-500">· CRN {s.crn}</span>
                </Link>
                <OpenBadge open={s.isOpen} />
                <TrackButton s={s} compact />
              </div>
            ))}
          </div>
        </div>
      ))}
    </div>
  );
}

export default function Page() {
  return <Suspense><Inner /></Suspense>;
}
