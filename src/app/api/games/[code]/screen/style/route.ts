import { NextResponse } from "next/server";
import { readJson, route } from "@/lib/errors";
import { adminActions, screenStyleSchema } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

/** v0.24: the storyteller picks the TV scene and sound style (calm or fun). */
export const PUT = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await adminActions.setScreenStyle(req, code, screenStyleSchema.parse(await readJson(req)));
  return NextResponse.json({ ok: true });
});
