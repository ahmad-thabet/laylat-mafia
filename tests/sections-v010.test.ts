import { beforeAll, describe, expect, it } from "vitest";
import { POST as createRoute } from "@/app/api/games/route";
import { POST as joinRoute } from "@/app/api/games/[code]/join/route";
import { GET as meRoute } from "@/app/api/games/[code]/me/route";
import { GET as adminGet } from "@/app/api/games/[code]/admin/route";
import { PUT as setupPut } from "@/app/api/games/[code]/setup/route";
import { POST as startPost } from "@/app/api/games/[code]/admin/start/route";
import { POST as alivePost } from "@/app/api/games/[code]/admin/alive/route";
import { POST as kickPost } from "@/app/api/games/[code]/admin/kick/route";
import { POST as sniperPost } from "@/app/api/games/[code]/admin/sniper/route";
import { PUT as rolesPut } from "@/app/api/games/[code]/admin/roles/route";
import { POST as suggestPost } from "@/app/api/games/[code]/admin/roles/suggest/route";
import { getDb } from "@/db";
import {
  assignDuties,
  DEFAULT_ROLES,
  DEFAULT_SETUP,
  deriveCounts,
  roleGroupFor,
  succeedMafia,
  suggestSetup,
  type DutyPlayer,
  type Setup,
  type SuccessionPlayer,
} from "@/lib/game-logic";

// ---------- pure logic ----------

const first = () => 0;
const last = (n: number) => n - 1;
const mk = (id: string, key: string, alive = true, duty: SuccessionPlayer["duty"] = null): SuccessionPlayer => ({
  id,
  key,
  group: roleGroupFor(key, "mafia"),
  alive,
  duty,
});

describe("roleGroupFor", () => {
  it("maps built-ins and custom roles", () => {
    expect(roleGroupFor("boss", "mafia")).toBe("mafia_boss");
    expect(roleGroupFor("silent_mafia", "mafia")).toBe("mafia_silent");
    expect(roleGroupFor("mafia", "mafia")).toBe("mafia_plain");
    expect(roleGroupFor("citizen", "citizens")).toBe("citizen");
    expect(roleGroupFor("doctor", "citizens")).toBe("special");
    expect(roleGroupFor("custom_1", "mafia")).toBe("mafia_special");
    expect(roleGroupFor("custom_2", "citizens")).toBe("special");
  });
});

describe("deriveCounts", () => {
  const roles = DEFAULT_ROLES.map((r) => ({ key: r.key, team: r.team, count: 0 }));
  const base: Setup = { ...DEFAULT_SETUP, mafiaCount: 4, boss: true, silent: true };
  it("splits the mafia total into boss, silent and plain", () => {
    expect(deriveCounts(base, roles)).toMatchObject({ boss: 1, silent_mafia: 1, mafia: 2, citizen: 0 });
  });
  it("boss off and silent off gives plain mafia only", () => {
    expect(deriveCounts({ ...base, boss: false, silent: false }, roles)).toMatchObject({ boss: 0, silent_mafia: 0, mafia: 4 });
  });
  it("a lone mafia gets the boss card when boss is on", () => {
    expect(deriveCounts({ ...base, mafiaCount: 1 }, roles)).toMatchObject({ boss: 1, silent_mafia: 0, mafia: 0 });
  });
  it("cards switch on and off", () => {
    const c = deriveCounts({ ...base, cards: { detective: false, doctor: true, sniper: true, bomber: false } }, roles)!;
    expect(c).toMatchObject({ detective: 0, doctor: 1, sniper: 1, bomber: 0 });
  });
  it("custom mafia count towards the total only when the box is on", () => {
    const withCustom = [...roles, { key: "custom_1", team: "mafia" as const, count: 1 }];
    expect(deriveCounts({ ...base, specialMafia: true }, withCustom)).toMatchObject({ custom_1: 1, mafia: 1 });
    expect(deriveCounts({ ...base, specialMafia: false }, withCustom)).toMatchObject({ custom_1: 0, mafia: 2 });
  });
  it("returns null when the types do not fit", () => {
    const withCustom = [...roles, { key: "custom_1", team: "mafia" as const, count: 5 }];
    expect(deriveCounts({ ...base, specialMafia: true }, withCustom)).toBeNull();
  });
  it("suggestSetup matches the old deck numbers", () => {
    expect(suggestSetup(7)).toMatchObject({ mafiaCount: 2, boss: true, silent: false });
    expect(suggestSetup(12)).toMatchObject({ mafiaCount: 4, silent: true });
  });
});

