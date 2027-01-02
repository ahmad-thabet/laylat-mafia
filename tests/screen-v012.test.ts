import { beforeAll, describe, expect, it } from "vitest";
import { POST as createRoute } from "@/app/api/games/route";
import { POST as joinRoute } from "@/app/api/games/[code]/join/route";
import { GET as meRoute } from "@/app/api/games/[code]/me/route";
import { GET as adminGet } from "@/app/api/games/[code]/admin/route";
import { PUT as setupPut } from "@/app/api/games/[code]/setup/route";
import { PUT as wakePut } from "@/app/api/games/[code]/wake-order/route";
import { POST as actionPost, DELETE as actionDelete } from "@/app/api/games/[code]/night/actions/route";
import { POST as commitPost } from "@/app/api/games/[code]/night/commit/route";
import { POST as undoPost } from "@/app/api/games/[code]/night/undo/route";
import { POST as startPost } from "@/app/api/games/[code]/admin/start/route";
import { POST as phasePost } from "@/app/api/games/[code]/admin/phase/route";
import { getDb, schema } from "@/db";
import { eq } from "drizzle-orm";
import { GET as screenGet } from "@/app/api/screen/[code]/route";
import { POST as revealPost } from "@/app/api/games/[code]/night/reveal/route";
import { POST as regenPost } from "@/app/api/games/[code]/screen/regenerate/route";
import { PUT as styleRoute } from "@/app/api/games/[code]/screen/style/route";
import { POST as endGamePost } from "@/app/api/games/[code]/admin/end-game/route";

