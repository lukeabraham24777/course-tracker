import bcrypt from "bcryptjs";
import { z } from "zod";
import prisma from "@/lib/prisma";
import { json, err } from "@/lib/api";

const Body = z.object({
  name: z.string().trim().min(1).max(80),
  email: z.string().trim().toLowerCase().email(),
  password: z.string().min(8).max(200),
});

export async function POST(req: Request) {
  const parsed = Body.safeParse(await req.json().catch(() => ({})));
  if (!parsed.success) return err("Enter a name, a valid email, and a password of at least 8 characters.");
  const { name, email, password } = parsed.data;
  if (await prisma.user.findUnique({ where: { email } })) return err("An account with that email already exists.", 409);
  await prisma.user.create({
    data: { name, email, passwordHash: await bcrypt.hash(password, 10), notificationSettings: { create: { email } } },
  });
  return json({ ok: true }, 201);
}
