/**
 * End-to-end: mock Howdy -> poller -> diff -> email (outbox) for a tracking user.
 * Uses a throwaway schema in TEST_DATABASE_URL (Postgres).
 */
import { test, before } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const tmp = fs.mkdtempSync(path.join(process.cwd(), "data", "test-"));
const schema = `test_${Date.now()}`;
const base = process.env.TEST_DATABASE_URL ?? "postgresql://postgres@localhost:5432/tracker";
process.env.DATABASE_URL = `${base}${base.includes("?") ? "&" : "?"}schema=${schema}`;
process.env.DIRECT_URL = process.env.DATABASE_URL;
process.env.HOWDY_MOCK = "1";
process.env.SMTP_HOST = "";
process.chdir(tmp);
fs.mkdirSync("data");
const ROOT = path.resolve(tmp, "..", "..");

before(() => {
  execSync(`npx prisma db push --skip-generate --schema ${ROOT}/prisma/schema.prisma`, { env: process.env, stdio: "ignore", cwd: ROOT });
  execSync(`npx tsx ${ROOT}/scripts/mock-howdy.ts seed`, { stdio: "ignore", cwd: tmp });
});

test("closed -> open transition emails tracking users with schedule context", async () => {
  const { default: prisma } = await import("../src/lib/prisma");
  const { scanTerm } = await import("../src/lib/poller");
  const mock = JSON.parse(fs.readFileSync("data/mock-howdy.json", "utf8"));
  const closed = mock.sections["202711"].find((s: Record<string, string>) => s.STUSEAT_OPEN === "N");
  const crn = closed.SWV_CLASS_SEARCH_CRN;

  const first = await scanTerm("202711");
  assert.ok(first.firstScan && first.total > 50);
  assert.equal(first.events.length, 0);

  const user = await prisma.user.create({ data: { name: "T", email: "t@example.com", notificationSettings: { create: { email: "alerts@example.com" } } } });
  await prisma.trackedSection.create({ data: { userId: user.id, term: "202711", crn } });
  await prisma.schedule.create({ data: { userId: user.id, term: "202711", name: "Plan B", sections: { create: [{ crn }] } } });

  closed.STUSEAT_OPEN = "Y";
  fs.writeFileSync("data/mock-howdy.json", JSON.stringify(mock));
  const second = await scanTerm("202711");
  assert.deepEqual(second.events.map((e) => [e.type, e.crn]), [["OPENED", crn]]);

  const row = await prisma.section.findUnique({ where: { term_crn: { term: "202711", crn } } });
  assert.equal(row?.isOpen, true);
  assert.ok(row?.lastOpenedAt);

  const log = await prisma.notificationLog.findMany({ where: { userId: user.id } });
  assert.equal(log.length, 1);
  assert.equal(log[0].success, true);
  const files = fs.readdirSync("data/outbox");
  assert.equal(files.length, 1);
  const body = fs.readFileSync(path.join("data/outbox", files[0]), "utf8");
  assert.match(body, /alerts@example.com/);
  assert.match(body, new RegExp(`OPEN: .*CRN ${crn}`));
  assert.match(body, /Plan B/);

  // A change to an UNTRACKED section is kept in memory, not written until the sync.
  const other = mock.sections["202711"].find((x: Record<string, string>) => x.STUSEAT_OPEN === "N" && x.SWV_CLASS_SEARCH_CRN !== crn);
  other.STUSEAT_OPEN = "Y";
  fs.writeFileSync("data/mock-howdy.json", JSON.stringify(mock));
  const quiet = await scanTerm("202711");
  assert.equal(quiet.events.length, 1);
  assert.equal(quiet.flushed, false);
  let otherRow = await prisma.section.findUnique({ where: { term_crn: { term: "202711", crn: other.SWV_CLASS_SEARCH_CRN } } });
  assert.equal(otherRow?.isOpen, false, "untracked change should not hit the DB before the sync");
  assert.equal(fs.readdirSync("data/outbox").length, 1, "no email for untracked sections");
  const synced = await scanTerm("202711", { forceFlush: true });
  assert.equal(synced.flushed, true);
  otherRow = await prisma.section.findUnique({ where: { term_crn: { term: "202711", crn: other.SWV_CLASS_SEARCH_CRN } } });
  assert.equal(otherRow?.isOpen, true);
  assert.equal(await prisma.sectionEvent.count({ where: { crn: other.SWV_CLASS_SEARCH_CRN } }), 1);

  // No duplicate alert when nothing changes.
  const third = await scanTerm("202711");
  assert.equal(third.events.length, 0);
  assert.equal(fs.readdirSync("data/outbox").length, 1);
  await prisma.$executeRawUnsafe(`DROP SCHEMA "${schema}" CASCADE`);
  await prisma.$disconnect();
  fs.rmSync(tmp, { recursive: true, force: true });
});
