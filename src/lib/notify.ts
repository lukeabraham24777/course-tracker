import prisma from "./prisma";
import { sendMail, renderEmail } from "./email";
import { instructorNames, parseMeetings, type NormalizedSection } from "./howdy";
import { findConflicts, meetingBlocks, formatTime, DAYS, meetsOn, isExam, parseTime } from "./schedule";

export type ChangeType = "OPENED" | "CLOSED" | "INSTRUCTOR_CHANGED" | "REMOVED";

export interface ChangeEvent {
  term: string;
  crn: string;
  type: ChangeType;
  detectedAt: Date;
  section: NormalizedSection;
  detail?: string | null;
}

const escHtml = (v: string) => v.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const appUrl = () => (process.env.NEXTAUTH_URL || "http://localhost:3000").replace(/\/$/, "");

export function meetingSummary(meetingsJson: string | null): string {
  const ms = parseMeetings(meetingsJson).filter((m) => !isExam(m));
  if (!ms.length) return "TBA";
  return ms
    .map((m) => {
      const days = DAYS.filter((d) => meetsOn(m, d)).join("");
      const s = parseTime(m.SSRMEET_BEGIN_TIME);
      const e = parseTime(m.SSRMEET_END_TIME);
      const time = s !== null && e !== null ? `${formatTime(s)}–${formatTime(e)}` : "TBA";
      const loc = [m.SSRMEET_BLDG_CODE, m.SSRMEET_ROOM_CODE].filter(Boolean).join(" ");
      return `${days || "TBA"} ${time}${loc ? ` @ ${loc}` : ""}`;
    })
    .join("; ");
}

/** For every user whose experimental schedules include this CRN, explain fit. */
async function scheduleContext(userId: string, term: string, crn: string) {
  const schedules = await prisma.schedule.findMany({
    where: { userId, term, sections: { some: { crn } } },
    include: { sections: true },
  });
  if (!schedules.length) return [];
  const allCrns = [...new Set(schedules.flatMap((s) => s.sections.map((x) => x.crn)))];
  const secs = await prisma.section.findMany({ where: { term, crn: { in: allCrns } } });
  const byCrn = new Map(secs.map((s) => [s.crn, s]));
  return schedules.map((sch) => {
    const items = sch.sections
      .map((x) => byCrn.get(x.crn))
      .filter(Boolean)
      .map((s) => ({ crn: s!.crn, blocks: meetingBlocks(parseMeetings(s!.meetingsJson)) }));
    const conflicts = findConflicts(items).filter(([a, b]) => a === crn || b === crn);
    const others = sch.sections.filter((x) => x.crn !== crn).map((x) => byCrn.get(x.crn));
    const stillClosed = others.filter((s) => s && !s.isOpen).map((s) => `${s!.subject} ${s!.course}-${s!.section}`);
    return { id: sch.id, name: sch.name, conflicts: conflicts.map(([a, b]) => (a === crn ? b : a)), stillClosed };
  });
}

async function postDiscord(url: string, content: { title: string; description: string; color: number; link: string }) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ embeds: [{ title: content.title, description: content.description, color: content.color, url: content.link }] }),
    signal: AbortSignal.timeout(15_000),
  });
  if (!res.ok) throw new Error(`Discord webhook HTTP ${res.status}`);
}

export async function notifyChanges(events: ChangeEvent[]) {
  const relevant = events;
  if (!relevant.length) return;

  const keys = relevant.map((e) => ({ term: e.term, crn: e.crn }));
  const tracked = await prisma.trackedSection.findMany({
    where: { OR: keys },
    include: { user: { include: { notificationSettings: true, webhooks: true } } },
  });
  if (!tracked.length) return;

  const jobs: Promise<void>[] = [];
  for (const ev of relevant) {
    for (const t of tracked.filter((t) => t.term === ev.term && t.crn === ev.crn)) {
      const s = t.user.notificationSettings;
      const settings = s ?? { globalEnabled: true, emailEnabled: true, discordEnabled: false, sectionOpen: true, sectionClose: false, instructorChange: true, email: null };
      if (!settings.globalEnabled) continue;
      if (ev.type === "OPENED" && !settings.sectionOpen) continue;
      if ((ev.type === "CLOSED" || ev.type === "REMOVED") && !settings.sectionClose) continue;
      if (ev.type === "INSTRUCTOR_CHANGED" && !settings.instructorChange) continue;
      jobs.push(dispatch(ev, t.user.id, settings.email || t.user.email, settings.emailEnabled, settings.discordEnabled ? t.user.webhooks.map((w) => w.webhookUrl) : []));
    }
  }
  await Promise.allSettled(jobs);
}

