import { NextResponse } from "next/server";
import { getUserId } from "./auth";

export const json = (data: unknown, status = 200) => NextResponse.json(data, { status });
export const err = (message: string, status = 400) => NextResponse.json({ message }, { status });

export async function requireUser(): Promise<string | NextResponse> {
  const id = await getUserId();
  return id ?? err("Unauthorized", 401);
}
