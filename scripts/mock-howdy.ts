/**
 * Local fake of Howdy for development/testing (used when HOWDY_MOCK=1).
 *   npm run mock:seed            generate data/mock-howdy.json
 *   npm run mock:open  <CRN>     flip a section to open  (worker will alert)
 *   npm run mock:close <CRN>     flip a section to closed
 */
import fs from "node:fs";
import path from "node:path";

const FILE = path.join(process.cwd(), "data", "mock-howdy.json");
const [cmd, crnArg] = process.argv.slice(2);

let seed = 42;
const rand = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
const pickOne = <T,>(a: T[]) => a[Math.floor(rand() * a.length)];

const COURSES: [string, string, string, number, boolean][] = [
  ["CSCE", "120", "PROGRAM DESIGN & CONCEPTS", 4, true],
  ["CSCE", "121", "INTRO PGM DESIGN & CONCEPT", 4, true],
  ["CSCE", "221", "DATA STRUC & ALGORITHMS", 4, true],
  ["CSCE", "222", "DISCRETE STRUC COMPUTING", 3, false],
  ["CSCE", "312", "COMPUTER ORGANIZATION", 4, true],
  ["CSCE", "313", "INTRO TO COMPUTER SYSTEMS", 4, true],
  ["CSCE", "314", "PROGRAMMING LANGUAGES", 3, false],
  ["CSCE", "331", "FOUNDATIONS SOFTWARE ENGR", 4, false],
  ["CSCE", "411", "DESIGN ANALY ALGORITHMS", 3, false],
  ["CSCE", "482", "SENIOR CAPSTONE DESIGN", 3, false],
  ["MATH", "151", "ENGINEERING MATH I", 4, true],
  ["MATH", "152", "ENGINEERING MATH II", 4, true],
  ["MATH", "251", "ENGINEERING MATH III", 3, false],
  ["MATH", "304", "LINEAR ALGEBRA", 3, false],
  ["MATH", "308", "DIFFERENTIAL EQUATIONS", 3, false],
  ["PHYS", "206", "NEWTONIAN MECHANICS", 3, false],
  ["PHYS", "207", "ELEC & MAGNETISM", 3, false],
  ["ENGL", "104", "COMP & RHETORIC", 3, false],
  ["ENGL", "210", "TECH & PROF WRITING", 3, false],
  ["STAT", "211", "PRIN OF STATISTICS I", 3, false],
  ["ECON", "202", "PRIN OF ECONOMICS", 3, false],
  ["HIST", "105", "HISTORY OF THE US", 3, false],
  ["HIST", "106", "HISTORY OF THE US", 3, false],
  ["POLS", "206", "AMERICAN NATL GOVT", 3, false],
  ["POLS", "207", "STATE & LOCAL GOVT", 3, false],
  ["COMM", "203", "PUBLIC SPEAKING", 3, false],
];
const PROFS = ["Jane Doe", "Robert Smith", "Maria Garcia", "Wei Chen", "Ahmed Khan", "Emily Johnson", "Carlos Lopez", "Priya Patel", "David Kim", "Sarah Miller", "Tim Davis", "Laura Wilson"];
const BLDGS = ["ZACH", "HRBB", "BLOC", "ILCB", "HELD", "ARCC", "EABA", "KLCT", "MPHY", "LAAH"];
const PATTERNS: { days: string[]; times: [string, string][] }[] = [
  { days: ["MON", "WED", "FRI"], times: [["08:00 AM", "08:50 AM"], ["09:10 AM", "10:00 AM"], ["10:20 AM", "11:10 AM"], ["11:30 AM", "12:20 PM"], ["12:40 PM", "01:30 PM"], ["01:50 PM", "02:40 PM"], ["03:00 PM", "03:50 PM"]] },
  { days: ["TUE", "THU"], times: [["08:00 AM", "09:15 AM"], ["09:35 AM", "10:50 AM"], ["11:10 AM", "12:25 PM"], ["12:45 PM", "02:00 PM"], ["02:20 PM", "03:35 PM"], ["03:55 PM", "05:10 PM"]] },
];

function meeting(days: string[], [b, e]: [string, string], type: string) {
  const m: Record<string, string | null> = {
    SSRMEET_SUN_DAY: null, SSRMEET_MON_DAY: null, SSRMEET_TUE_DAY: null, SSRMEET_WED_DAY: null,
    SSRMEET_THU_DAY: null, SSRMEET_FRI_DAY: null, SSRMEET_SAT_DAY: null,
  };
  const map: Record<string, string> = { MON: "M", TUE: "T", WED: "W", THU: "R", FRI: "F" };
  for (const d of days) m[`SSRMEET_${d}_DAY`] = map[d];
  return { ...m, SSRMEET_BEGIN_TIME: b, SSRMEET_END_TIME: e, SSRMEET_START_DATE: "01/12/2027", SSRMEET_END_DATE: "05/04/2027", SSRMEET_BLDG_CODE: pickOne(BLDGS), SSRMEET_ROOM_CODE: String(100 + Math.floor(rand() * 400)), SSRMEET_MTYP_CODE: type, SSRMEET_CREDIT_HR_SESS: 3 };
}

