import { NextResponse } from "next/server";
import { requireUser } from "@/lib/auth";
import { toErrorResponse } from "@/lib/errors";
import { idSchema } from "@/lib/schemas";
import * as service from "@/lib/service";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const user = await requireUser(req);
    const id = idSchema.parse((await params).id);
    return NextResponse.json({ data: await service.getRequestDetail(user, id) });
  } catch (e) { return toErrorResponse(e); }
}
