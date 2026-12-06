import { NextResponse } from "next/server";
import { readJson, route } from "@/lib/errors";
import { castVote, castVoteSchema } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

export const POST = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  return NextResponse.json(await castVote(req, code, castVoteSchema.parse(await readJson(req))));
});