async function dispatch(ev: ChangeEvent, userId: string, email: string, emailOn: boolean, webhooks: string[]) {
  const s = ev.section;
  const name = `${s.subject} ${s.course}-${s.section}`;
  const link = `${appUrl()}/dashboard/search/sections?term=${ev.term}&crn=${ev.crn}&source=dashboard`;
  const ctx = ev.type === "OPENED" ? await scheduleContext(userId, ev.term, ev.crn) : [];

  const heading =
    ev.type === "OPENED" ? `A seat opened in ${name}!` :
    ev.type === "CLOSED" ? `${name} is now closed` :
    ev.type === "REMOVED" ? `${name} was removed from Howdy` :
    `Instructor changed for ${name}`;
  const intro =
    ev.type === "OPENED" ? `CRN ${ev.crn} (${s.title}) just went from Closed to Open. Register in Howdy now before someone else takes it.` :
    ev.type === "CLOSED" ? `CRN ${ev.crn} (${s.title}) filled up again.` :
    ev.type === "REMOVED" ? `CRN ${ev.crn} (${s.title}) is no longer listed in the class search. It may have been cancelled.` :
    `CRN ${ev.crn} (${s.title}): ${ev.detail ?? ""}`;

  const rows: [string, string][] = [
    ["CRN", ev.crn],
    ["Course", `${name}: ${s.title}`],
    ["Instructor", instructorNames(s.instructorJson)],
    ["Meets", meetingSummary(s.meetingsJson)],
    ["Status", s.isOpen ? "OPEN" : "CLOSED"],
  ];
  if (ev.detail && ev.type !== "INSTRUCTOR_CHANGED") rows.push(["Seats", ev.detail]);
  rows.push(["Detected", ev.detectedAt.toLocaleString("en-US", { timeZone: "America/Chicago" }) + " CT"]);

  let extraHtml = "";
  if (ctx.length) {
    extraHtml =
      `<div style="background:#fdf2f2;border:1px solid #f3d6d6;border-radius:8px;padding:12px 14px;margin-bottom:12px;font-size:13px;color:#374151"><b style="color:#500000">In your experimental schedules</b><ul style="margin:6px 0 0;padding-left:18px">` +
      ctx
        .map(
          (c) =>
            `<li><b>${escHtml(c.name)}</b>: ${c.conflicts.length ? `conflicts with CRN ${c.conflicts.join(", ")}` : "fits with no time conflicts"}${c.stillClosed.length ? `; still closed: ${c.stillClosed.join(", ")}` : ""}</li>`
        )
        .join("") +
      `</ul></div>`;
  }

  const { html, text } = renderEmail({
    heading,
    intro,
    rows,
    extraHtml,
    ctaUrl: ev.type === "OPENED" ? "https://howdy.tamu.edu/uPortal/p/TAMU-Registration-Student-Registration.ctf1/max/render.uP" : link,
    ctaLabel: ev.type === "OPENED" ? "Register in Howdy" : "View section",
  });
  const subject = ev.type === "OPENED" ? `🟢 OPEN: ${name} (CRN ${ev.crn}) has a seat` : `${heading} (CRN ${ev.crn})`;

  const tasks: Promise<void>[] = [];
  if (emailOn && email) {
    tasks.push(
      sendMail({ to: email, subject, html, text })
        .then(() => log(userId, ev, "email", true))
        .catch((e) => log(userId, ev, "email", false, e))
    );
  }
  for (const url of webhooks) {
    tasks.push(
      postDiscord(url, { title: heading, description: `${intro}\n${rows.map(([k, v]) => `**${k}:** ${v}`).join("\n")}`, color: ev.type === "OPENED" ? 0x16a34a : 0x500000, link })
        .then(() => log(userId, ev, "discord", true))
        .catch((e) => log(userId, ev, "discord", false, e))
    );
  }
  await Promise.all(tasks);
}

async function log(userId: string, ev: ChangeEvent, channel: string, success: boolean, err?: unknown) {
  const latencyMs = Date.now() - ev.detectedAt.getTime();
  if (!success) console.error(`[notify] ${channel} to user ${userId} failed:`, (err as Error)?.message);
  else console.log(`[notify] ${ev.type} ${ev.crn} -> ${channel} (${latencyMs}ms after detection)`);
  await prisma.notificationLog.create({
    data: { userId, term: ev.term, crn: ev.crn, type: ev.type, channel, success, error: err ? String((err as Error).message ?? err).slice(0, 300) : null, latencyMs },
  });
}
