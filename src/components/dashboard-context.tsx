"use client";
import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { toast } from "sonner";
import type { TermInfo, Tracked } from "./types";

interface Ctx {
  terms: TermInfo[];
  term: string | null;
  setTerm: (t: string) => void;
  termDesc: (code: string) => string;
  tracked: Tracked[];
  loading: boolean;
  busy: string | null;
  refresh: () => Promise<void>;
  track: (crn: string, term?: string) => Promise<boolean>;
  untrack: (crn: string, term?: string) => Promise<void>;
  isTracked: (crn: string) => boolean;
}

const C = createContext<Ctx | null>(null);
export const useDashboard = () => useContext(C)!;

export function DashboardProvider({ children }: { children: React.ReactNode }) {
  const [terms, setTerms] = useState<TermInfo[]>([]);
  const [term, setTermState] = useState<string | null>(null);
  const [tracked, setTracked] = useState<Tracked[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/terms")
      .then((r) => r.json())
      .then((d: { terms: TermInfo[]; defaultTerm: string | null }) => {
        setTerms(d.terms);
        let saved: string | null = null;
        try { saved = localStorage.getItem("term"); } catch {}
        const pick = saved && d.terms.some((t) => t.code === saved) ? saved : d.defaultTerm ?? d.terms[0]?.code ?? null;
        setTermState(pick);
        if (!pick) setLoading(false);
      });
  }, []);

  const setTerm = (t: string) => {
    setTermState(t);
    try { localStorage.setItem("term", t); } catch {}
  };

  const refresh = useCallback(async () => {
    if (!term) return;
    const r = await fetch(`/api/users/sections?term=${term}`);
    if (r.ok) setTracked(await r.json());
    setLoading(false);
  }, [term]);

  useEffect(() => {
    if (!term) return;
    setLoading(true);
    refresh();
    const id = setInterval(refresh, 30_000);
    return () => clearInterval(id);
  }, [term, refresh]);

  const track = async (crn: string, t = term!) => {
    if (tracked.some((x) => x.crn === crn && x.term === t)) {
      toast.error(`You are already tracking section ${crn}.`);
      return false;
    }
    setBusy(crn);
    try {
      const r = await fetch("/api/users/sections", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ term: t, crn }) });
      const d = await r.json();
      if (!r.ok) throw new Error(d.message);
      toast.success(`Successfully added section ${crn}.`);
      await refresh();
      return true;
    } catch (e) {
      toast.error((e as Error).message || `Section ${crn} does not exist.`);
      return false;
    } finally {
      setBusy(null);
    }
  };

  const untrack = async (crn: string, t = term!) => {
    setBusy(crn);
    setTracked((prev) => prev.filter((x) => !(x.crn === crn && x.term === t)));
    await fetch("/api/users/sections", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ term: t, crn }) });
    toast.success(`Stopped tracking section ${crn}.`);
    setBusy(null);
    refresh();
  };

  return (
    <C.Provider
      value={{
        terms, term, setTerm, termDesc: (c) => terms.find((t) => t.code === c)?.desc ?? c,
        tracked, loading, busy, refresh, track, untrack, isTracked: (crn) => tracked.some((x) => x.crn === crn),
      }}
    >
      {children}
    </C.Provider>
  );
}