function genTerm(term: string, crnStart: number) {
  const out: Record<string, unknown>[] = [];
  let crn = crnStart;
  for (const [subj, num, title, hrs, lab] of COURSES) {
    const n = 2 + Math.floor(rand() * 6);
    for (let i = 0; i < n; i++) {
      const p = pickOne(PATTERNS);
      const meetings = [meeting(p.days, pickOne(p.times), "Lecture")];
      if (lab) meetings.push(meeting([pickOne(p.days.length === 3 ? ["TUE", "THU"] : ["MON", "WED", "FRI"])], pickOne([["01:50 PM", "03:40 PM"], ["06:10 PM", "08:00 PM"], ["08:00 AM", "09:50 AM"]] as [string, string][]), "Laboratory"));
      meetings.push({ ...meeting(p.days.slice(0, 1), ["08:00 AM", "10:00 AM"], "Examination") });
      const cap = pickOne([25, 30, 40, 60, 96, 120]);
      const open = rand() < 0.35;
      const avail = open ? 1 + Math.floor(rand() * 8) : 0;
      const prof = pickOne(PROFS);
      out.push({
        SWV_CLASS_SEARCH_TERM: term,
        SWV_CLASS_SEARCH_CRN: String(crn++),
        SWV_CLASS_SEARCH_SUBJECT: subj,
        SWV_CLASS_SEARCH_COURSE: num,
        SWV_CLASS_SEARCH_SECTION: String(500 + i),
        SWV_CLASS_SEARCH_TITLE: title,
        SWV_CLASS_SEARCH_HOURS_LOW: hrs,
        SWV_CLASS_SEARCH_INST_TYPE: rand() < 0.9 ? "Traditional" : "Web Based",
        SWV_CLASS_SEARCH_SITE: "College Station",
        SWV_CLASS_SEARCH_PTRM: "1",
        SWV_CLASS_SEARCH_ATTRIBUTES: "",
        SWV_CLASS_SEARCH_INSTRCTR_JSON: JSON.stringify([{ NAME: `${prof} (P)`, MORE: 100000 + PROFS.indexOf(prof), HAS_CV: "Y" }]),
        SWV_CLASS_SEARCH_JSON_CLOB: JSON.stringify(meetings),
        SWV_CLASS_SEARCH_MAX_ENRL: cap,
        SWV_CLASS_SEARCH_SEATS_AVAIL: avail,
        STUSEAT_OPEN: open ? "Y" : "N",
      });
    }
  }
  return out;
}

function load() {
  return JSON.parse(fs.readFileSync(FILE, "utf8"));
}
function save(db: unknown) {
  fs.mkdirSync(path.dirname(FILE), { recursive: true });
  fs.writeFileSync(FILE, JSON.stringify(db, null, 1));
}

if (cmd === "seed") {
  const db = {
    terms: [
      { STVTERM_CODE: "202711", STVTERM_DESC: "Spring 2027 - College Station", STVTERM_START_DATE: "2027-01-12T00:00:00", STVTERM_END_DATE: "2027-05-12T00:00:00" },
      { STVTERM_CODE: "202631", STVTERM_DESC: "Fall 2026 - College Station", STVTERM_START_DATE: "2026-08-24T00:00:00", STVTERM_END_DATE: "2026-12-16T00:00:00" },
      { STVTERM_CODE: "202621", STVTERM_DESC: "Summer 2026 - College Station", STVTERM_START_DATE: "2026-05-26T00:00:00", STVTERM_END_DATE: "2026-08-12T00:00:00" },
    ],
    sections: { "202711": genTerm("202711", 31000), "202631": genTerm("202631", 51000) },
    descriptions: { "CSCE 221": "Specification and implementation of basic abstract data types and their associated algorithms including stacks, queues, lists, sorting and selection, searching, graphs, and hashing." },
  };
  save(db);
  console.log(`Seeded ${FILE}: ${db.sections["202711"].length} sections in 202711, ${db.sections["202631"].length} in 202631`);
} else if (cmd === "open" || cmd === "close") {
  if (!crnArg) throw new Error("usage: npm run mock:" + cmd + " <CRN> [term]");
  const term = process.argv[4] ?? "202711";
  const db = load();
  const s = db.sections[term].find((x: Record<string, unknown>) => x.SWV_CLASS_SEARCH_CRN === crnArg);
  if (!s) throw new Error(`CRN ${crnArg} not in mock term ${term}`);
  s.STUSEAT_OPEN = cmd === "open" ? "Y" : "N";
  s.SWV_CLASS_SEARCH_SEATS_AVAIL = cmd === "open" ? 1 : 0;
  save(db);
  console.log(`Mock: CRN ${crnArg} is now ${cmd === "open" ? "OPEN" : "CLOSED"}`);
} else {
  console.log("usage: tsx scripts/mock-howdy.ts seed | open <CRN> | close <CRN>");
}
