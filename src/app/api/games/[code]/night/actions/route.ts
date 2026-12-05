import { NextResponse } from "next/server";
import { readJson, route } from "@/lib/errors";
import { adminActions, nightActionDeleteSchema, nightActionSchema } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await adminActions.logAction(req, code, nightActionSchema.parse(await readJson(req)));
  return NextResponse.json({ ok: true });
});

export const DELETE = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await adminActions.deleteAction(req, code, nightActionDeleteSchema.parse(await readJson(req)));
  return NextResponse.json({ ok: true });
});
