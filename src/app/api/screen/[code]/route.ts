import { NextResponse } from "next/server";
import { route } from "@/lib/errors";
import { screenState } from "@/lib/service";

type Ctx = { params: Promise<{ code: string }> };

/** Public TV view. ETag on a version counter, so unchanged polls are 304s the CDN can absorb. */
export const GET = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  const { etag, ...view } = await screenState(code, req);
  const headers = { ETag: etag, "Cache-Control": "public, s-maxage=2, stale-while-revalidate=3" };
  if (req.headers.get("if-none-match") === etag) return new NextResponse(null, { status: 304, headers });
  return NextResponse.json(view, { headers });
});
