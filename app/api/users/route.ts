import { connection, NextResponse } from "next/server";
import { toErrorResponse } from "@/lib/errors";
import { repo } from "@/lib/repo";

export async function GET() {
  await connection(); // read users at request time, not at build
  try { return NextResponse.json({ data: await repo.listUsers() }); } catch (e) { return toErrorResponse(e); }
}
