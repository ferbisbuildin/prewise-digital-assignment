import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { AppError, readJson, toErrorResponse } from "@/lib/errors";
import { extractRequest } from "@/lib/llm";
import { extractSchema } from "@/lib/schemas";

// shortcut: per-instance memory, so the limit is per server instance; use a shared store (e.g. Redis) for a real limit.
const calls = new Map<string, number[]>();
function rateLimit(userId: string) {
  const now = Date.now(), recent = (calls.get(userId) ?? []).filter((t) => now - t < 60_000);
  if (recent.length >= 5) throw new AppError(429, "RATE_LIMITED", "Too many AI drafts. Try again in a minute.");
  calls.set(userId, [...recent, now]);
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    if (user.role !== "CREATOR") throw new AppError(403, "FORBIDDEN_ROLE", "Only a CREATOR can draft requests.");
    rateLimit(user.id);
    const { text } = extractSchema.parse(await readJson(req));
    return NextResponse.json({ data: await extractRequest(text) });
  } catch (e) { return toErrorResponse(e); }
}
