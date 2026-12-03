import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import * as P from "@/lib/profiles";

export const POST = route(async (req: Request) => {
  const input = z.object({ code: z.string().min(8).max(20) }).parse(await readJson(req));
  return NextResponse.json(await P.restoreProfile(req, input));
});
