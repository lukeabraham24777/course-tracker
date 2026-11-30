import { test } from "node:test";
import assert from "node:assert/strict";
import { normalizeSection, parseOpenFlag } from "../src/lib/howdy";

test("parseOpenFlag", () => {
  assert.equal(parseOpenFlag("Y"), true);
  assert.equal(parseOpenFlag("N"), false);
  assert.equal(parseOpenFlag(true), true);
  assert.equal(parseOpenFlag(0), false);
  assert.equal(parseOpenFlag(undefined), null);
});

test("normalizeSection maps Howdy class-search fields", () => {
  const n = normalizeSection(
    {
      SWV_CLASS_SEARCH_TERM: "202711", SWV_CLASS_SEARCH_CRN: 31042, SWV_CLASS_SEARCH_SUBJECT: "CSCE",
      SWV_CLASS_SEARCH_COURSE: "221", SWV_CLASS_SEARCH_SECTION: "501", SWV_CLASS_SEARCH_TITLE: "DATA STRUC & ALGORITHMS",
      SWV_CLASS_SEARCH_HOURS_LOW: 4, STUSEAT_OPEN: "N", SWV_CLASS_SEARCH_INSTRCTR_JSON: '[{"NAME":"A B (P)","MORE":1}]',
    },
    "x"
  )!;
  assert.equal(n.crn, "31042");
  assert.equal(n.term, "202711");
  assert.equal(n.isOpen, false);
  assert.equal(n.creditHours, "4");
  assert.equal(n.seatsAvailable, null);
});

test("seat counts imply open status when no flag present", () => {
  const n = normalizeSection({ SWV_CLASS_SEARCH_CRN: "11111", SWV_CLASS_SEARCH_SEATS_AVAIL: 3, SWV_CLASS_SEARCH_MAX_ENRL: 30 }, "202711")!;
  assert.equal(n.isOpen, true);
  assert.equal(n.seatsTaken, 27);
});
