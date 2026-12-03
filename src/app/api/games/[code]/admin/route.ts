import { route } from "@/lib/errors";
import { adminState, authStoryteller } from "@/lib/service";
import { versioned } from "@/lib/version";

type Ctx = { params: Promise<{ code: string }> };

export const GET = route(async (req: Request, { params }: Ctx) => {
  const { code } = await params;
  const { db, game } = await authStoryteller(req, code);
  const v = new URL(req.url).searchParams.get("v");
  if (v !== null && Number(v) === game.version) return versioned(req, game.version, {});
  return versioned(req, game.version, await adminState(game, db));
});
