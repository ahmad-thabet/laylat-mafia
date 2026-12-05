import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import { adminActions } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };
import { REMOVAL_REASONS } from "@/lib/removal";
const body = z.object({
  playerId: z.string().uuid(),
  reason: z.enum(REMOVAL_REASONS).optional(),
  note: z.string().trim().max(200).optional(),
});

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await adminActions.kick(req, code, body.parse(await readJson(req)));
  return NextResponse.json({ ok: true });
});
