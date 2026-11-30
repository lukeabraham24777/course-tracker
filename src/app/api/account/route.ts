import prisma from "@/lib/prisma";
import { json, requireUser } from "@/lib/api";

export async function DELETE() {
  const uid = await requireUser();
  if (typeof uid !== "string") return uid;
  await prisma.user.delete({ where: { id: uid } });
  return json({ ok: true });
}
