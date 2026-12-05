import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";
import { deleteTemplate, renameTemplate } from "@/lib/report-templates";

type Ctx = { params: Promise<{ id: string }> };
export const PATCH = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  return NextResponse.json(await renameTemplate((await params).id, await req.json().catch(() => null)));
});
export const DELETE = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  return NextResponse.json(await deleteTemplate((await params).id));
});
