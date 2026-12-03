import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import * as P from "@/lib/profiles";

export const POST = route(async (req: Request) => NextResponse.json(await P.regenerateRecovery(req)));