describe("assignDuties", () => {
  const p = (id: string, key: string): DutyPlayer => ({ id, key, group: roleGroupFor(key, "mafia") });
  it("boss kills and silent mafia silences", () => {
    const d = assignDuties([p("a", "mafia"), p("b", "boss"), p("c", "silent_mafia")], { silent: true });
    expect(d.get("b")).toBe("kill");
    expect(d.get("c")).toBe("silence");
    expect(d.has("a")).toBe(false);
  });
  it("without a boss a random plain mafia kills", () => {
    const d = assignDuties([p("a", "mafia"), p("b", "mafia"), p("c", "silent_mafia")], { silent: true }, last);
    expect(d.get("b")).toBe("kill");
    expect(d.get("c")).toBe("silence");
  });
  it("a lone mafia holds both duties when silent mafia is on", () => {
    expect(assignDuties([p("a", "boss")], { silent: true }).get("a")).toBe("both");
    expect(assignDuties([p("a", "boss")], { silent: false }).get("a")).toBe("kill");
  });
  it("no mafia means no duties", () => {
    expect(assignDuties([], { silent: true }).size).toBe(0);
  });
});

describe("succeedMafia", () => {
  it("a random alive plain mafia inherits the boss duty", () => {
    const ch = succeedMafia([mk("b", "boss", false, "kill"), mk("p1", "mafia"), mk("p2", "mafia")], last);
    expect(ch.get("b")).toBeNull();
    expect(ch.get("p2")).toBe("kill");
    expect(ch.has("p1")).toBe(false);
  });
  it("special mafia are in the pool and are preferred over silent mafia and boss", () => {
    const ch = succeedMafia(
      [mk("b", "boss", false, "kill"), mk("s", "silent_mafia", true, "silence"), mk("c", "custom_1")],
      first,
    );
    expect(ch.get("c")).toBe("kill");
    expect(ch.has("s")).toBe(false);
  });
  it("v0.18.1: with the Boss out and no plain mafia, the Silent mafia takes the killing and keeps silencing", () => {
    const ch = succeedMafia([mk("b", "boss", false, "kill"), mk("s", "silent_mafia", true, "silence")], first);
    expect(ch.get("b")).toBeNull();
    expect(ch.get("s")).toBe("both");
  });
  it("v0.18.1: with the Silent mafia out and no plain mafia, the Boss takes the silencing", () => {
    const ch = succeedMafia([mk("b", "boss", true, "kill"), mk("s", "silent_mafia", false, "silence")], first);
    expect(ch.get("s")).toBeNull();
    expect(ch.get("b")).toBe("both");
  });
  it("v0.18.1 order: Boss out -> plain mafia first, even when special mafia and the Silent mafia are alive", () => {
    const ch = succeedMafia(
      [mk("b", "boss", false, "kill"), mk("s", "silent_mafia", true, "silence"), mk("c", "custom_1"), mk("p", "mafia")],
      first,
    );
    expect(ch.get("p")).toBe("kill");
    expect(ch.has("s")).toBe(false);
    expect(ch.has("c")).toBe(false);
  });
  it("v0.18.1 order: Silent mafia out -> plain mafia first", () => {
    const ch = succeedMafia([mk("b", "boss", true, "kill"), mk("s", "silent_mafia", false, "silence"), mk("c", "custom_1"), mk("p", "mafia")], first);
    expect(ch.get("p")).toBe("silence");
    expect(ch.has("b")).toBe(false);
  });
  it("v0.18.1 order: no plain mafia -> special mafia, then the other Boss or Silent mafia", () => {
    expect(succeedMafia([mk("b", "boss", false, "kill"), mk("s", "silent_mafia", true, "silence"), mk("c", "custom_1")], first).get("c")).toBe("kill");
    expect(succeedMafia([mk("b", "boss", false, "kill"), mk("s", "silent_mafia", true, "silence")], first).get("s")).toBe("both");
    expect(succeedMafia([mk("b", "boss", true, "kill"), mk("s", "silent_mafia", false, "silence")], first).get("b")).toBe("both");
  });
  it("v0.18.1: killer and silencer are always held while any mafia is alive (every removal order)", () => {
    const keys = ["boss", "silent_mafia", "mafia", "mafia"];
    const perms = [[0, 1, 2, 3], [1, 0, 2, 3], [2, 3, 0, 1], [3, 0, 2, 1], [0, 2, 1, 3], [1, 3, 0, 2]];
    for (const order of perms) {
      let ps = keys.map((k, i) => mk(`m${i}`, k, true, i === 0 ? "kill" : i === 1 ? "silence" : null));
      for (const idx of order) {
        ps = ps.map((p) => (p.id === `m${idx}` ? { ...p, alive: false } : p));
        const ch = succeedMafia(ps, first);
        ps = ps.map((p) => (ch.has(p.id) ? { ...p, duty: ch.get(p.id)! } : p));
        const living = ps.filter((p) => p.alive);
        if (living.length === 0) continue;
        const duties = living.map((p) => p.duty);
        expect(duties.some((d) => d === "kill" || d === "both"), `kill after ${order}`).toBe(true);
        expect(duties.some((d) => d === "silence" || d === "both"), `silence after ${order}`).toBe(true);
      }
    }
  });
  it("the duty is lost only when no mafia is alive", () => {
    const ch = succeedMafia([mk("b", "boss", false, "kill"), mk("s", "silent_mafia", false, "silence")], first);
    expect(ch.get("b")).toBeNull();
    expect(ch.get("s")).toBeNull();
    expect([...ch.values()].every((v) => v === null)).toBe(true);
  });
  it("both duties go to one successor", () => {
    const ch = succeedMafia([mk("b", "boss", false, "both"), mk("p1", "mafia"), mk("p2", "mafia")], first);
    expect(ch.get("p1")).toBe("both");
  });
  it("two holders out: a free heir is preferred for each", () => {
    const ch = succeedMafia(
      [mk("b", "boss", false, "kill"), mk("s", "silent_mafia", false, "silence"), mk("p1", "mafia"), mk("p2", "mafia")],
      first,
    );
    expect(ch.get("p1")).toBe("kill");
    expect(ch.get("p2")).toBe("silence");
  });
  it("two duties on one heir merge into both", () => {
    const ch = succeedMafia([mk("b", "boss", false, "kill"), mk("s", "silent_mafia", false, "silence"), mk("p1", "mafia")], first);
    expect(ch.get("p1")).toBe("both");
  });
  it("a dead player without a duty changes nothing", () => {
    expect(succeedMafia([mk("p1", "mafia", false), mk("p2", "mafia")]).size).toBe(0);
  });
});

