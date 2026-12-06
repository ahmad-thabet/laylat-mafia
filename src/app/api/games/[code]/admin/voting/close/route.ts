import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import { votingAdmin } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await votingAdmin.close(req, code);
  return NextResponse.json({ ok: true });
});
