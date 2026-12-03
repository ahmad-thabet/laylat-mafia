import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";

type Ctx = { params: Promise<{ id: string }> };
export const GET = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  return NextResponse.json(await P.adminProfile((await params).id));
});
export const DELETE = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  return NextResponse.json(await P.adminDeleteProfile((await params).id));
});
