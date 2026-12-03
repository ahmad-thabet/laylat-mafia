import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import { createGame, localeSchema, nameSchema } from "@/lib/service";

const body = z.object({ storytellerName: nameSchema, locale: localeSchema });

export const POST = route(async (req: Request) => {
  const input = body.parse(await readJson(req));
  return NextResponse.json(await createGame(req, input), { status: 201 });
});