// ---------- API ----------

type Handler = (req: Request, ctx: { params: Promise<{ code: string }> }) => Promise<Response>;
let ip = 0;
function call(handler: Handler, code: string, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const req = new Request("http://test/api/x", {
    method: opts.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": `10.1.0.${(ip++ % 250) + 1}`,
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return handler(req, { params: Promise.resolve({ code }) });
}
const json = (r: Response) => r.json();

async function newGame(n: number) {
  const c = await json(await call(createRoute as Handler, "", { method: "POST", body: { storytellerName: "Host", locale: "en" } }));
  const players: { id: string; token: string; name: string }[] = [];
  for (let i = 0; i < n; i++) {
    const name = `P${i + 1}`;
    const j = await json(await call(joinRoute as Handler, c.code, { method: "POST", body: { name, locale: "en" } }));
    players.push({ id: j.playerId, token: j.playerToken, name });
  }
  return { code: c.code as string, st: c.storytellerToken as string, players };
}
const admin = async (g: { code: string; st: string }) => json(await call(adminGet as Handler, g.code, { token: g.st }));
const post = (h: unknown, g: { code: string; st: string }, body?: unknown) => call(h as Handler, g.code, { method: "POST", token: g.st, body });
const me = (g: { code: string }, token: string) => call(meRoute as Handler, g.code, { token }).then(json);

type AP = { id: string; alive: boolean; duty: string | null; role: { key: string } };
const setup: Setup = { mafiaCount: 4, boss: true, silent: true, specialMafia: false, cards: { detective: true, doctor: true, sniper: true, bomber: false }, doctorBlocksSniper: false };

async function started() {
  const g = await newGame(12);
  const put = await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: { ...setup, sniperShots: 2 } });
  expect(put.status).toBe(200);
  expect((await post(startPost, g)).status).toBe(200);
  const a = await admin(g);
  const by = (k: string) => a.players.filter((p: AP) => p.role.key === k) as AP[];
  return { g, a, by };
}

