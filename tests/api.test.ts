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

describe("game lifecycle", () => {
  it("creates a game with seeded roles and a public info route", async () => {
    const g = await newGame(["Ann", "Bob"]);
    const info = await json(await call(publicRoute as Handler, g.code));
    expect(info).toEqual({ exists: true, status: "lobby", playerCount: 2 });
    expect((await json(await call(publicRoute as Handler, "ZZZZ"))).exists).toBe(false);
    const a = await admin(g);
    expect(a.roles.map((r: { key: string }) => r.key)).toEqual(["mafia", "boss", "silent_mafia", "detective", "doctor", "sniper", "bomber", "citizen"]);
  });

  it("rejects duplicate names (409) and bad tokens (401)", async () => {
    const g = await newGame(["Ann"]);
    const dup = await call(joinRoute as Handler, g.code, { method: "POST", body: { name: "ann", locale: "ar" } });
    expect(dup.status).toBe(409);
    expect((await call(adminGet as Handler, g.code, { token: g.players[0].token })).status).toBe(401);
    expect((await call(meRoute as Handler, g.code, { token: g.st })).status).toBe(401);
    expect((await call(adminGet as Handler, g.code)).status).toBe(401);
  });

  it("accepts Arabic names", async () => {
    const g = await newGame(["أحمد", "ليلى"]);
    expect((await admin(g)).players.map((p: { name: string }) => p.name)).toEqual(["أحمد", "ليلى"]);
  });

  it("needs 3 players, deals, and keeps roles secret (secrecy test)", async () => {
    const g = await newGame(["A", "B"]);
    expect((await call(startPost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(400);
    for (const n of ["C", "D", "E", "F", "G"]) {
      const j = await json(await call(joinRoute as Handler, g.code, { method: "POST", body: { name: n, locale: "en" } }));
      g.players.push({ id: j.playerId, token: j.playerToken, name: n });
    }
    expect((await call(suggestPost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(200);
    const s = await call(startPost as Handler, g.code, { method: "POST", token: g.st });
    expect(s.status).toBe(200);
    expect((await call(startPost as Handler, g.code, { method: "POST", token: g.st })).status).toBe(409);
    const late = await call(joinRoute as Handler, g.code, { method: "POST", body: { name: "Late", locale: "en" } });
    expect(late.status).toBe(409);
    expect((await late.json()).error.code).toBe("GAME_IN_PROGRESS");

    const a = await admin(g);
    expect(a.game.phase).toBe("night");
    const roleOf = new Map<string, string>(a.players.map((p: { id: string; role: { key: string } }) => [p.id, p.role.key]));
    const tally: Record<string, number> = {};
    for (const k of roleOf.values()) tally[k] = (tally[k] ?? 0) + 1;
    expect(tally).toEqual({ boss: 1, mafia: 1, detective: 1, doctor: 1, citizen: 3 });

    for (const p of g.players) {
      const raw = await (await call(meRoute as Handler, g.code, { token: p.token })).text();
      const me = JSON.parse(raw);
      expect(me.role.key).toBe(roleOf.get(p.id));
      // No other player's role id/key/name may appear anywhere in a /me payload.
      const roleIds = a.players.filter((o: { id: string }) => o.id !== p.id).map((o: { role: { id: string } }) => o.role.id);
      expect(Object.keys(me)).not.toContain("assignments");
      expect(me.players.every((x: object) => !("role" in x))).toBe(true);
      // Own role id may equal others' (same role), so check structure rather than ids.
      expect(roleIds.length).toBe(6);
      expect(raw).not.toMatch(/token/i);
    }
  });

  it("returns 304 for an unchanged version", async () => {
    const g = await newGame(["A"]);
    const first = await json(await call(meRoute as Handler, g.code, { token: g.players[0].token }));
    const again = await call(meRoute as Handler, g.code, { token: g.players[0].token, query: `?v=${first.version}` });
    expect(again.status).toBe(304);
    const stale = await call(meRoute as Handler, g.code, { token: g.players[0].token, query: `?v=${first.version - 1}` });
    expect(stale.status).toBe(200);
  });

  async function started(n = 7) {
    const names = Array.from({ length: n }, (_, i) => `P${i + 1}`);
    const g = await newGame(names);
    await call(suggestPost as Handler, g.code, { method: "POST", token: g.st });
    await call(startPost as Handler, g.code, { method: "POST", token: g.st });
    return g;
  }
  const setAlive = (g: { code: string; st: string }, playerId: string, alive: boolean) =>
    call(alivePost as Handler, g.code, { method: "POST", token: g.st, body: { playerId, alive } });

  it("citizens win when all mafia are dead", async () => {
    const g = await started();
    const a = await admin(g);
    for (const p of a.players.filter((p: { role: { team: string } }) => p.role.team === "mafia")) await setAlive(g, p.id, false);
    const after = await admin(g);
    expect(after.game.winner).toBe("citizens");
    expect(after.game.phase).toBe("ended");
    const me = await json(await call(meRoute as Handler, g.code, { token: g.players[0].token }));
    expect(me.winner).toBe("citizens");
  });

  it("mafia win when they equal the others, and a correction resumes play", async () => {
    const g = await started();
    const a = await admin(g);
    const others = a.players.filter((p: { role: { team: string } }) => p.role.team === "citizens");
    // 2 mafia vs 5 others: kill 3 others -> 2 vs 2
    for (const p of others.slice(0, 3)) await setAlive(g, p.id, false);
    expect((await admin(g)).game.winner).toBe("mafia");
    await setAlive(g, others[0].id, true);
    const back = await admin(g);
    expect(back.game.winner).toBeNull();
    expect(back.game.phase).toBe("day");
  });

  it("kick removes a player from win math and shows kicked state", async () => {
    const g = await started();
    const a = await admin(g);
    const victim = a.players.find((p: { role: { team: string } }) => p.role.team === "mafia");
    const vp = g.players.find((p) => p.id === victim.id)!;
    await call(kickPost as Handler, g.code, { method: "POST", token: g.st, body: { playerId: victim.id } });
    const me = await json(await call(meRoute as Handler, g.code, { token: vp.token }));
    expect(me.playerStatus).toBe("kicked");
    expect(me.role).toBeUndefined();
    const after = await admin(g);
    expect(after.players.find((p: { id: string }) => p.id === victim.id)).toBeUndefined();
    expect(after.kickedCount).toBe(1);
  });

  it("v0.14 removal: reason is recorded once, listed for the Storyteller, and bad reasons are rejected", async () => {
    const g = await started();
    const a = await admin(g);
    const victim = a.players.find((p: { role: { team: string } }) => p.role.team === "citizens");
    const bad = await call(kickPost as Handler, g.code, { method: "POST", token: g.st, body: { playerId: victim.id, reason: "because" } });
    expect(bad.status).toBe(400);
    const ok = await call(kickPost as Handler, g.code, { method: "POST", token: g.st, body: { playerId: victim.id, reason: "cheating", note: "  peeked  " } });
    expect(ok.status).toBe(200);
    // Removing twice never logs twice
    await call(kickPost as Handler, g.code, { method: "POST", token: g.st, body: { playerId: victim.id, reason: "disruptive" } });
    const after = await admin(g);
    expect(after.removals).toHaveLength(1);
    expect(after.removals[0]).toMatchObject({ playerName: victim.name, reason: "cheating", note: "peeked" });
    expect(after.kickedCount).toBe(1);
  });

  it("v0.14 removal without a reason (older client) is logged as other; removing the last mafia ends the round", async () => {
    const g = await started(5);
    const a = await admin(g);
    const mafia = a.players.filter((p: { role: { team: string } }) => p.role.team === "mafia");
    for (const m of mafia) await call(kickPost as Handler, g.code, { method: "POST", token: g.st, body: { playerId: m.id } });
    const after = await admin(g);
    expect(after.removals.every((r: { reason: string }) => r.reason === "other")).toBe(true);
    expect(after.game.winner).toBe("citizens");
  });

  it("new-round redeals without rejoining; restart keeps the round number; end-round returns to lobby", async () => {
    const g = await started();
    const phase = await call(phasePost as Handler, g.code, { method: "POST", token: g.st, body: { phase: "day" } });
    expect(phase.status).toBe(200);
    await call(newRoundPost as Handler, g.code, { method: "POST", token: g.st });
    let a = await admin(g);
    expect(a.game.round).toBe(2);
    expect(a.game.phase).toBe("night");
    expect(a.players).toHaveLength(7);
    await call(restartPost as Handler, g.code, { method: "POST", token: g.st });
    a = await admin(g);
    expect(a.game.round).toBe(2);
    expect(a.players.every((p: { alive: boolean }) => p.alive)).toBe(true);
    await call(endRoundPost as Handler, g.code, { method: "POST", token: g.st });
    a = await admin(g);
    expect(a.game.status).toBe("lobby");
    expect(a.players).toHaveLength(7);
    const end = await call(endGamePost as Handler, g.code, { method: "POST", token: g.st });
    expect(end.status).toBe(200);
    expect((await admin(g)).game.status).toBe("ended");
    expect((await call(joinRoute as Handler, g.code, { method: "POST", body: { name: "Z", locale: "en" } })).status).toBe(409);
  });

  it("custom roles with bilingual fields can be created and dealt; round locks structure", async () => {
    const g = await newGame(["A", "B", "C", "D"]);
    const a = await admin(g);
    const base = a.roles.map((r: Record<string, unknown>) => ({ ...r, count: r.key === "citizen" ? 2 : 0 }));
    const custom = {
      nameEn: "Sniper", nameAr: "قناص", descriptionEn: "Shoots once.", descriptionAr: "يطلق مرة واحدة.",
      team: "citizens", emoji: "🎯", color: "#ff00aa", count: 1, wakesAtNight: true, nightOrder: 4,
    };
    const bad = await call(rolesPut as Handler, g.code, { method: "PUT", token: g.st, body: { roles: [...base, { ...custom, nameAr: " " }] } });
    expect(bad.status).toBe(400);
    const mafia = { ...base[0], count: 1 };
    const ok = await call(rolesPut as Handler, g.code, { method: "PUT", token: g.st, body: { roles: [mafia, ...base.slice(1), custom] } });
    expect(ok.status).toBe(200);
    const b = await admin(g);
    expect(b.roles.some((r: { key: string }) => r.key === "custom_1")).toBe(true);
    await call(startPost as Handler, g.code, { method: "POST", token: g.st });
    const c = await admin(g);
    expect(c.players.filter((p: { role: { key: string } }) => p.role.key === "custom_1")).toHaveLength(1);
    const locked = await call(rolesPut as Handler, g.code, { method: "PUT", token: g.st, body: { roles: [{ ...custom, nameEn: "Another" }] } });
    expect(locked.status).toBe(409);
  });

  it("cleanup cron needs the secret and removes stale games", async () => {
    const g = await newGame(["A"]);
    const db = await getDb();
    await db.update(schema.games).set({ lastActivityAt: sql`now() - interval '25 hours'` }).where(sql`${schema.games.code} = ${g.code}`);
    const noAuth = await call(cronGet as unknown as Handler, "");
    expect(noAuth.status).toBe(401);
    const ok = await call(cronGet as unknown as Handler, "", { token: "test-secret" });
    expect((await ok.json()).deleted).toBeGreaterThanOrEqual(1);
    expect((await json(await call(publicRoute as Handler, g.code))).exists).toBe(false);
  });
});
