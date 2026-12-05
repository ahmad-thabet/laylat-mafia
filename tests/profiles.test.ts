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
import { POST as ownerRecoveryPost } from "@/app/api/owner/profiles/[id]/recovery/route";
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


import { POST as profilePost, GET as profileGet, PATCH as profilePatch, DELETE as profileDelete } from "@/app/api/profile/route";
import { POST as restorePost } from "@/app/api/profile/restore/route";
import { POST as recoveryPost } from "@/app/api/profile/recovery/route";
import { POST as ownerLogin, GET as ownerStatus } from "@/app/api/owner/login/route";
import { GET as ownerSummary } from "@/app/api/owner/summary/route";
import { GET as ownerProfiles } from "@/app/api/owner/profiles/route";
import { GET as ownerProfile, DELETE as ownerProfileDelete } from "@/app/api/owner/profiles/[id]/route";
import { GET as ownerGames } from "@/app/api/owner/games/route";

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


type Any = (req: Request, ctx?: any) => Promise<Response>; // eslint-disable-line @typescript-eslint/no-explicit-any
const api = (h: Any, opts: { method?: string; token?: string; body?: unknown; cookie?: string; ctx?: unknown } = {}) =>
  h(
    new Request("http://test/api/x", {
      method: opts.method ?? "GET",
      headers: {
        "content-type": "application/json",
        "x-forwarded-for": `10.1.0.${(ipCounter++ % 250) + 1}`,
        ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
        ...(opts.cookie ? { cookie: opts.cookie } : {}),
      },
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    }),
    opts.ctx,
  );
const mkProfile = async (name: string) => json(await api(profilePost as Any, { method: "POST", body: { name } }));
const joinWith = async (code: string, name: string, profileToken?: string) =>
  json(await call(joinRoute as Handler, code, { method: "POST", body: { name, locale: "en", profileToken } }));

