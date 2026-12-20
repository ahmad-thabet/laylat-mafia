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
import { getDb } from "@/db";
import { activeWakeGroups, normalizeWakeOrder, resolveNight, type NightEntry, type NightPlayer } from "@/lib/game-logic";

// ---------- engine ----------
const P = (id: string, team: "mafia" | "citizens" = "citizens", alive = true): NightPlayer => ({ id, team, alive });
const cast = [P("boss", "mafia"), P("mafia2", "mafia"), P("doc"), P("det"), P("snip"), P("a"), P("b"), P("c")];
const E = (slot: NightEntry["slot"], actorId: string, targetId: string | null): NightEntry => ({ slot, actorId, targetId });
const run = (entries: NightEntry[], blocks = false, players = cast) => resolveNight(players, entries, { doctorBlocksSniper: blocks });
const died = (r: ReturnType<typeof run>) => r.deaths.map((d) => d.id).sort();

describe("resolveNight", () => {
  it("empty night: nothing happens", () => {
    const r = run([]);
    expect(r.deaths).toEqual([]);
    expect(r.silenced).toEqual([]);
  });
  it("kill kills", () => expect(died(run([E("kill", "boss", "a")]))).toEqual(["a"]));
  it("kill on a protected player: saved", () => {
    const r = run([E("protect", "doc", "a"), E("kill", "boss", "a")]);
    expect(r.deaths).toEqual([]);
    expect(r.saved).toEqual(["a"]);
  });
  it("protect on someone else does not help", () => expect(died(run([E("protect", "doc", "b"), E("kill", "boss", "a")]))).toEqual(["a"]));
  it("doctor protects himself", () => expect(run([E("protect", "doc", "doc"), E("kill", "boss", "doc")]).deaths).toEqual([]));
  it("skipped actions do nothing", () => expect(run([E("kill", "boss", null), E("protect", "doc", null)]).deaths).toEqual([]));
  it("kill on a dead player does nothing", () => {
    const ps = cast.map((p) => (p.id === "a" ? { ...p, alive: false } : p));
    expect(run([E("kill", "boss", "a")], false, ps).deaths).toEqual([]);
  });
  it("silence applies to an alive player", () => expect(run([E("silence", "boss", "a")]).silenced).toEqual(["a"]));
  it("silence on the player who dies tonight is dropped", () => {
    const r = run([E("kill", "boss", "a"), E("silence", "mafia2", "a")]);
    expect(r.silenced).toEqual([]);
    expect(died(r)).toEqual(["a"]);
  });
  it("a protected, silenced player is silenced", () => {
    const r = run([E("protect", "doc", "a"), E("kill", "boss", "a"), E("silence", "mafia2", "a")]);
    expect(r.silenced).toEqual(["a"]);
    expect(r.deaths).toEqual([]);
  });
  it("sniper hits mafia: mafia dies, sniper lives", () => {
    const r = run([E("shoot", "snip", "mafia2")]);
    expect(died(r)).toEqual(["mafia2"]);
    expect(r.shots[0].outcome).toBe("hit");
  });
  it("sniper misses a citizen: both die", () => {
    const r = run([E("shoot", "snip", "a")]);
    expect(died(r)).toEqual(["a", "snip"]);
    expect(r.shots[0].outcome).toBe("miss");
  });
  it("protected target, option off: sniper still kills a mafia", () => {
    expect(died(run([E("protect", "doc", "mafia2"), E("shoot", "snip", "mafia2")]))).toEqual(["mafia2"]);
  });
  it("protected citizen, option off: target and sniper die", () => {
    expect(died(run([E("protect", "doc", "a"), E("shoot", "snip", "a")]))).toEqual(["a", "snip"]);
  });
  it("protected target, option on: shot is blocked, nobody dies", () => {
    const r = run([E("protect", "doc", "a"), E("shoot", "snip", "a")], true);
    expect(r.deaths).toEqual([]);
    expect(r.shots[0].outcome).toBe("blocked");
  });
  it("protected mafia, option on: blocked", () => {
    expect(run([E("protect", "doc", "mafia2"), E("shoot", "snip", "mafia2")], true).deaths).toEqual([]);
  });
  it("option on does not change the mafia kill rule", () => {
    expect(died(run([E("kill", "boss", "a")], true))).toEqual(["a"]);
  });
  it("two kills on one target: one death", () => {
    const r = run([E("kill", "boss", "a"), E("shoot", "snip", "a")]);
    expect(r.deaths.filter((d) => d.id === "a")).toHaveLength(1);
  });
  it("dead actor still counts: the sniper dies in the same night and his kill stands", () => {
    const r = run([E("kill", "boss", "snip"), E("shoot", "snip", "mafia2")]);
    expect(died(r)).toEqual(["mafia2", "snip"]);
  });
  it("detective result: mafia and not mafia", () => {
    expect(run([E("check", "det", "boss")]).detective).toEqual([{ actorId: "det", targetId: "boss", isMafia: true }]);
    expect(run([E("check", "det", "a")]).detective[0].isMafia).toBe(false);
  });
  it("detective checks a player who dies the same night", () => {
    const r = run([E("kill", "boss", "a"), E("check", "det", "a")]);
    expect(r.detective[0].targetId).toBe("a");
    expect(died(r)).toEqual(["a"]);
  });
  it("detective killed the same night still gets his result", () => {
    const r = run([E("kill", "boss", "det"), E("check", "det", "boss")]);
    expect(r.detective[0].isMafia).toBe(true);
  });
  it("a miss on a player the mafia also kills: one death for the target plus the sniper", () => {
    expect(died(run([E("kill", "boss", "a"), E("shoot", "snip", "a")]))).toEqual(["a", "snip"]);
  });
  it("sniper killed by the mafia and also missing: still one death entry for him", () => {
    const r = run([E("kill", "boss", "snip"), E("shoot", "snip", "a")]);
    expect(r.deaths.filter((d) => d.id === "snip")).toHaveLength(1);
  });
  it("full night: protect, kill saved, silence, hit, check", () => {
    const r = run([E("protect", "doc", "a"), E("kill", "boss", "a"), E("silence", "mafia2", "b"), E("shoot", "snip", "mafia2"), E("check", "det", "c")]);
    expect(r.saved).toEqual(["a"]);
    expect(r.silenced).toEqual(["b"]);
    expect(died(r)).toEqual(["mafia2"]);
    expect(r.detective[0].isMafia).toBe(false);
  });
});

