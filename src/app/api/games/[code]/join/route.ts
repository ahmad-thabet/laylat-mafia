import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import { joinGame, localeSchema, nameSchema } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };
const body = z.object({ name: nameSchema, locale: localeSchema, profileToken: z.string().max(100).optional() });

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  const input = body.parse(await readJson(req));
  return NextResponse.json(await joinGame(req, code, input), { status: 201 });
});
