import prisma from "@/lib/prisma";
import { json, err, requireUser } from "@/lib/api";
import { sendMail, renderEmail } from "@/lib/email";

export async function POST() {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const user = await prisma.user.findUnique({ where: { id: uid }, include: { notificationSettings: true } });
  if (!user) return err("Not found", 404);
  const to = user.notificationSettings?.email || user.email;
  const { html, text } = renderEmail({
    heading: "Test notification",
    intro: "If you can read this, seat alerts will reach this inbox. Add this sender to your contacts so alerts don't land in spam.",
    rows: [["Sent to", to], ["Sent at", new Date().toLocaleString("en-US", { timeZone: "America/Chicago" }) + " CT"]],
  });
  try {
    const r = await sendMail({ to, subject: "Course Tracker: test notification", html, text });
    return json({ ok: true, to, via: r.via });
  } catch (e) {
    return err(`Email failed: ${(e as Error).message}`, 500);
  }
}