// ---------- API ----------
let ip = 0;
type Handler = (req: Request, ctx: { params: Promise<{ code: string }> }) => Promise<Response>;
function call(handler: Handler, code: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const req = new Request("http://test/api/x", {
    method: opts.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": `10.1.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`,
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
const setup = { mafiaCount: 2, boss: true, silent: true, specialMafia: false, cards: { detective: true, doctor: true, sniper: true, bomber: false }, doctorBlocksSniper: false, sniperShots: 2 };

async function game(n = 9, over: Partial<typeof setup> = {}): Promise<G> {
  const c = await (await call(createRoute as Handler, "", { method: "POST", body: { storytellerName: "Host", locale: "en" } })).json();
  const players: G["players"] = [];
  for (let i = 1; i <= n; i++) {
    const j = await (await call(joinRoute as Handler, c.code, { method: "POST", body: { name: `P${i}`, locale: "en" } })).json();
    players.push({ id: j.playerId, token: j.playerToken, name: `P${i}` });
  }
  const g = { code: c.code as string, st: c.storytellerToken as string, players };
  expect((await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: { ...setup, ...over } })).status).toBe(200);
  expect((await call(startPost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(200);
  return g;
}
const admin = async (g: G) => (await call(adminGet as Handler, g.code, { token: g.st })).json();
const log = (g: G, slot: string, actorId: string, targetId: string | null, override?: boolean) =>
  call(actionPost as Handler, g.code, { method: "POST", token: g.st, body: { slot, actorId, targetId, override } });
const commit = (g: G) => call(commitPost as Handler, g.code, { method: "POST", token: g.st });
const undo = (g: G) => call(undoPost as Handler, g.code, { method: "POST", token: g.st });
const phase = (g: G, p: string) => call(phasePost as Handler, g.code, { method: "POST", token: g.st, body: { phase: p } });

async function cast9(g: G) {
  const a = await admin(g);
  const by = (f: (p: { role: { key: string; team: string }; duty: string | null }) => boolean) => a.players.filter(f);
  return {
    a,
    boss: by((p) => p.role.key === "boss")[0],
    silent: by((p) => p.role.key === "silent_mafia")[0],
    doc: by((p) => p.role.key === "doctor")[0],
    det: by((p) => p.role.key === "detective")[0],
    snip: by((p) => p.role.key === "sniper")[0],
    cits: by((p) => p.role.key === "citizen"),
  };
}

const screen = (code: string, headers: Record<string, string> = {}) =>
  (screenGet as unknown as (r: Request, c: { params: Promise<{ code: string }> }) => Promise<Response>)(
    new Request("http://test/api/screen/x", { headers }),
    { params: Promise.resolve({ code }) },
  );
const reveal = (g: G) => call(revealPost as Handler, g.code, { method: "POST", token: g.st });
// `"night":` catches a leaked night object key; the public `"phase":"night"` value (announced out loud by the storyteller) does not match it.
const FORBIDDEN = /"role"|"night":|slots|isMafia|saved|detective|protect|targetId|duty|storytellerToken|"team"|silenceTarget/;
// v0.24: the whole screen payload is a fixed whitelist. `phase` and `style` are public (the storyteller announces the phase and picks the style).
const SCREEN_KEYS = ["alive", "end", "joinCode", "phase", "result", "round", "status", "style"];

async function fullLog(g: G, c: Awaited<ReturnType<typeof cast9>>, over: Record<string, string | null> = {}) {
  const t = (k: string, d: string | null) => (k in over ? over[k] : d);
  await log(g, "kill", c.boss.id, t("kill", null));
  await log(g, "silence", c.silent.id, t("silence", null));
  await log(g, "protect", c.doc.id, t("protect", null));
  await log(g, "shoot", c.snip.id, t("shoot", null));
  await log(g, "check", c.det.id, t("check", null));
}

describe("TV screen", () => {
  it("new games get a numbers-only 10-digit screen code", async () => {
    const g = await game();
    const a = await admin(g);
    expect(a.screenCode).toMatch(/^[0-9]{10}$/);
  });

  it("existing six-character screen links still work and regeneration issues ten digits", async () => {
    const g = await game();
    const db = await getDb();
    await db.update(schema.games).set({ screenCode: "ALB234" }).where(eq(schema.games.code, g.code));
    expect((await screen("ALB234")).status).toBe(200);
    expect((await call(regenPost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(200);
    const next = (await admin(g)).screenCode;
    expect(next).toMatch(/^[0-9]{10}$/);
    expect((await screen(next)).status).toBe(200);
    expect((await screen("ALB234")).status).toBe(404);
  });

  it("lobby: names only, then alive names only after the start", async () => {
    const c = await (await call(createRoute as Handler, "", { method: "POST", body: { storytellerName: "Host", locale: "en" } })).json();
    await call(joinRoute as Handler, c.code, { method: "POST", body: { name: "Zed", locale: "en" } });
    const code = (await (await call(adminGet as Handler, c.code, { token: c.storytellerToken })).json()).screenCode;
    const r = await screen(code);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(j.status).toBe("lobby");
    // v0.27: the join code is public (the Storyteller lobby prints it) and is what the TV QR points at.
    expect(j.joinCode).toBe(c.code);
    expect(j.joinCode).not.toBe(code);
    expect(j.alive).toEqual([{ name: "Zed", verified: false }]);
    expect(j.phase).toBe("lobby");
    expect(j.style).toBe("calm");
    expect(Object.keys(j).sort()).toEqual(SCREEN_KEYS);
    expect(JSON.stringify(j)).not.toMatch(FORBIDDEN);
  });

  it("v0.27: the join code reaches the screen in the lobby so the TV can show a scannable code", async () => {
    const c = await (await call(createRoute as Handler, "", { method: "POST", body: { storytellerName: "Host", locale: "en" } })).json();
    await call(joinRoute as Handler, c.code, { method: "POST", body: { name: "Zed", locale: "en" } });
    const code = (await (await call(adminGet as Handler, c.code, { token: c.storytellerToken })).json()).screenCode;
    const lobby = await (await screen(code)).json();
    expect(lobby).toMatchObject({ status: "lobby", joinCode: c.code });
    // The join code is the game code, never the TV screen code.
    expect(lobby.joinCode).not.toBe(code);
    expect(lobby.joinCode).toMatch(/^[A-Z2-9]{4}$/);
    // The TV shows it only while the lobby is open; the join route is what actually closes the door.
    const late = await call(joinRoute as Handler, c.code, { method: "POST", body: { name: "Zed", locale: "en" } });
    expect(late.status).toBe(409);
    expect((await late.json()).error.code).toBe("NAME_TAKEN");
  });

  it("secrecy: pending entries, an uncommitted and an unrevealed result never reach the screen or players", async () => {
    const g = await game();
    const c = await cast9(g);
    const code = c.a.screenCode as string;
    const before = await (await screen(code)).json();
    expect(before.alive).toHaveLength(9);
    // pending entries
    await fullLog(g, c, { kill: c.cits[0].id, silence: c.cits[1].id, check: c.boss.id, protect: c.cits[0].id });
    let j = await (await screen(code)).json();
    expect(JSON.stringify(j)).not.toMatch(FORBIDDEN);
    expect(j.alive).toHaveLength(9);
    expect(j.result).toBeNull();
    expect(Object.keys(j).sort()).toEqual(SCREEN_KEYS);
    // committed, not revealed: the death and the silence are not visible yet
    await fullLog(g, c, { kill: c.cits[2].id, silence: c.cits[1].id, check: c.boss.id, protect: c.cits[0].id });
    expect((await commit(g)).status).toBe(200);
    j = await (await screen(code)).json();
    expect(j.alive).toHaveLength(9);
    expect(j.result).toBeNull();
    expect(Object.keys(j).sort()).toEqual(SCREEN_KEYS);
    expect(JSON.stringify(j)).not.toMatch(FORBIDDEN);
    for (const p of g.players) {
      const me = await (await call(meRoute as Handler, g.code, { token: p.token })).json();
      expect(JSON.stringify(me)).not.toMatch(/\"night\":|isMafia|saved|deaths|slots/);
    }
    // revealed: deaths and silences only. No saves, no protection, no detective answer.
    expect((await reveal(g)).status).toBe(200);
    j = await (await screen(code)).json();
    expect(j.alive).toHaveLength(8);
    expect(j.result.deaths).toEqual([c.cits[2].name]);
    expect(j.result.silenced).toEqual([c.cits[1].name]);
    expect(Object.keys(j.result).sort()).toEqual(["deaths", "silenced"]);
    expect(Object.keys(j).sort()).toEqual(SCREEN_KEYS);
    expect(JSON.stringify(j)).not.toMatch(FORBIDDEN);
  });

  it("v0.24 style: storyteller switches calm/fun, players cannot, the screen reports it", async () => {
    const g = await game();
    const a = await admin(g);
    const code = a.screenCode as string;
    expect(await (await screen(code)).json()).toMatchObject({ style: "calm" });
    const stylePut = (token: string, body: unknown) =>
      (styleRoute as unknown as Handler)(
        new Request("http://test/api/x", {
          method: "PUT",
          headers: { "content-type": "application/json", "x-forwarded-for": `10.9.9.${(ip++ % 250) + 1}`, authorization: `Bearer ${token}` },
          body: JSON.stringify(body),
        }),
        { params: Promise.resolve({ code: g.code }) },
      );
    // a player token is not the storyteller
    expect((await stylePut(g.players[0].token, { style: "fun" })).status).not.toBe(200);
    expect((await stylePut(g.st, { style: "fun" })).status).toBe(200);
    expect(await (await screen(code)).json()).toMatchObject({ style: "fun" });
    expect((await admin(g)).screenStyle).toBe("fun");
    expect((await stylePut(g.st, { style: "opera" })).status).toBe(400);
    expect((await stylePut(g.st, { style: "calm" })).status).toBe(200);
    expect(await (await screen(code)).json()).toMatchObject({ style: "calm" });
  });

  it("a saved player is not shown as saved on the screen", async () => {
    const g = await game();
    const c = await cast9(g);
    await fullLog(g, c, { kill: c.cits[0].id, protect: c.cits[0].id });
    await commit(g);
    await reveal(g);
    const j = await (await screen(c.a.screenCode)).json();
    expect(j.result).toEqual({ deaths: [], silenced: [] });
    expect(j.alive).toHaveLength(9);
  });

  it("reveal: before commit, twice and undo after reveal are rejected", async () => {
    const g = await game();
    const c = await cast9(g);
    expect((await reveal(g)).status).toBe(409);
    await fullLog(g, c);
    await commit(g);
    expect((await reveal(g)).status).toBe(200);
    expect((await reveal(g)).status).toBe(409);
    expect((await undo(g)).status).toBe(409);
  });

  it("a win after the commit is hidden until the reveal, then the end screen shows winner and roles", async () => {
    const g = await game(5, { mafiaCount: 2, boss: true, silent: true, cards: { detective: false, doctor: false, sniper: false, bomber: false } });
    const c = await cast9(g);
    const before = await (await screen(c.a.screenCode)).json();
    await log(g, "kill", c.boss.id, c.cits[0].id);
    await log(g, "silence", c.silent.id, null);
    expect((await commit(g)).status).toBe(200);
    let j = await (await screen(c.a.screenCode)).json();
    expect(j).toEqual(before);
    expect(j.result).toBeNull();
    expect(j.end).toBeNull();
    expect(j.alive).toHaveLength(5);
    expect((await reveal(g)).status).toBe(200);
    j = await (await screen(c.a.screenCode)).json();
    expect(j.end.winner).toBe("mafia");
    expect(j.end.roles).toHaveLength(5);
    expect(j.end.roles.some((r: { team: string }) => r.team === "mafia")).toBe(true);
  });

  it("a wrong code, a malformed code and an ended game give the same 404", async () => {
    const g = await game();
    const code = (await admin(g)).screenCode as string;
    const wrong = await screen("AAAAAA");
    const bad = await screen("x");
    expect(wrong.status).toBe(404);
    const a = await wrong.text();
    expect(await bad.text()).toBe(a);
    expect((await call(endGamePost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(200);
    const ended = await screen(code);
    expect(ended.status).toBe(404);
    expect(await ended.text()).toBe(a);
  });

  it("the game code does not open the screen, and the screen code is not a game code", async () => {
    const g = await game();
    expect((await screen(g.code)).status).toBe(404);
  });

  it("ETag and 304 on an unchanged poll, new ETag after a change", async () => {
    const g = await game();
    const code = (await admin(g)).screenCode as string;
    const r1 = await screen(code);
    const tag = r1.headers.get("etag")!;
    expect(tag).toBeTruthy();
    expect(r1.headers.get("cache-control")).toMatch(/s-maxage/);
    expect((await screen(code, { "if-none-match": tag })).status).toBe(304);
    await phase(g, "day");
    const r2 = await screen(code, { "if-none-match": tag });
    expect(r2.status).toBe(200);
    expect(r2.headers.get("etag")).not.toBe(tag);
  });

  it("regenerate: the old code stops, the new one works, players cannot do it", async () => {
    const g = await game();
    const old = (await admin(g)).screenCode as string;
    expect((await call(regenPost as Handler, g.code, { method: "POST", token: g.players[0].token })).status).toBe(401);
    expect((await call(revealPost as Handler, g.code, { method: "POST", token: g.players[0].token })).status).toBe(401);
    expect((await call(regenPost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(200);
    const fresh = (await admin(g)).screenCode as string;
    expect(fresh).not.toBe(old);
    expect((await screen(old)).status).toBe(404);
    expect((await screen(fresh)).status).toBe(200);
  });
});
