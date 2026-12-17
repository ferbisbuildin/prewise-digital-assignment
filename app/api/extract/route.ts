import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { AppError, readJson, toErrorResponse } from "@/lib/errors";
import { extractRequest } from "@/lib/llm";
import { extractSchema } from "@/lib/schemas";

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    if (user.role !== "CREATOR") throw new AppError(403, "FORBIDDEN_ROLE", "Only a CREATOR can draft requests.");
    const { text } = extractSchema.parse(await readJson(req));
    return NextResponse.json({ data: await extractRequest(text) });
  } catch (e) { return toErrorResponse(e); }
}
