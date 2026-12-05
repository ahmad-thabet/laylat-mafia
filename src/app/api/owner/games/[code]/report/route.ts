import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";
import { gameReport } from "@/lib/reports";

type Ctx = { params: Promise<{ code: string }> };
export const GET = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  return NextResponse.json(await gameReport((await params).code));
});
