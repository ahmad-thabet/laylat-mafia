import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";
import { createTemplate, listTemplates } from "@/lib/report-templates";

export const GET = route(async (req: Request) => {
  P.requireAdmin(req);
  return NextResponse.json(await listTemplates());
});
export const POST = route(async (req: Request) => {
  P.requireAdmin(req);
  return NextResponse.json(await createTemplate(await req.json().catch(() => null)), { status: 201 });
});
