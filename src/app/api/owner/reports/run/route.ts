import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";
import { specSchema } from "@/lib/report-spec";
import { runReport } from "@/lib/report-run";

export const POST = route(async (req: Request) => {
  P.requireAdmin(req);
  const spec = specSchema.parse(await req.json().catch(() => null));
  return NextResponse.json(await runReport(spec));
});
