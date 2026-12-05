import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import { publicInfo } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

export const GET = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  return NextResponse.json(await publicInfo(code, req), { headers: { "Cache-Control": "no-store" } });
});
