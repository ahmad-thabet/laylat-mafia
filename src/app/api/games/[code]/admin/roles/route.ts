import { NextResponse } from "next/server";
import { readJson, route } from "@/lib/errors";
import { adminActions, rolesSchema } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

export const PUT = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await adminActions.putRoles(req, code, rolesSchema.parse(await readJson(req)));
  return NextResponse.json({ ok: true });
});
