import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, route } from "@/lib/errors";
import * as P from "@/lib/profiles";

type Ctx = { params: Promise<{ id: string }> };
const Body = z.object({ verified: z.boolean() });

export const POST = route(async (req: Request, { params }: Ctx) => {
  P.requireAdmin(req);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) throw new ApiError(400, "BAD_REQUEST", "Invalid request");
  return NextResponse.json(await P.adminSetVerified((await params).id, parsed.data.verified), { headers: { "cache-control": "no-store" } });
});
