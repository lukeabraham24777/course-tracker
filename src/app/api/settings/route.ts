import { z } from "zod";
import prisma from "@/lib/prisma";
import { json, err, requireUser } from "@/lib/api";
import { smtpConfigured } from "@/lib/email";

export const dynamic = "force-dynamic";

export async function GET() {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const user = await prisma.user.findUnique({
    where: { id: uid },
    include: { notificationSettings: true, profileSettings: true, webhooks: true },
  });
  if (!user) return err("Not found", 404);
  const settings = user.notificationSettings ?? (await prisma.notificationSettings.create({ data: { userId: uid, email: user.email } }));
  const recent = await prisma.notificationLog.findMany({ where: { userId: uid }, orderBy: { createdAt: "desc" }, take: 20 });
  return json({
    user: { name: user.name, email: user.email, image: user.image, hasPassword: Boolean(user.passwordHash) },
    notifications: settings,
    profile: user.profileSettings ?? { username: null, class: null, major: null },
    webhooks: user.webhooks.map((w) => w.webhookUrl),
    smtpConfigured: smtpConfigured(),
    recent,
  });
}

const Body = z.object({
  notifications: z
    .object({
      email: z.string().trim().email().or(z.literal("")).optional(),
      globalEnabled: z.boolean().optional(),
      emailEnabled: z.boolean().optional(),
      discordEnabled: z.boolean().optional(),
      sectionOpen: z.boolean().optional(),
      sectionClose: z.boolean().optional(),
      instructorChange: z.boolean().optional(),
    })
    .optional(),
  profile: z.object({ name: z.string().trim().min(1).max(80).optional(), username: z.string().max(20).nullable().optional(), class: z.string().max(20).nullable().optional(), major: z.string().max(100).nullable().optional() }).optional(),
  webhooks: z.array(z.string().url().regex(/^https:\/\/(discord|discordapp)\.com\/api\/webhooks\//, "Must be a Discord webhook URL")).max(5).optional(),
});

export async function PUT(req: Request) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return err(parsed.error.issues[0]?.message ?? "Invalid settings");
  const { notifications, profile, webhooks } = parsed.data;
  if (notifications) {
    const data = { ...notifications, email: notifications.email === "" ? null : notifications.email };
    await prisma.notificationSettings.upsert({ where: { userId: uid }, create: { userId: uid, ...data }, update: data });
  }
  if (profile) {
    const { name, ...rest } = profile;
    if (name) await prisma.user.update({ where: { id: uid }, data: { name } });
    await prisma.profileSettings.upsert({ where: { userId: uid }, create: { userId: uid, ...rest }, update: rest });
  }
  if (webhooks) {
    await prisma.$transaction([
      prisma.webhook.deleteMany({ where: { userId: uid } }),
      prisma.webhook.createMany({ data: [...new Set(webhooks)].map((webhookUrl) => ({ userId: uid, webhookUrl })) }),
    ]);
  }
  return json({ ok: true });
}
