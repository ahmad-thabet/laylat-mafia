import { NextResponse } from "next/server";
import { readJson, route } from "@/lib/errors";
import { votingAdmin, votingSettingsSchema } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

export const PUT = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await votingAdmin.settings(req, code, votingSettingsSchema.parse(await readJson(req)));
  return NextResponse.json({ ok: true });
});