describe("wake order", () => {
  const roles = [
    { key: "mafia", team: "mafia" as const, wakesAtNight: true, nightOrder: 1, present: true },
    { key: "boss", team: "mafia" as const, wakesAtNight: false, nightOrder: null, present: true },
    { key: "detective", team: "citizens" as const, wakesAtNight: true, nightOrder: 3, present: true },
    { key: "doctor", team: "citizens" as const, wakesAtNight: true, nightOrder: 4, present: true },
    { key: "citizen", team: "citizens" as const, wakesAtNight: false, nightOrder: null, present: true },
  ];
  it("default order follows nightOrder, mafia first", () => {
    expect(normalizeWakeOrder([], roles)).toEqual([["mafia"], ["detective"], ["doctor"]]);
  });
  it("saved groups are kept, unknown keys dropped, new keys appended", () => {
    expect(normalizeWakeOrder([["doctor", "detective"], ["ghost"]], roles)).toEqual([["doctor", "detective"], ["mafia"]]);
  });
  it("groups with nobody alive are hidden", () => {
    const g = activeWakeGroups([["mafia"], ["detective", "doctor"], ["sniper"]], new Set(["mafia", "doctor"]));
    expect(g).toEqual([["mafia"], ["doctor"]]);
  });
});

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

describe("night log API", () => {
  it("lists one slot per acting player and rejects an early commit", async () => {
    const g = await game();
    const c = await cast9(g);
    expect(c.a.night.state).toBe("open");
    expect(c.a.night.slots.map((s: { slot: string }) => s.slot).sort()).toEqual(["check", "kill", "protect", "shoot", "silence"]);
    const r = await commit(g);
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe("NIGHT_INCOMPLETE");
  });

  it("logs, edits, deletes, commits and resolves the night", async () => {
    const g = await game();
    const c = await cast9(g);
    const [x, y, z] = c.cits;
    expect((await log(g, "kill", c.boss.id, x.id)).status).toBe(200);
    expect((await log(g, "kill", c.boss.id, y.id)).status).toBe(200); // edit
    expect((await log(g, "protect", c.doc.id, y.id)).status).toBe(200);
    expect((await log(g, "silence", c.silent.id, z.id)).status).toBe(200);
    expect((await log(g, "shoot", c.snip.id, null)).status).toBe(200);
    expect((await log(g, "check", c.det.id, c.boss.id)).status).toBe(200);
    expect((await call(actionDelete as Handler, g.code, { method: "DELETE", token: g.st, body: { slot: "silence", actorId: c.silent.id } })).status).toBe(200);
    expect((await commit(g)).status).toBe(409);
    await log(g, "silence", c.silent.id, z.id);
    expect((await commit(g)).status).toBe(200);
    const a = await admin(g);
    expect(a.night.state).toBe("committed");
    expect(a.night.result.deaths).toEqual([]);
    expect(a.night.result.saved.map((s: { id: string }) => s.id)).toEqual([y.id]);
    expect(a.night.result.silenced.map((s: { id: string }) => s.id)).toEqual([z.id]);
    expect(a.night.result.detective[0].isMafia).toBe(true);
    expect(a.players.find((p: { id: string; silenced: boolean }) => p.id === z.id).silenced).toBe(true);
    // double commit
    const again = await commit(g);
    expect(again.status).toBe(409);
    expect((await again.json()).error.code).toBe("NIGHT_LOCKED");
    expect(await admin(g)).toEqual(a);
  });

  it("kill resolves a death and undo restores the state", async () => {
    const g = await game();
    const c = await cast9(g);
    const x = c.cits[0];
    await log(g, "kill", c.boss.id, x.id);
    await log(g, "protect", c.doc.id, null);
    await log(g, "silence", c.silent.id, null);
    await log(g, "shoot", c.snip.id, c.cits[1].id);
    await log(g, "check", c.det.id, c.cits[2].id);
    expect((await commit(g)).status).toBe(200);
    let a = await admin(g);
    const dead = a.players.filter((p: { alive: boolean }) => !p.alive).map((p: { id: string }) => p.id).sort();
    expect(dead).toEqual([x.id, c.cits[1].id, c.snip.id].sort());
    expect(a.players.find((p: { id: string }) => p.id === c.snip.id).shotsLeft).toBe(1);
    expect((await undo(g)).status).toBe(200);
    a = await admin(g);
    expect(a.night.state).toBe("open");
    expect(a.players.every((p: { alive: boolean }) => p.alive)).toBe(true);
    expect(a.players.find((p: { id: string }) => p.id === c.snip.id).shotsLeft).toBe(2);
    expect(a.night.slots.every((s: { logged: boolean }) => s.logged)).toBe(true);
    expect((await undo(g)).status).toBe(409);
    expect(await admin(g)).toEqual(a);
  });

  it("undo is locked once the day starts, and the next night is numbered 2", async () => {
    const g = await game();
    const c = await cast9(g);
    for (const [slot, who] of [["kill", c.boss], ["protect", c.doc], ["silence", c.silent], ["shoot", c.snip], ["check", c.det]] as const) {
      await log(g, slot, who.id, null);
    }
    expect((await commit(g)).status).toBe(200);
    expect((await phase(g, "day")).status).toBe(200);
    expect((await undo(g)).status).toBe(409);
    expect((await phase(g, "night")).status).toBe(200);
    const a = await admin(g);
    expect(a.night.number).toBe(2);
    expect(a.night.state).toBe("open");
  });

  it("rejects the doctor protecting the same player twice, unless overridden", async () => {
    const g = await game();
    const c = await cast9(g);
    const [x] = c.cits;
    for (const [slot, who] of [["kill", c.boss], ["silence", c.silent], ["shoot", c.snip], ["check", c.det]] as const) await log(g, slot, who.id, null);
    await log(g, "protect", c.doc.id, x.id);
    await commit(g);
    await phase(g, "day");
    await phase(g, "night");
    const r = await log(g, "protect", c.doc.id, x.id);
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe("DOCTOR_REPEAT");
    expect((await log(g, "protect", c.doc.id, x.id, true)).status).toBe(200);
    expect((await log(g, "protect", c.doc.id, c.cits[1].id)).status).toBe(200);
  });

  it("validates actors and targets", async () => {
    const g = await game();
    const c = await cast9(g);
    expect((await log(g, "kill", c.doc.id, c.cits[0].id)).status).toBe(400); // not the killer
    expect((await log(g, "shoot", c.snip.id, c.snip.id)).status).toBe(400);
    expect((await log(g, "check", c.det.id, "00000000-0000-4000-8000-000000000000")).status).toBe(404);
    expect((await log(g, "kill", "not-a-uuid", null)).status).toBe(400);
  });

  it("only the storyteller can use the night routes", async () => {
    const g = await game();
    const c = await cast9(g);
    const pt = g.players[0].token;
    const call2 = (h: Handler, method: string, body?: unknown) => call(h, g.code, { method, token: pt, body });
    expect((await call2(actionPost as Handler, "POST", { slot: "kill", actorId: c.boss.id, targetId: null })).status).toBe(401);
    expect((await call2(commitPost as Handler, "POST")).status).toBe(401);
    expect((await call2(undoPost as Handler, "POST")).status).toBe(401);
    expect((await call2(wakePut as Handler, "PUT", { groups: [["mafia"]] })).status).toBe(401);
  });

  it("night routes refuse during the day", async () => {
    const g = await game();
    const c = await cast9(g);
    await phase(g, "day");
    const r = await log(g, "kill", c.boss.id, null);
    expect(r.status).toBe(409);
    expect((await r.json()).error.code).toBe("NOT_NIGHT");
  });

  it("a win after commit ends the round, and undo resumes it", async () => {
    const g = await game(5, { mafiaCount: 2, boss: true, silent: true, cards: { detective: false, doctor: false, sniper: false, bomber: false } });
    const c = await cast9(g);
    const [x, y] = c.cits;
    await log(g, "kill", c.boss.id, x.id);
    await log(g, "silence", c.silent.id, null);
    expect((await commit(g)).status).toBe(200);
    let a = await admin(g);
    expect(a.game.winner).toBe("mafia"); // 2 mafia vs 2 citizens
    void y;
    expect((await undo(g)).status).toBe(200);
    a = await admin(g);
    expect(a.game.winner).toBeNull();
    expect(a.game.phase).toBe("night");
    expect(a.players.every((p: { alive: boolean }) => p.alive)).toBe(true);
  });

  it("doctor-blocks-sniper changes the outcome through the API", async () => {
    const g = await game(9, { doctorBlocksSniper: true });
    const c = await cast9(g);
    const x = c.cits[0];
    await log(g, "kill", c.boss.id, null);
    await log(g, "silence", c.silent.id, null);
    await log(g, "protect", c.doc.id, x.id);
    await log(g, "shoot", c.snip.id, x.id);
    await log(g, "check", c.det.id, null);
    await commit(g);
    const a = await admin(g);
    expect(a.players.every((p: { alive: boolean }) => p.alive)).toBe(true);
    expect(a.night.result.shots[0].outcome).toBe("blocked");
  });
});