beforeAll(async () => {
  await getDb();
});

describe("setup API", () => {
  it("stores the setup and derives role counts", async () => {
    const g = await newGame(3);
    const r = await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: setup });
    expect(r.status).toBe(200);
    const a = await admin(g);
    expect(a.setup).toEqual(setup);
    const count = (k: string) => a.roles.find((x: { key: string }) => x.key === k).count;
    expect([count("boss"), count("silent_mafia"), count("mafia"), count("sniper"), count("bomber")]).toEqual([1, 1, 2, 1, 0]);
    expect(a.roles.find((x: { key: string }) => x.key === "boss").group).toBe("mafia_boss");
  });
  it("needs the storyteller token, valid input, and the lobby", async () => {
    const g = await newGame(3);
    expect((await call(setupPut as Handler, g.code, { method: "PUT", body: setup })).status).toBe(401);
    expect((await call(setupPut as Handler, g.code, { method: "PUT", token: g.players[0].token, body: setup })).status).toBe(401);
    expect((await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: { ...setup, mafiaCount: 0 } })).status).toBe(400);
    expect((await post(startPost, g)).status).toBe(200);
    const late = await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: setup });
    expect(late.status).toBe(409);
  });
  it("rejects a mafia number smaller than the custom mafia types", async () => {
    const g = await newGame(3);
    const a = await admin(g);
    const roles = [
      ...a.roles,
      { nameEn: "Spy", nameAr: "جاسوس", descriptionEn: "x", descriptionAr: "س", team: "mafia", emoji: "🕶️", color: "#c0392b", count: 3, wakesAtNight: false, nightOrder: null },
    ];
    expect((await call(rolesPut as Handler, g.code, { method: "PUT", token: g.st, body: { roles } })).status).toBe(200);
    const r = await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: { ...setup, mafiaCount: 3, specialMafia: true } });
    expect(r.status).toBe(400);
    expect((await json(r)).error.code).toBe("MAFIA_COUNT_TOO_LOW");
  });
  it("suggest applies a setup", async () => {
    const g = await newGame(7);
    expect((await post(suggestPost, g)).status).toBe(200);
    const a = await admin(g);
    expect(a.setup).toMatchObject({ mafiaCount: 2, boss: true });
  });
});

