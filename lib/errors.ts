import { NextResponse } from "next/server";
import { ZodError } from "zod";

import { AppError } from "./app-error";

export { AppError };

/** Maps any thrown error to a structured JSON error response: { error: { code, message, details? } }. */
export function toErrorResponse(e: unknown) {
  if (e instanceof ZodError)
    return NextResponse.json(
      { error: { code: "VALIDATION_ERROR", message: "Invalid request payload.", details: e.issues.map((i) => ({ path: i.path.join("."), message: i.message })) } },
      { status: 400 },
    );
  if (e instanceof AppError)
    return NextResponse.json({ error: { code: e.code, message: e.message, details: e.details } }, { status: e.status });
  console.error(e);
  return NextResponse.json({ error: { code: "INTERNAL_ERROR", message: "Something went wrong." } }, { status: 500 });
}

export async function readJson(req: Request): Promise<unknown> {
  if (Number(req.headers.get("content-length")) > 100_000) throw new AppError(413, "PAYLOAD_TOO_LARGE", "Request body is too large.");
  try {
    return await req.json();
  } catch {
    throw new AppError(400, "INVALID_JSON", "Request body must be valid JSON.");
  }
}
