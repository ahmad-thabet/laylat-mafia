import { beforeAll, describe, expect, it } from "vitest";
import { POST as createRoute } from "@/app/api/games/route";
import { POST as joinRoute } from "@/app/api/games/[code]/join/route";
import { GET as meRoute } from "@/app/api/games/[code]/me/route";
import { GET as adminGet } from "@/app/api/games/[code]/admin/route";
import { PUT as setupPut } from "@/app/api/games/[code]/setup/route";
import { POST as startPost } from "@/app/api/games/[code]/admin/start/route";
import { POST as alivePost } from "@/app/api/games/[code]/admin/alive/route";
import { PUT as votingPut } from "@/app/api/games/[code]/admin/voting/route";
import { POST as openPost } from "@/app/api/games/[code]/admin/voting/open/route";
import { POST as closePost } from "@/app/api/games/[code]/admin/voting/close/route";
import { POST as votePost } from "@/app/api/games/[code]/vote/route";
import { getDb } from "@/db";

let ip = 0;
type Handler = (req: Request, ctx: { params: Promise<{ code: string }> }) => Promise<Response>;
function call(handler: Handler, code: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const req = new Request("http://test/api/x", {
    method: opts.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": `10.2.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`,
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return handler(req, { params: Promise.resolve({ code }) });
}
beforeAll(async () => {
  await getDb();
});

type G = { code: string; st: string; players: { id: string; token: string; name: string }[] };
const setup = { mafiaCount: 2, boss: true, silent: true, specialMafia: false, cards: { detective: true, doctor: true, sniper: false, bomber: false }, doctorBlocksSniper: false, sniperShots: 1 };

async function game(n = 6): Promise<G> {
  const c = await (await call(createRoute as Handler, "", { method: "POST", body: { storytellerName: "Host", locale: "en" } })).json();
  const players: G["players"] = [];
  for (let i = 1; i <= n; i++) {
    const j = await (await call(joinRoute as Handler, c.code, { method: "POST", body: { name: `P${i}`, locale: "en" } })).json();
    players.push({ id: j.playerId, token: j.playerToken, name: `P${i}` });
  }
  const g = { code: c.code as string, st: c.storytellerToken as string, players };
  await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: setup });
  return g;
}
const start = (g: G) => call(startPost as Handler, g.code, { method: "POST", token: g.st });
const admin = async (g: G) => (await call(adminGet as Handler, g.code, { token: g.st })).json();
const me = async (g: G, i: number) => (await call(meRoute as Handler, g.code, { token: g.players[i].token })).json();
const settings = (g: G, body: object) => call(votingPut as Handler, g.code, { method: "PUT", token: g.st, body });
const open = (g: G) => call(openPost as Handler, g.code, { method: "POST", token: g.st });
const close = (g: G) => call(closePost as Handler, g.code, { method: "POST", token: g.st });
const vote = (g: G, i: number, targetId: string | null) => call(votePost as Handler, g.code, { method: "POST", token: g.players[i].token, body: { targetId } });

describe("player voting (v0.21)", () => {
  it("is off by default: no voting in player state, opening is refused", async () => {
    const g = await game();
    await start(g);
    expect((await admin(g)).voting.enabled).toBe(false);
    expect((await me(g, 0)).voting).toBeUndefined();
    expect((await open(g)).status).toBe(409);
    expect((await vote(g, 0, g.players[1].id)).status).toBe(409);
  });

  it("enabled in the lobby, opened in the round: votes change until close, counts for players and names for the storyteller", async () => {
    const g = await game();
    expect((await settings(g, { enabled: true })).status).toBe(200);
    await start(g);
    expect((await vote(g, 0, g.players[1].id)).status).toBe(409); // not open yet
    expect((await open(g)).status).toBe(200);
    expect((await vote(g, 0, g.players[1].id)).status).toBe(200);
    expect((await vote(g, 1, g.players[1].id)).status).toBe(200); // self vote allowed
    expect((await vote(g, 2, g.players[3].id)).status).toBe(200);
    expect((await vote(g, 2, g.players[1].id)).status).toBe(200); // change vote
    let a = await admin(g);
    expect(a.voting.open).toBe(true);
    expect(a.voting.voted).toBe(3);
    expect(a.voting.tally[0]).toMatchObject({ id: g.players[1].id, count: 3 });
    expect(a.voting.tally[0].voters.sort()).toEqual(["P1", "P2", "P3"]);
    expect(a.voting.missing.sort()).toEqual(["P4", "P5", "P6"]);
    expect(a.voting.leaders).toEqual([g.players[1].id]);
    const mine = await me(g, 2);
    expect(mine.voting.myVote).toBe(g.players[1].id);
    expect(mine.voting.tally[0].voters).toBeUndefined(); // players never see names
    expect(mine.voting.missing).toBeUndefined();
    expect((await close(g)).status).toBe(200);
    expect((await vote(g, 3, g.players[1].id)).status).toBe(409);
    a = await admin(g);
    expect(a.voting.open).toBe(false);
    expect(a.voting.active).toBe(true);
    expect(a.voting.voted).toBe(3);
    expect(a.voting.tally[0]).toMatchObject({ id: g.players[1].id, count: 3 });
  });

  it("a tie has no single leader", async () => {
    const g = await game();
    await settings(g, { enabled: true });
    await start(g);
    await open(g);
    await vote(g, 0, g.players[4].id);
    await vote(g, 1, g.players[5].id);
    const a = await admin(g);
    expect(a.voting.tie).toBe(true);
    expect(a.voting.leaders.length).toBe(2);
  });

  it("abstain is refused unless the storyteller allows it", async () => {
    const g = await game();
    await settings(g, { enabled: true });
    await start(g);
    await open(g);
    expect((await vote(g, 0, null)).status).toBe(400);
    await settings(g, { abstain: true });
    expect((await vote(g, 0, null)).status).toBe(200);
    expect((await vote(g, 0, null)).status).toBe(200);
    const a = await admin(g);
    expect(a.voting.abstained).toBe(1);
    expect(a.voting.voted).toBe(1);
    expect((await me(g, 0)).voting.myVote).toBeNull();
  });

  it("eliminated players cannot vote or be voted for", async () => {
    const g = await game();
    await settings(g, { enabled: true });
    await start(g);
    expect((await call(alivePost as Handler, g.code, { method: "POST", token: g.st, body: { playerId: g.players[5].id, alive: false } })).status).toBe(200);
    await open(g);
    expect((await vote(g, 5, g.players[0].id)).status).toBe(403);
    expect((await vote(g, 0, g.players[5].id)).status).toBe(400);
    const a = await admin(g);
    expect(a.voting.eligible).toBe(5);
    expect(a.voting.tally.map((t: { id: string }) => t.id)).not.toContain(g.players[5].id);
  });

  it("turning voting off closes it; opening again starts a fresh vote", async () => {
    const g = await game();
    await settings(g, { enabled: true });
    await start(g);
    await open(g);
    await vote(g, 0, g.players[1].id);
    await settings(g, { enabled: false });
    expect((await admin(g)).voting.open).toBe(false);
    expect((await vote(g, 1, g.players[2].id)).status).toBe(409);
    await settings(g, { enabled: true });
    await open(g);
    expect((await admin(g)).voting.voted).toBe(0);
  });

  it("only the storyteller controls voting; a bad token cannot vote", async () => {
    const g = await game();
    expect((await call(votingPut as Handler, g.code, { method: "PUT", token: g.players[0].token, body: { enabled: true } })).status).toBe(401);
    expect((await call(votePost as Handler, g.code, { method: "POST", token: "nope", body: { targetId: null } })).status).toBe(401);
  });
});