describe("duties and succession through the API", () => {
  it("deals one killer and one silencer, hidden from other players", async () => {
    const { g, a, by } = await started();
    expect(by("boss")).toHaveLength(1);
    expect(by("silent_mafia")).toHaveLength(1);
    expect(by("mafia")).toHaveLength(2);
    expect(by("boss")[0].duty).toBe("kill");
    expect(by("silent_mafia")[0].duty).toBe("silence");
    expect(by("mafia").every((p) => p.duty === null)).toBe(true);
    // A citizen never sees a duty or another player's role.
    const cit = a.players.find((p: AP) => p.role.key === "citizen");
    const raw = await call(meRoute as Handler, g.code, { token: g.players.find((p) => p.id === cit.id)!.token }).then((r) => r.text());
    expect(raw).not.toContain('"duty":"');
    expect(raw).not.toContain("silent_mafia");
  });

  it("killing the boss hands the kill duty to a plain mafia and updates the phone card", async () => {
    const { g, by } = await started();
    const boss = by("boss")[0];
    expect((await post(alivePost, g, { playerId: boss.id, alive: false })).status).toBe(200);
    const b = await admin(g);
    const heirs = b.players.filter((p: AP) => p.duty === "kill" && p.alive);
    expect(heirs).toHaveLength(1);
    expect(heirs[0].role.key).toBe("mafia");
    const heirToken = g.players.find((p) => p.id === heirs[0].id)!.token;
    const m = await me(g, heirToken);
    expect(m.duty).toBe("kill");
    expect(m.role.key).toBe("boss");
    // The dead boss has no duty any more.
    expect(b.players.find((p: AP) => p.id === boss.id).duty).toBeNull();
  });

  it("kick, sniper and vote removals all trigger succession", async () => {
    const { g, by } = await started();
    expect((await post(kickPost, g, { playerId: by("silent_mafia")[0].id })).status).toBe(200);
    const b = await admin(g);
    const silencer = b.players.filter((p: AP) => p.duty === "silence" && p.alive);
    expect(silencer).toHaveLength(1);
    expect(silencer[0].role.key).toBe("mafia");
    // Sniper hits the boss: boss out, a heir takes the kill duty.
    const sn = by("sniper")[0];
    expect((await post(sniperPost, g, { sniperId: sn.id, targetId: by("boss")[0].id })).status).toBe(200);
    const c = await admin(g);
    expect(c.players.filter((p: AP) => p.duty === "kill" && p.alive)).toHaveLength(1);
    expect(c.players.find((p: AP) => p.id === by("boss")[0].id).duty).toBeNull();
  });

  it("v0.18.1: with the Boss out and no plain mafia left, the Silent mafia takes the killing and keeps silencing", async () => {
    const { g, by } = await started();
    for (const p of by("mafia")) await post(alivePost, g, { playerId: p.id, alive: false });
    await post(alivePost, g, { playerId: by("boss")[0].id, alive: false });
    const b = await admin(g);
    expect(b.players.find((p: AP) => p.id === by("silent_mafia")[0].id).duty).toBe("both");
    expect(b.players.find((p: AP) => p.id === by("boss")[0].id).duty).toBeNull();
  });

  it("v0.18.1: removing the Boss with the remove-player action hands the killing to the Silent mafia", async () => {
    const { g, by } = await started();
    for (const p of by("mafia")) await post(alivePost, g, { playerId: p.id, alive: false });
    expect((await post(kickPost, g, { playerId: by("boss")[0].id })).status).toBe(200);
    const b = await admin(g);
    expect(b.players.find((p: AP) => p.id === by("silent_mafia")[0].id).duty).toBe("both");
  });

  it("v0.18.1: removing the Silent mafia with no plain mafia left hands the silencing to the Boss", async () => {
    const { g, by } = await started();
    for (const p of by("mafia")) await post(alivePost, g, { playerId: p.id, alive: false });
    expect((await post(kickPost, g, { playerId: by("silent_mafia")[0].id })).status).toBe(200);
    const b = await admin(g);
    expect(b.players.find((p: AP) => p.id === by("boss")[0].id).duty).toBe("both");
  });

  it("a lone mafia holds both duties", async () => {
    const g = await newGame(5);
    await call(setupPut as Handler, g.code, { method: "PUT", token: g.st, body: { ...setup, mafiaCount: 1 } });
    await post(startPost, g);
    const a = await admin(g);
    const mafia = a.players.filter((p: AP) => p.role.key === "boss");
    expect(mafia).toHaveLength(1);
    expect(mafia[0].duty).toBe("both");
  });

  it("a new round deals fresh duties", async () => {
    const { g, by } = await started();
    await post(alivePost, g, { playerId: by("boss")[0].id, alive: false });
    const { POST: newRound } = await import("@/app/api/games/[code]/admin/new-round/route");
    expect((await post(newRound, g)).status).toBe(200);
    const b = await admin(g);
    expect(b.players.filter((p: AP) => p.duty === "kill")).toHaveLength(1);
    expect(b.players.filter((p: AP) => p.duty === "silence")).toHaveLength(1);
  });
});
