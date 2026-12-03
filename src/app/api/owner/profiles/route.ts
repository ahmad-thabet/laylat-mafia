import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";

export const GET = route(async (req: Request) => {
  P.requireAdmin(req);
  return NextResponse.json(await P.adminProfiles());
});
