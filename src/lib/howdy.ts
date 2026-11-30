/**
 * Client for Texas A&M's public Howdy class-search API (the same API the
 * public class search at howdy.tamu.edu and AggieSeek use).
 *
 * Endpoints:
 *   GET  /api/all-terms
 *   POST /api/course-sections               {startRow,endRow,termCode,publicSearch}
 *   GET  /api/course-section-details?term=&subject=&course=&crn=
 *   POST /api/section-meeting-times-with-profs {term, crn}
 *   POST /api/section-attributes             {term, crn}
 *
 * Howdy sits behind Cloudflare. From residential / campus IPs plain requests
 * work; some datacenter IPs get a challenge page. When that happens and
 * HOWDY_BROWSER_FALLBACK=1, requests are retried from inside a headless
 * Chromium page (requires the optional `playwright` package).
 */
import fs from "node:fs";
import path from "node:path";
import { instructorNames, parseInstructors, parseMeetings, type Instructor, type Meeting } from "./howdy-shared";
export { instructorNames, parseInstructors, parseMeetings, type Instructor, type Meeting };

export const HOWDY_BASE = process.env.HOWDY_BASE_URL || "https://howdy.tamu.edu";
const UA =
  "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36";

export class HowdyBlockedError extends Error {
  constructor(msg = "Howdy returned a Cloudflare challenge (request blocked)") {
    super(msg);
    this.name = "HowdyBlockedError";
  }
}

export const isMock = () => process.env.HOWDY_MOCK === "1";
export const MOCK_FILE = path.join(process.cwd(), "data", "mock-howdy.json");

// ---------------------------------------------------------------- types

export interface HowdyTerm {
  STVTERM_CODE: string;
  STVTERM_DESC: string;
  STVTERM_START_DATE?: string;
  STVTERM_END_DATE?: string;
}

export type RawSection = Record<string, unknown>;



/** Normalized section, the shape we store in the database. */
export interface NormalizedSection {
  term: string;
  crn: string;
  subject: string;
  course: string;
  section: string;
  title: string;
  creditHours: string | null;
  instructorJson: string | null;
  meetingsJson: string | null;
  attributes: string | null;
  instructionType: string | null;
  scheduleType: string | null;
  campus: string | null;
  partOfTerm: string | null;
  isOpen: boolean;
  seatsAvailable: number | null;
  seatsCapacity: number | null;
  seatsTaken: number | null;
  waitlist: number | null;
}

// ---------------------------------------------------------------- transport

function looksLikeChallenge(status: number, text: string) {
  return (
    (status === 403 || status === 503 || status === 429) &&
    /Just a moment|challenge-platform|cf_chl/i.test(text)
  );
}

