import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import { adminActions } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ playerId: z.string().uuid().nullable() });

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await adminActions.silence(req, code, body.parse(await readJson(req)));
  return NextResponse.json({ ok: true });
});
