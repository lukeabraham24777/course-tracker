import { test } from "node:test";
import assert from "node:assert/strict";
import { parseTime, formatTime, meetingBlocks, findConflicts, generateSchedules } from "../src/lib/schedule";

const mtg = (days: string[], b: string, e: string, type = "Lecture") => {
  const m: Record<string, string | null> = {};
  for (const d of ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"]) m[`SSRMEET_${d}_DAY`] = days.includes(d) ? d[0] : null;
  return { ...m, SSRMEET_BEGIN_TIME: b, SSRMEET_END_TIME: e, SSRMEET_MTYP_CODE: type };
};
const item = (crn: string, ...ms: ReturnType<typeof mtg>[]) => ({ crn, blocks: meetingBlocks(ms) });

test("parseTime handles Howdy formats", () => {
  assert.equal(parseTime("08:00 AM"), 480);
  assert.equal(parseTime("12:40 PM"), 760);
  assert.equal(parseTime("12:10 AM"), 10);
  assert.equal(parseTime("1350"), 830);
  assert.equal(parseTime(""), null);
  assert.equal(formatTime(830), "1:50 PM");
});

test("conflicts detected only on overlapping days and times", () => {
  const a = item("1", mtg(["MON", "WED", "FRI"], "09:10 AM", "10:00 AM"));
  const b = item("2", mtg(["TUE", "THU"], "09:10 AM", "10:25 AM"));
  const c = item("3", mtg(["WED"], "09:50 AM", "11:40 AM", "Laboratory"));
  const d = item("4", mtg(["MON"], "10:00 AM", "10:50 AM")); // touching, not overlapping
  assert.deepEqual(findConflicts([a, b, c, d]), [["1", "3"]]);
});

test("exams are ignored for conflicts", () => {
  const a = item("1", mtg(["MON"], "08:00 AM", "10:00 AM", "Examination"));
  const b = item("2", mtg(["MON"], "08:00 AM", "08:50 AM"));
  assert.deepEqual(findConflicts([a, b]), []);
});

test("generator returns only conflict-free combos and respects blocked time", () => {
  const g1 = [item("A1", mtg(["MON"], "08:00 AM", "08:50 AM")), item("A2", mtg(["MON"], "09:10 AM", "10:00 AM"))];
  const g2 = [item("B1", mtg(["MON"], "08:00 AM", "08:50 AM")), item("B2", mtg(["TUE"], "08:00 AM", "08:50 AM"))];
  const res = generateSchedules({ groups: [g1, g2] });
  const sorted = res.map((r) => r.slice().sort().join(",")).sort();
  assert.deepEqual(sorted, ["A1,B2", "A2,B1", "A2,B2"]);
  const noEarly = generateSchedules({ groups: [g1, g2], blocked: [{ day: "M", start: 0, end: 540, type: "", location: "" }] });
  assert.deepEqual(noEarly.map((r) => r.slice().sort().join(",")), ["A2,B2"]);
  const fixed = generateSchedules({ groups: [g1], fixed: [item("F", mtg(["MON"], "09:00 AM", "09:30 AM"))] });
  assert.deepEqual(fixed, [["A1"]]);
});
