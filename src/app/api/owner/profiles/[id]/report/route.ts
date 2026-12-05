import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";
import { playerReport } from "@/lib/reports";

type Ctx = { params: Promise<{ id: string }> };
export const GET = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  return NextResponse.json(await playerReport((await params).id));
});
