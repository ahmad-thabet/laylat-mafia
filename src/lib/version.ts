import { NextResponse } from "next/server";

/** Return 304 when the client already has this version, else the JSON payload. */
export function versioned(req: Request, version: number, payload: object) {
  const v = new URL(req.url).searchParams.get("v");
  if (v !== null && Number(v) === version) {
    return new NextResponse(null, { status: 304, headers: { "Cache-Control": "no-store" } });
  }
  return NextResponse.json({ version, ...payload }, { headers: { "Cache-Control": "no-store" } });
}
