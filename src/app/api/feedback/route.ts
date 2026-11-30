import prisma from "@/lib/prisma";
import { json, err, requireUser } from "@/lib/api";

export async function POST(req: Request) {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  const { title, priority, body } = await req.json().catch(() => ({}));
  if (!title || !body || !["Low", "Medium", "High"].includes(priority)) return err("Fill in all fields.");
  await prisma.feedback.create({ data: { userId: uid, title: String(title).slice(0, 100), priority, body: String(body).slice(0, 2000) } });
  return json({ ok: true }, 201);
}
