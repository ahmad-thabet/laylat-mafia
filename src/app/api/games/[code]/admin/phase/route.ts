import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import { adminActions } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ phase: z.enum(["night", "day"]) });

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  const { phase } = body.parse(await readJson(req));
  await adminActions.phase(req, code, phase);
  return NextResponse.json({ ok: true });
});
