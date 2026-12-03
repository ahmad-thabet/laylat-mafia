import { NextResponse } from "next/server";
import { z } from "zod";
import { route } from "@/lib/errors";
import { adminActions, winnerSchema } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ winner: winnerSchema.optional() });

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  const { winner } = body.parse(await req.json().catch(() => ({})));
  await adminActions.endRound(req, code, winner);
  return NextResponse.json({ ok: true });
});
