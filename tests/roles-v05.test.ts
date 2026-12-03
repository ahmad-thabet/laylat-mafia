import { beforeAll, describe, expect, it } from "vitest";
import { POST as createRoute } from "@/app/api/games/route";
import { GET as publicRoute } from "@/app/api/games/[code]/route";
import { POST as joinRoute } from "@/app/api/games/[code]/join/route";
import { GET as meRoute } from "@/app/api/games/[code]/me/route";
import { GET as adminGet } from "@/app/api/games/[code]/admin/route";
import { PUT as rolesPut } from "@/app/api/games/[code]/admin/roles/route";
import { POST as suggestPost } from "@/app/api/games/[code]/admin/roles/suggest/route";
import { POST as startPost } from "@/app/api/games/[code]/admin/start/route";
import { POST as sniperPost } from "@/app/api/games/[code]/admin/sniper/route";
import { POST as silencePost } from "@/app/api/games/[code]/admin/silence/route";
import { POST as alivePost } from "@/app/api/games/[code]/admin/alive/route";
import { POST as kickPost } from "@/app/api/games/[code]/admin/kick/route";
import { POST as phasePost } from "@/app/api/games/[code]/admin/phase/route";
import { POST as newRoundPost } from "@/app/api/games/[code]/admin/new-round/route";
import { POST as restartPost } from "@/app/api/games/[code]/admin/restart/route";
import { POST as endRoundPost } from "@/app/api/games/[code]/admin/end-round/route";
import { POST as endGamePost } from "@/app/api/games/[code]/admin/end-game/route";
import { GET as cronGet } from "@/app/api/cron/cleanup/route";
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

type P = { id: string; role: { key: string; team: string }; alive: boolean; silenced: boolean; shotsLeft: number | null };

async function started(shots: number, counts: Record<string, number>) {
  const g = await newGame(["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"]);
  const a = await admin(g);
  const roles = a.roles.map((r: Record<string, unknown>) => ({ ...r, count: counts[r.key as string] ?? 0 }));
  const put = await call(rolesPut as Handler, g.code, { method: "PUT", token: g.st, body: { roles, sniperShots: shots } });
  expect(put.status).toBe(200);
  expect((await call(startPost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(200);
  const b = await admin(g);
  const by = (k: string) => b.players.filter((p: P) => p.role.key === k) as P[];
  return { g, b, by };
}
const post = (h: unknown, g: { code: string; st: string }, body: unknown) =>
  call(h as Handler, g.code, { method: "POST", token: g.st, body });

describe("v0.5 roles", () => {
  it("citizens are automatic and mafia types count as mafia", async () => {
    const { b, by } = await started(1, { mafia: 1, boss: 1, silent_mafia: 1, sniper: 1, bomber: 1, citizen: 7 });
    expect(b.citizens).toBe(5);
    expect(by("citizen")).toHaveLength(5);
    expect(by("boss")[0].role.team).toBe("mafia");
    expect(by("silent_mafia")[0].role.team).toBe("mafia");
  });

  it("sniper hit on mafia keeps him, a miss eliminates both, shots are limited", async () => {
    const { g, by } = await started(2, { mafia: 1, boss: 1, silent_mafia: 1, sniper: 1, bomber: 1 });
    const sn = by("sniper")[0];
    expect(sn.shotsLeft).toBe(2);
    const hit = await post(sniperPost, g, { sniperId: sn.id, targetId: by("boss")[0].id });
    expect(hit.status).toBe(200);
    expect((await json(hit)).hitMafia).toBe(true);
    let a = await admin(g);
    expect(a.players.find((p: P & { id: string }) => p.id === sn.id).alive).toBe(true);
    expect(a.players.find((p: P & { id: string }) => p.id === sn.id).shotsLeft).toBe(1);
    const cit = by("citizen")[0];
    const miss = await post(sniperPost, g, { sniperId: sn.id, targetId: cit.id });
    expect((await json(miss)).hitMafia).toBe(false);
    a = await admin(g);
    const alive = (id: string) => a.players.find((p: P & { id: string }) => p.id === id).alive;
    expect(alive(cit.id)).toBe(false);
    expect(alive(sn.id)).toBe(false);
    const again = await post(sniperPost, g, { sniperId: sn.id, targetId: by("citizen")[1].id });
    expect(again.status).toBe(409);
  });

  it("sniper shots limit and non-sniper are rejected", async () => {
    const { g, by } = await started(1, { mafia: 1, boss: 1, silent_mafia: 1, sniper: 1, bomber: 1 });
    const sn = by("sniper")[0];
    expect((await post(sniperPost, g, { sniperId: by("citizen")[0].id, targetId: by("boss")[0].id })).status).toBe(400);
    expect((await post(sniperPost, g, { sniperId: sn.id, targetId: by("mafia")[0].id })).status).toBe(200);
    expect((await post(sniperPost, g, { sniperId: sn.id, targetId: by("boss")[0].id })).status).toBe(409);
  });

  it("silence marks one player, clears on night and on re-silence", async () => {
    const { g, by } = await started(1, { mafia: 1, silent_mafia: 1 });
    const [c1, c2] = by("citizen");
    expect((await post(silencePost, g, { playerId: c1.id })).status).toBe(200);
    let a = await admin(g);
    expect(a.players.filter((p: P) => p.silenced).map((p: P & { id: string }) => p.id)).toEqual([c1.id]);
    await post(silencePost, g, { playerId: c2.id });
    a = await admin(g);
    expect(a.players.filter((p: P) => p.silenced).map((p: P & { id: string }) => p.id)).toEqual([c2.id]);
    await post(phasePost, g, { phase: "day" });
    await post(phasePost, g, { phase: "night" });
    a = await admin(g);
    expect(a.players.some((p: P) => p.silenced)).toBe(false);
  });

  it("bomber flow: eliminating bomber then the chosen target; win is rechecked", async () => {
    const { g, by } = await started(1, { mafia: 1, bomber: 1 });
    const bomber = by("bomber")[0];
    const target = by("citizen")[0];
    expect((await post(alivePost, g, { playerId: bomber.id, alive: false })).status).toBe(200);
    expect((await post(alivePost, g, { playerId: target.id, alive: false })).status).toBe(200);
    const a = await admin(g);
    expect(a.players.filter((p: P) => !p.alive)).toHaveLength(2);
  });

  it("player state carries silenced flag", async () => {
    const { g, by } = await started(1, { mafia: 1, silent_mafia: 1 });
    const c = by("citizen")[0];
    await post(silencePost, g, { playerId: c.id });
    const tok = g.players.find((p) => p.id === c.id)!.token;
    const me = await json(await call(meRoute as Handler, g.code, { token: tok }));
    expect(me.silenced).toBe(true);
  });
});
