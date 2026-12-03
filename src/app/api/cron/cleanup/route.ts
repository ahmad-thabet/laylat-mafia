import { NextResponse } from "next/server";
import { ApiError, route } from "@/lib/errors";
import { cleanupOldProfiles } from "@/lib/profiles";
import { cleanupOldGames } from "@/lib/service";
import { verifyToken, hashToken, bearer } from "@/lib/tokens";

export const GET = route(async (req: Request) => {
  const secret = process.env.CRON_SECRET;
  if (!secret || !verifyToken(bearer(req), hashToken(secret))) {
    throw new ApiError(401, "UNAUTHORIZED", "Unauthorized");
  }
  return NextResponse.json({ deleted: await cleanupOldGames(24), profilesDeleted: await cleanupOldProfiles() });
});
