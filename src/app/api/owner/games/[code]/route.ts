import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";

type Ctx = { params: Promise<{ code: string }> };
export const DELETE = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  return NextResponse.json(await P.adminDeleteGame((await params).code));
});
