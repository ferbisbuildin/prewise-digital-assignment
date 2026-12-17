import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { readJson, toErrorResponse } from "@/lib/errors";
import { createRequestSchema } from "@/lib/schemas";
import * as service from "@/lib/service";

export async function GET(req: Request) {
  try {
    const user = await requireUser(req);
    return NextResponse.json({ data: await service.listRequests(user) });
  } catch (e) { return toErrorResponse(e); }
}

export async function POST(req: Request) {
  try {
    const user = await requireUser(req);
    const input = createRequestSchema.parse(await readJson(req));
    return NextResponse.json({ data: await service.createRequest(user, input) }, { status: 201 });
  } catch (e) { return toErrorResponse(e); }
}
