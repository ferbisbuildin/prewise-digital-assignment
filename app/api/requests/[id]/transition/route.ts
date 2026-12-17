import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { readJson, toErrorResponse } from "@/lib/errors";
import { idSchema, transitionSchema } from "@/lib/schemas";
import * as service from "@/lib/service";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req);
    const id = idSchema.parse((await params).id);
    const { action, note } = transitionSchema.parse(await readJson(req));
    return NextResponse.json({ data: await service.transitionRequest(user, id, action, note) });
  } catch (e) { return toErrorResponse(e); }
}
