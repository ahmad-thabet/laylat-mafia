import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import * as P from "@/lib/profiles";

export const POST = route(async (req: Request) => {
  const input = z.object({ name: P.profileNameSchema }).parse(await readJson(req));
  return NextResponse.json(await P.createProfile(req, input), { status: 201 });
});
export const GET = route(async (req: Request) => NextResponse.json(await P.getProfile(req)));
export const PATCH = route(async (req: Request) => {
  const input = z.object({ name: P.profileNameSchema.optional(), avatar: P.avatarSchema.optional() }).parse(await readJson(req));
  return NextResponse.json(await P.updateProfile(req, input));
});
export const DELETE = route(async (req: Request) => NextResponse.json(await P.deleteProfile(req)));
