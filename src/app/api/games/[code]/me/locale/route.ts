import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import { localeSchema, setPlayerLocale } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  const { locale } = z.object({ locale: localeSchema }).parse(await readJson(req));
  await setPlayerLocale(req, code, locale);
  return NextResponse.json({ ok: true });
});
