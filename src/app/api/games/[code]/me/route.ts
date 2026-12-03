import { route } from "@/lib/errors";
import { authPlayer, playerState } from "@/lib/service";
import { versioned } from "@/lib/version";

type Ctx = { params: Promise<{ code: string }> };

export const GET = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  const { db, game, player } = await authPlayer(req, code);
  // A cheap version check first: unchanged polls skip building the payload.
  const v = new URL(req.url).searchParams.get("v");
  if (v !== null && Number(v) === game.version) return versioned(req, game.version, {});
  return versioned(req, game.version, await playerState(game, player, db));
});
