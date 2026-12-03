import { NextResponse } from "next/server";
import { z } from "zod";
import { readJson, route } from "@/lib/errors";
import * as P from "@/lib/profiles";

export const POST = route(async (req: Request) => {
  const { password } = z.object({ password: z.string().min(1).max(200) }).parse(await readJson(req));
  const value = await P.adminLogin(req, password);
  const res = NextResponse.json({ ok: true });
  res.cookies.set(P.adminCookieName(), value, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "strict",
    path: "/",
    maxAge: P.adminCookieMaxAge,
  });
  return res;
});
export const GET = route(async (req: Request) => {
  if (!P.adminEnabled()) return NextResponse.json({ enabled: false, signedIn: false });
  try {
    P.requireAdmin(req);
    return NextResponse.json({ enabled: true, signedIn: true });
  } catch {
    return NextResponse.json({ enabled: true, signedIn: false });
  }
});
export const DELETE = route(async () => {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(P.adminCookieName(), "", { path: "/", maxAge: 0 });
  return res;
});