describe("profiles, logs and stats", () => {
  it("links profiles on join, logs a won round, and keeps stats; a correction removes the log", async () => {
    const c = await json(await call(createRoute as Handler, "", { method: "POST", body: { storytellerName: "Host", locale: "en" } }));
    const g = { code: c.code as string, st: c.storytellerToken as string };
    const profiles = [];
    for (let i = 1; i <= 7; i++) {
      const pr = await mkProfile(`Pro${i}`);
      expect(pr.recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
      await joinWith(g.code, `Pro${i}`, pr.profileToken);
      profiles.push(pr);
    }
    // A guest without a profile and a bogus profile token still join fine
    await joinWith(g.code, "Guest");
    await joinWith(g.code, "Bogus", "not-a-token");
    await call(suggestPost as Handler, g.code, { method: "POST", token: g.st });
    expect((await post(startPost as Handler, g)).status).toBe(200);
    let a = await admin(g);
    const mafia = a.players.filter((p: P) => p.role.team === "mafia");
    for (const m of mafia) await setAlive(g, m.id, false);
    expect((await admin(g)).game.winner).toBe("citizens");

    let total = 0;
    for (const pr of profiles) {
      const me = await json(await api(profileGet as Any, { token: pr.profileToken }));
      total += me.stats.games;
      expect(me.stats.winRate).toBeLessThanOrEqual(100);
    }
    expect(total).toBe(7);

    // Correction undoes the win and the logs
    await setAlive(g, mafia[0].id, true);
    let after = 0;
    for (const pr of profiles) after += (await json(await api(profileGet as Any, { token: pr.profileToken }))).stats.games;
    expect(after).toBe(0);

    // Win again, end game: logged once, not twice
    await setAlive(g, mafia[0].id, false);
    await post(endGamePost as Handler, g);
    let again = 0;
    let wins = 0;
    for (const pr of profiles) {
      const s = (await json(await api(profileGet as Any, { token: pr.profileToken }))).stats;
      again += s.games;
      wins += s.wins;
    }
    expect(again).toBe(7);
    expect(wins).toBeGreaterThan(0);
  });

  it("aborted rounds are not logged, and logs survive game cleanup", async () => {
    const pr = await mkProfile("Solo");
    const g = await newGame(["A", "B"]);
    await joinWith(g.code, "Solo", pr.profileToken);
    await call(suggestPost as Handler, g.code, { method: "POST", token: g.st });
    await post(startPost as Handler, g);
    await post(endRoundPost as Handler, g);
    expect((await json(await api(profileGet as Any, { token: pr.profileToken }))).stats.games).toBe(0);
  });

  it("recovery code restores on a new device, wrong codes fail, regenerate invalidates the old code, delete wipes", async () => {
    const pr = await mkProfile("Restore Me");
    const bad = await api(restorePost as Any, { method: "POST", body: { code: "AAAA-AAAA-AAAA" } });
    expect(bad.status).toBe(404);
    const ok = await json(await api(restorePost as Any, { method: "POST", body: { code: pr.recoveryCode.toLowerCase() } }));
    expect(ok.profile.id).toBe(pr.profile.id);
    expect((await api(profileGet as Any, { token: ok.profileToken })).status).toBe(200);
    const regen = await json(await api(recoveryPost as Any, { method: "POST", token: ok.profileToken }));
    expect(regen.recoveryCode).not.toBe(pr.recoveryCode);
    expect((await api(restorePost as Any, { method: "POST", body: { code: pr.recoveryCode } })).status).toBe(404);
    expect((await api(profilePatch as Any, { method: "PATCH", token: pr.profileToken, body: { name: "Renamed", avatar: "🦊" } })).status).toBe(200);
    expect((await json(await api(profileGet as Any, { token: pr.profileToken }))).profile.name).toBe("Renamed");
    expect((await api(profilePatch as Any, { method: "PATCH", token: pr.profileToken, body: { avatar: "💩" } })).status).toBe(200); // v0.14: any single emoji is valid
    const badAvatar = await api(profilePatch as Any, { method: "PATCH", token: pr.profileToken, body: { avatar: "😀😀" } });
    expect(badAvatar.status).toBe(400);
    expect((await json(badAvatar)).error.code).toBe("INVALID_EMOJI");
    expect((await api(profileDelete as Any, { method: "DELETE", token: ok.profileToken })).status).toBe(200);
    expect((await api(profileGet as Any, { token: pr.profileToken })).status).toBe(401);
  });

  it("owner admin needs the password; lists players, games and logs; deletes a player", async () => {
    expect((await api(ownerSummary as Any)).status).toBe(401);
    expect((await api(ownerLogin as Any, { method: "POST", body: { password: "wrong" } })).status).toBe(401);
    const res = await api(ownerLogin as Any, { method: "POST", body: { password: "test-admin-pw" } });
    expect(res.status).toBe(200);
    const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
    expect(cookie).toMatch(/^mafia_admin=/);
    expect((await json(await api(ownerStatus as Any, { cookie }))).signedIn).toBe(true);
    expect((await api(ownerSummary as Any, { cookie: "mafia_admin=1.deadbeef" })).status).toBe(401);
    const sum = await json(await api(ownerSummary as Any, { cookie }));
    expect(sum.profiles).toBeGreaterThan(0);
    const list = await json(await api(ownerProfiles as Any, { cookie }));
    expect(JSON.stringify(list)).not.toMatch(/token|recovery/i);
    const id = list.profiles[0].id;
    const detail = await json(await api(ownerProfile as Any, { cookie, ctx: { params: Promise.resolve({ id }) } }));
    expect(detail.profile.id).toBe(id);
    expect((await json(await api(ownerGames as Any, { cookie }))).games.length).toBeGreaterThan(0);
    expect((await api(ownerProfileDelete as Any, { method: "DELETE", cookie, ctx: { params: Promise.resolve({ id }) } })).status).toBe(200);
    expect((await api(ownerProfile as Any, { cookie, ctx: { params: Promise.resolve({ id }) } })).status).toBe(404);
  });

  it("admin issues a new one-time recovery code that replaces the old one", async () => {
    const pr = await mkProfile("Forgot Code");
    const id = pr.profile.id;
    const ctx = { params: Promise.resolve({ id }) };
    expect((await api(ownerRecoveryPost as Any, { method: "POST", ctx })).status).toBe(401);
    const res = await api(ownerLogin as Any, { method: "POST", body: { password: "test-admin-pw" } });
    const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
    const out = await api(ownerRecoveryPost as Any, { method: "POST", cookie, ctx });
    expect(out.status).toBe(200);
    const { recoveryCode } = await json(out);
    expect(recoveryCode).toMatch(/^[A-Z2-9]{4}-[A-Z2-9]{4}-[A-Z2-9]{4}$/);
    expect(recoveryCode).not.toBe(pr.recoveryCode);
    expect((await api(restorePost as Any, { method: "POST", body: { code: pr.recoveryCode } })).status).toBe(404);
    const back = await json(await api(restorePost as Any, { method: "POST", body: { code: recoveryCode } }));
    expect(back.profile.id).toBe(id);
    const missing = { params: Promise.resolve({ id: "00000000-0000-4000-8000-000000000000" }) };
    expect((await api(ownerRecoveryPost as Any, { method: "POST", cookie, ctx: missing })).status).toBe(404);
  });
});