describe("wake order API", () => {
  it("saves a grouped order and returns active groups", async () => {
    const g = await game();
    let a = await admin(g);
    expect(a.wakeGroups[0]).toEqual(["mafia"]);
    const r = await call(wakePut as Handler, g.code, { method: "PUT", token: g.st, body: { groups: [["doctor", "detective"], ["mafia"]] } });
    expect(r.status).toBe(200);
    a = await admin(g);
    expect(a.wakeGroups[0]).toEqual(["doctor", "detective"]);
    expect(a.wakeGroups[1]).toEqual(["mafia"]);
  });
  it("rejects unknown keys", async () => {
    const g = await game();
    const r = await call(wakePut as Handler, g.code, { method: "PUT", token: g.st, body: { groups: [["nope"]] } });
    expect(r.status).toBe(400);
  });
});

describe("secrecy", () => {
  it("player payloads carry no night data, roles of others or results", async () => {
    const g = await game();
    const c = await cast9(g);
    await log(g, "kill", c.boss.id, c.cits[0].id);
    await log(g, "check", c.det.id, c.boss.id);
    for (const p of g.players) {
      const me = await (await call(meRoute as Handler, g.code, { token: p.token })).json();
      const txt = JSON.stringify(me);
      expect(txt).not.toMatch(/\"night\":|slots|isMafia|saved|deaths|targetId/);
      expect(me.players.every((q: Record<string, unknown>) => !("role" in q))).toBe(true);
    }
  });
});
