import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";

type Ctx = { params: Promise<{ id: string }> };
export const POST = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  return NextResponse.json(await P.adminIssueRecovery((await params).id), { headers: { "cache-control": "no-store" } });
});