async function directRequest(
  urlPath: string,
  init: { method?: string; body?: unknown } = {}
): Promise<unknown> {
  const res = await fetch(HOWDY_BASE + urlPath, {
    method: init.method ?? "GET",
    headers: {
      "User-Agent": UA,
      Accept: "application/json, text/plain, */*",
      "Accept-Language": "en-US,en;q=0.9",
      Origin: HOWDY_BASE,
      Referer: HOWDY_BASE + "/uPortal/p/public-class-search-ui.ctf1/max/render.uP",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    body: init.body ? JSON.stringify(init.body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(90_000),
  });
  const text = await res.text();
  if (looksLikeChallenge(res.status, text)) throw new HowdyBlockedError();
  if (!res.ok) throw new Error(`Howdy ${urlPath} -> HTTP ${res.status}: ${text.slice(0, 200)}`);
  try {
    return JSON.parse(text);
  } catch {
    throw new Error(`Howdy ${urlPath} returned non-JSON: ${text.slice(0, 200)}`);
  }
}

// Lazily created headless browser used only when Cloudflare blocks us.
let browserPagePromise: Promise<any> | null = null;
async function getBrowserPage() {
  if (!browserPagePromise) {
    browserPagePromise = (async () => {
      const modName = "playwright";
      const pw = await import(/* webpackIgnore: true */ modName).catch(() => {
        throw new Error(
          "Howdy is blocking direct requests and the optional 'playwright' package is not installed (npm i playwright && npx playwright install chromium)."
        );
      });
      const browser = await pw.chromium.launch({ headless: true });
      const ctx = await browser.newContext({ userAgent: UA });
      const page = await ctx.newPage();
      await page.goto(HOWDY_BASE + "/uPortal/p/public-class-search-ui.ctf1/max/render.uP", {
        waitUntil: "domcontentloaded",
        timeout: 60_000,
      });
      // Give Cloudflare's JS challenge time to clear.
      for (let i = 0; i < 20; i++) {
        if (!/Just a moment/i.test(await page.title())) break;
        await page.waitForTimeout(1500);
      }
      return page;
    })().catch((e) => {
      browserPagePromise = null;
      throw e;
    });
  }
  return browserPagePromise;
}

async function browserRequest(urlPath: string, init: { method?: string; body?: unknown } = {}) {
  const page = await getBrowserPage();
  const result = await page.evaluate(
    async ({ urlPath, method, body }: { urlPath: string; method: string; body?: string }) => {
      const r = await fetch(urlPath, {
        method,
        headers: body ? { "Content-Type": "application/json" } : {},
        body,
        credentials: "include",
      });
      return { status: r.status, text: await r.text() };
    },
    { urlPath, method: init.method ?? "GET", body: init.body ? JSON.stringify(init.body) : undefined }
  );
  if (looksLikeChallenge(result.status, result.text)) {
    browserPagePromise = null;
    throw new HowdyBlockedError("Howdy still returns a Cloudflare challenge, even from headless Chromium");
  }
  if (result.status >= 400) throw new Error(`Howdy ${urlPath} -> HTTP ${result.status}`);
  return JSON.parse(result.text);
}

export let lastTransport: "direct" | "browser" | "mock" = "direct";

async function howdyRequest(urlPath: string, init: { method?: string; body?: unknown } = {}) {
  try {
    const data = await directRequest(urlPath, init);
    lastTransport = "direct";
    return data;
  } catch (e) {
    if (e instanceof HowdyBlockedError && process.env.HOWDY_BROWSER_FALLBACK !== "0") {
      const data = await browserRequest(urlPath, init);
      lastTransport = "browser";
      return data;
    }
    throw e;
  }
}

// ---------------------------------------------------------------- mock

interface MockDb {
  terms: HowdyTerm[];
  sections: Record<string, RawSection[]>;
  descriptions?: Record<string, string>;
}
function readMock(): MockDb {
  if (!fs.existsSync(MOCK_FILE))
    throw new Error("HOWDY_MOCK=1 but data/mock-howdy.json is missing. Run `npm run mock:seed`.");
  return JSON.parse(fs.readFileSync(MOCK_FILE, "utf8"));
}

// ---------------------------------------------------------------- API

export async function fetchTerms(): Promise<HowdyTerm[]> {
  if (isMock()) {
    lastTransport = "mock";
    return readMock().terms;
  }
  return (await howdyRequest("/api/all-terms")) as HowdyTerm[];
}

/** Every section in a term, in one request. */
export async function fetchTermSections(term: string): Promise<RawSection[]> {
  if (isMock()) {
    lastTransport = "mock";
    return readMock().sections[term] ?? [];
  }
  const data = await howdyRequest("/api/course-sections", {
    method: "POST",
    body: { startRow: 0, endRow: 0, termCode: term, publicSearch: "Y" },
  });
  if (!Array.isArray(data)) throw new Error("Unexpected /api/course-sections response shape");
  return data as RawSection[];
}

export interface SectionDetails {
  COURSE_TITLE?: string;
  COURSE_DESCRIPTION?: string;
  SECTION_NOTES?: string | null;
  INSTRUCTIONAL_METHOD?: string;
  SCHEDULE_TYPE_DESC?: string;
  CAMPUS?: string;
  COLLEGE?: string;
  DEPT?: string;
  HRS_LOW?: number;
  HRS_HIGH?: number | null;
  TERM_DESC?: string;
  SWV_CLASS_SEARCH_INSTRCTR_JSON?: string;
  SWV_CLASS_SEARCH_JSON_CLOB?: string;
  ATTRIBUTES?: { SSRATTR_ATTR_CODE: string; STVATTR_DESC: string }[];
  [k: string]: unknown;
}

/** Rich details for a single section (description, notes, attributes). */
export async function fetchSectionDetails(term: string, crn: string): Promise<SectionDetails | null> {
  if (isMock()) {
    const db = readMock();
    const raw = (db.sections[term] ?? []).find((s) => String(s.SWV_CLASS_SEARCH_CRN) === crn);
    if (!raw) return null;
    return {
      COURSE_TITLE: String(raw.SWV_CLASS_SEARCH_TITLE ?? ""),
      COURSE_DESCRIPTION:
        db.descriptions?.[`${raw.SWV_CLASS_SEARCH_SUBJECT} ${raw.SWV_CLASS_SEARCH_COURSE}`] ??
        "Course description from Howdy.",
      INSTRUCTIONAL_METHOD: String(raw.SWV_CLASS_SEARCH_INST_TYPE ?? ""),
      SWV_CLASS_SEARCH_INSTRCTR_JSON: raw.SWV_CLASS_SEARCH_INSTRCTR_JSON as string,
      SWV_CLASS_SEARCH_JSON_CLOB: raw.SWV_CLASS_SEARCH_JSON_CLOB as string,
      ATTRIBUTES: [],
    };
  }
  const q = `term=${encodeURIComponent(term)}&subject=&course=&crn=${encodeURIComponent(crn)}`;
  const [details, jsons, attributes] = await Promise.all([
    howdyRequest(`/api/course-section-details?${q}`),
    howdyRequest(`/api/section-meeting-times-with-profs/`, { method: "POST", body: { term, crn } }).catch(
      () => ({})
    ),
    howdyRequest(`/api/section-attributes/`, { method: "POST", body: { term, crn } }).catch(() => []),
  ]);
  if (!details || (typeof details === "object" && Object.keys(details as object).length === 0)) return null;
  return {
    ...(details as object),
    ...(jsons as object),
    ...(Array.isArray(attributes) && attributes.length > 0 ? { ATTRIBUTES: attributes } : {}),
  } as SectionDetails;
}

// ---------------------------------------------------------------- normalize

function pick(raw: RawSection, keys: string[]): unknown {
  for (const k of keys) {
    if (raw[k] !== undefined && raw[k] !== null && raw[k] !== "") return raw[k];
  }
  return undefined;
}
function str(v: unknown): string | null {
  if (v === undefined || v === null) return null;
  return String(v).trim();
}
function num(v: unknown): number | null {
  if (v === undefined || v === null || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}
function jsonStr(v: unknown): string | null {
  if (v === undefined || v === null || v === "") return null;
  return typeof v === "string" ? v : JSON.stringify(v);
}

const OPEN_KEYS = ["STUSEAT_OPEN", "SWV_CLASS_SEARCH_SECTION_OPEN", "SECTION_OPEN", "SWV_CLASS_SEARCH_OPEN"];
const AVAIL_KEYS = ["SWV_CLASS_SEARCH_SEATS_AVAIL", "SEATS_AVAIL", "SEATS_AVAILABLE", "STUSEAT_AVAIL", "SWV_CLASS_SEARCH_SEATS_REMAINING"];
const CAP_KEYS = ["SWV_CLASS_SEARCH_MAX_ENRL", "MAX_ENRL", "SEATS_CAPACITY", "SWV_CLASS_SEARCH_CAPACITY"];
const TAKEN_KEYS = ["SWV_CLASS_SEARCH_ENRL", "ENRL", "SEATS_TAKEN", "SWV_CLASS_SEARCH_ACTUAL"];
const WAIT_KEYS = ["SWV_CLASS_SEARCH_WAIT_COUNT", "WAIT_COUNT", "SWV_CLASS_SEARCH_WAITLIST"];

export function parseOpenFlag(v: unknown): boolean | null {
  if (v === undefined || v === null || v === "") return null;
  if (typeof v === "boolean") return v;
  if (typeof v === "number") return v > 0;
  const s = String(v).trim().toUpperCase();
  if (["Y", "YES", "TRUE", "OPEN", "1"].includes(s)) return true;
  if (["N", "NO", "FALSE", "CLOSED", "0"].includes(s)) return false;
  return null;
}

let warnedMissingOpen = false;

export function normalizeSection(raw: RawSection, termFallback: string): NormalizedSection | null {
  const crn = str(pick(raw, ["SWV_CLASS_SEARCH_CRN", "CRN"]));
  if (!crn) return null;

  const seatsAvailable = num(pick(raw, AVAIL_KEYS));
  const seatsCapacity = num(pick(raw, CAP_KEYS));
  const seatsTaken = num(pick(raw, TAKEN_KEYS));

  let isOpen = parseOpenFlag(pick(raw, OPEN_KEYS));
  if (isOpen === null && seatsAvailable !== null) isOpen = seatsAvailable > 0;
  if (isOpen === null) {
    if (!warnedMissingOpen) {
      warnedMissingOpen = true;
      console.warn(
        "[howdy] Could not find an open/closed flag on sections. Keys seen:",
        Object.keys(raw).join(", ")
      );
    }
    isOpen = false;
  }

  const hrsLow = pick(raw, ["SWV_CLASS_SEARCH_HOURS_LOW", "HRS_LOW"]);
  const hrsHigh = pick(raw, ["SWV_CLASS_SEARCH_HOURS_HIGH", "HRS_HIGH"]);
  const creditHours =
    hrsLow !== undefined ? (hrsHigh !== undefined ? `${hrsLow}-${hrsHigh}` : String(hrsLow)) : null;

  const attrs = pick(raw, ["SWV_CLASS_SEARCH_ATTRIBUTES", "ATTRIBUTES"]);

  return {
    term: str(pick(raw, ["SWV_CLASS_SEARCH_TERM", "TERM_CODE"])) ?? termFallback,
    crn,
    subject: str(pick(raw, ["SWV_CLASS_SEARCH_SUBJECT", "SUBJECT_CODE"])) ?? "",
    course: str(pick(raw, ["SWV_CLASS_SEARCH_COURSE", "COURSE_NUMBER"])) ?? "",
    section: str(pick(raw, ["SWV_CLASS_SEARCH_SECTION", "SECTION_NUMBER"])) ?? "",
    title: str(pick(raw, ["SWV_CLASS_SEARCH_TITLE", "COURSE_TITLE", "SSBSECT_CRSE_TITLE"])) ?? "",
    creditHours,
    instructorJson: jsonStr(pick(raw, ["SWV_CLASS_SEARCH_INSTRCTR_JSON"])),
    meetingsJson: jsonStr(pick(raw, ["SWV_CLASS_SEARCH_JSON_CLOB"])),
    attributes: typeof attrs === "string" ? attrs : attrs ? JSON.stringify(attrs) : null,
    instructionType: str(pick(raw, ["SWV_CLASS_SEARCH_INST_TYPE", "INSTRUCTIONAL_METHOD"])),
    scheduleType: str(pick(raw, ["SWV_CLASS_SEARCH_SCHEDULE_TYPE", "SWV_CLASS_SEARCH_SCHD_TYPE", "SCHEDULE_TYPE_DESC"])),
    campus: str(pick(raw, ["SWV_CLASS_SEARCH_SITE", "CAMPUS"])),
    partOfTerm: str(pick(raw, ["SWV_CLASS_SEARCH_PTRM", "SSBSECT_PTRM_CODE", "SWV_CLASS_SEARCH_SESSION"])),
    isOpen,
    seatsAvailable,
    seatsCapacity,
    seatsTaken: seatsTaken ?? (seatsCapacity !== null && seatsAvailable !== null ? seatsCapacity - seatsAvailable : null),
    waitlist: num(pick(raw, WAIT_KEYS)),
  };
}

