/**
 * Pure schedule math: meeting-time parsing, conflict detection and
 * generation of conflict-free schedule combinations. Shared by the
 * browser (schedule builder) and the server (generator API, emails).
 */
import type { Meeting } from "./howdy-shared";

export const DAYS = ["M", "T", "W", "R", "F", "S", "U"] as const;
export type Day = (typeof DAYS)[number];
const DAY_FIELDS: Record<Day, keyof Meeting> = {
  M: "SSRMEET_MON_DAY",
  T: "SSRMEET_TUE_DAY",
  W: "SSRMEET_WED_DAY",
  R: "SSRMEET_THU_DAY",
  F: "SSRMEET_FRI_DAY",
  S: "SSRMEET_SAT_DAY",
  U: "SSRMEET_SUN_DAY",
};

export interface TimeBlock {
  day: Day;
  start: number; // minutes since midnight
  end: number;
  type: string; // Lecture, Laboratory, Examination...
  location: string;
}

/** Accepts "10:20 AM", "1:05 pm", "1020", "13:05". Returns minutes or null. */
export function parseTime(t: string | null | undefined): number | null {
  if (!t) return null;
  const s = t.trim().toUpperCase();
  let m = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)?$/);
  if (m) {
    let h = Number(m[1]);
    const min = Number(m[2]);
    if (m[3] === "PM" && h !== 12) h += 12;
    if (m[3] === "AM" && h === 12) h = 0;
    return h * 60 + min;
  }
  m = s.match(/^(\d{1,2})(\d{2})$/);
  if (m) return Number(m[1]) * 60 + Number(m[2]);
  return null;
}

export function formatTime(mins: number): string {
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  const ampm = h >= 12 ? "PM" : "AM";
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, "0")} ${ampm}`;
}

export function isExam(m: Meeting) {
  return /exam/i.test(m.SSRMEET_MTYP_CODE ?? "");
}

/** Weekly recurring blocks (exams excluded). */
export function meetingBlocks(meetings: Meeting[]): TimeBlock[] {
  const blocks: TimeBlock[] = [];
  for (const m of meetings) {
    if (isExam(m)) continue;
    const start = parseTime(m.SSRMEET_BEGIN_TIME);
    const end = parseTime(m.SSRMEET_END_TIME);
    if (start === null || end === null) continue;
    for (const d of DAYS) {
      const v = m[DAY_FIELDS[d]];
      if (v !== null && v !== undefined && v !== "") {
        blocks.push({
          day: d,
          start,
          end,
          type: m.SSRMEET_MTYP_CODE ?? "",
          location: [m.SSRMEET_BLDG_CODE, m.SSRMEET_ROOM_CODE].filter(Boolean).join(" "),
        });
      }
    }
  }
  return blocks;
}

export function meetsOn(m: Meeting, d: Day) {
  const v = m[DAY_FIELDS[d]];
  return v !== null && v !== undefined && v !== "";
}

export function blocksOverlap(a: TimeBlock, b: TimeBlock) {
  return a.day === b.day && a.start < b.end && b.start < a.end;
}

export interface SchedItem {
  crn: string;
  blocks: TimeBlock[];
}

/** Pairs of CRNs whose weekly meetings overlap. */
export function findConflicts(items: SchedItem[]): [string, string][] {
  const out: [string, string][] = [];
  for (let i = 0; i < items.length; i++)
    for (let j = i + 1; j < items.length; j++)
      if (items[i].blocks.some((a) => items[j].blocks.some((b) => blocksOverlap(a, b))))
        out.push([items[i].crn, items[j].crn]);
  return out;
}

export function itemsConflict(a: SchedItem, b: SchedItem) {
  return a.blocks.some((x) => b.blocks.some((y) => blocksOverlap(x, y)));
}

export interface GenOptions {
  /** Each group = candidate sections for one course; pick exactly one per group. */
  groups: SchedItem[][];
  /** Already-fixed sections every result must include (e.g. classes you're enrolled in). */
  fixed?: SchedItem[];
  /** Blocked off time (work, practice...). */
  blocked?: TimeBlock[];
  limit?: number;
}

/** Backtracking search for conflict-free combinations. */
export function generateSchedules({ groups, fixed = [], blocked = [], limit = 200 }: GenOptions): string[][] {
  const results: string[][] = [];
  const base: SchedItem[] = [...fixed];
  if (findConflicts(base).length) return [];
  const blockedItem: SchedItem = { crn: "__blocked__", blocks: blocked };
  // Smallest groups first prunes faster.
  const order = groups.map((g, i) => ({ g, i })).sort((a, b) => a.g.length - b.g.length);
  const chosen: SchedItem[] = [];

  function rec(k: number) {
    if (results.length >= limit) return;
    if (k === order.length) {
      results.push(chosen.map((c) => c.crn));
      return;
    }
    for (const cand of order[k].g) {
      if (blocked.length && itemsConflict(cand, blockedItem)) continue;
      if (base.some((f) => itemsConflict(f, cand))) continue;
      if (chosen.some((c) => itemsConflict(c, cand))) continue;
      chosen.push(cand);
      rec(k + 1);
      chosen.pop();
      if (results.length >= limit) return;
    }
  }
  rec(0);
  return results;
}
