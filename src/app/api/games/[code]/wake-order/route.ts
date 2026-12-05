import { NextResponse } from "next/server";
import { readJson, route } from "@/lib/errors";
import { adminActions, wakeOrderSchema } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

export const PUT = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  await adminActions.putWakeOrder(req, code, wakeOrderSchema.parse(await readJson(req)));
  return NextResponse.json({ ok: true });
});
