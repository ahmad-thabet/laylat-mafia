import { beforeAll, describe, expect, it } from "vitest";
import { POST as createRoute } from "@/app/api/games/route";
import { GET as publicRoute } from "@/app/api/games/[code]/route";
import { POST as joinRoute } from "@/app/api/games/[code]/join/route";
import { GET as meRoute } from "@/app/api/games/[code]/me/route";
import { GET as adminGet } from "@/app/api/games/[code]/admin/route";
import { PUT as rolesPut } from "@/app/api/games/[code]/admin/roles/route";
import { POST as suggestPost } from "@/app/api/games/[code]/admin/roles/suggest/route";
import { POST as startPost } from "@/app/api/games/[code]/admin/start/route";
import { POST as alivePost } from "@/app/api/games/[code]/admin/alive/route";
import { POST as kickPost } from "@/app/api/games/[code]/admin/kick/route";
import { POST as phasePost } from "@/app/api/games/[code]/admin/phase/route";
import { POST as newRoundPost } from "@/app/api/games/[code]/admin/new-round/route";
import { POST as restartPost } from "@/app/api/games/[code]/admin/restart/route";
import { POST as endRoundPost } from "@/app/api/games/[code]/admin/end-round/route";
import { POST as endGamePost } from "@/app/api/games/[code]/admin/end-game/route";
import { getDb, schema } from "@/db";
import { sql } from "drizzle-orm";

type Handler = (req: Request, ctx: { params: Promise<{ code: string }> }) => Promise<Response>;

let ipCounter = 0;
function call(handler: Handler, code: string, opts: { method?: string; token?: string; body?: unknown; query?: string } = {}) {
  const req = new Request(`http://test/api/x${opts.query ?? ""}`, {
    method: opts.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": `10.0.0.${(ipCounter++ % 250) + 1}`,
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return handler(req, { params: Promise.resolve({ code }) });
}
const json = async (r: Response) => r.json();

async function newGame(playerNames: string[]) {
  const c = await json(await call(createRoute as Handler, "", { method: "POST", body: { storytellerName: "Host", locale: "en" } }));
  const players: { id: string; token: string; name: string }[] = [];
  for (const name of playerNames) {
    const j = await json(await call(joinRoute as Handler, c.code, { method: "POST", body: { name, locale: "en" } }));
    players.push({ id: j.playerId, token: j.playerToken, name });
  }
  return { code: c.code as string, st: c.storytellerToken as string, players };
}
const admin = async (g: { code: string; st: string }) => json(await call(adminGet as Handler, g.code, { token: g.st }));

beforeAll(async () => {
  await getDb();
});


type P = { id: string; role: { team: string; key: string } };
const started = async (n = 7) => {
  const g = await newGame(Array.from({ length: n }, (_, i) => `P${i + 1}`));
  await call(suggestPost as Handler, g.code, { method: "POST", token: g.st });
  expect((await call(startPost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(200);
  return g;
};
const setAlive = (g: { code: string; st: string }, playerId: string, alive: boolean) =>
  call(alivePost as Handler, g.code, { method: "POST", token: g.st, body: { playerId, alive } });
const post = (h: Handler, g: { code: string; st: string }, body?: unknown) => call(h, g.code, { method: "POST", token: g.st, body });

describe("full game scenarios", () => {
  it("three rounds: citizens win, mafia win, then the storyteller ends the game", async () => {
    const g = await started(8);
    // Night and day phases switch
    expect((await post(phasePost as Handler, g, { phase: "night" })).status).toBe(200);
    expect((await admin(g)).game.phase).toBe("night");
    expect((await post(phasePost as Handler, g, { phase: "day" })).status).toBe(200);

    // Round 1: the town votes out every mafia member
    let a = await admin(g);
    for (const p of a.players.filter((p: P) => p.role.team === "mafia")) await setAlive(g, p.id, false);
    a = await admin(g);
    expect(a.game.winner).toBe("citizens");
    expect(a.game.phase).toBe("ended");

    // Round 2: new round redeals, mafia pick off the town
    expect((await post(newRoundPost as Handler, g)).status).toBe(200);
    a = await admin(g);
    expect(a.game.round).toBe(2);
    expect(a.game.winner).toBeNull();
    const mafia = a.players.filter((p: P) => p.role.team === "mafia").length;
    const town = a.players.filter((p: P) => p.role.team !== "mafia");
    for (const p of town.slice(0, town.length - mafia + 1)) await setAlive(g, p.id, false);
    expect((await admin(g)).game.winner).toBe("mafia");

    // Round 3 starts without anyone rejoining, every player still holds a role
    expect((await post(newRoundPost as Handler, g)).status).toBe(200);
    for (const pl of g.players) {
      const me = await json(await call(meRoute as Handler, g.code, { token: pl.token }));
      expect(me.role).toBeTruthy();
    }

    // End the game: everyone sees it ended, joining is refused
    expect((await post(endGamePost as Handler, g)).status).toBe(200);
    const me = await json(await call(meRoute as Handler, g.code, { token: g.players[0].token }));
    expect(me.status).toBe("ended");
    const late = await call(joinRoute as Handler, g.code, { method: "POST", body: { name: "Late", locale: "en" } });
    expect(late.status).toBe(409);
  });

  it("a game created by mistake can be ended from the lobby", async () => {
    const g = await newGame(["Ann"]);
    expect((await post(endGamePost as Handler, g)).status).toBe(200);
    expect((await json(await call(publicRoute as Handler, g.code))).status).toBe("ended");
    const me = await json(await call(meRoute as Handler, g.code, { token: g.players[0].token }));
    expect(me.status).toBe("ended");
    const wrong = await call(endGamePost as Handler, g.code, { method: "POST", token: "bad-token" });
    expect(wrong.status).toBe(401);
  });

  it("a kicked player cannot swing the result and a restart revives everyone", async () => {
    const g = await started(7);
    const a = await admin(g);
    const mafia = a.players.filter((p: P) => p.role.team === "mafia");
    await post(kickPost as Handler, g, { playerId: a.players.find((p: P) => p.role.team !== "mafia").id });
    await setAlive(g, mafia[0].id, false);
    expect((await admin(g)).game.winner).toBeNull();
    expect((await post(restartPost as Handler, g)).status).toBe(200);
    const r = await admin(g);
    expect(r.players.every((p: { alive: boolean }) => p.alive)).toBe(true);
    expect((await post(endRoundPost as Handler, g)).status).toBe(200);
    expect((await admin(g)).game.status).toBe("lobby");
  });
});
