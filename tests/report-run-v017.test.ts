import { beforeAll, describe, expect, it } from "vitest";
import { POST as login } from "@/app/api/owner/login/route";
import { POST as run } from "@/app/api/owner/reports/run/route";
import { getDb, schema } from "@/db";
import { LIMITS, specSchema } from "@/lib/report-spec";

const PID = "33333333-3333-4333-8333-333333333333";
const base = { subject: { type: "players", profileIds: [PID] }, sections: ["overview", "wins_by_team", "trends"], metrics: ["winRate"] };
const call = (body: unknown, cookie?: string) =>
  run(new Request("http://t/api/owner/reports/run", { method: "POST", headers: { "content-type": "application/json", ...(cookie ? { cookie } : {}) }, body: JSON.stringify(body) }));
let cookie = "";

beforeAll(async () => {
  const db = await getDb();
  await db.insert(schema.profiles).values({ id: PID, name: "Run Pat", avatar: "🦊", recoveryHash: "x" });
  await db.insert(schema.profileLogs).values({ profileId: PID, gameKey: "r1", gameCode: "RUN1", roundNumber: 1, roleKey: "citizen", roleNameEn: "Citizen", roleNameAr: "مواطن", roleEmoji: "🙂", team: "citizens", won: true, survived: true, playedAt: new Date("2026-03-02T10:00:00Z") });
  const res = await login(new Request("http://t/x", { method: "POST", headers: { "content-type": "application/json", "x-forwarded-for": "10.9.9.9" }, body: JSON.stringify({ password: process.env.ADMIN_PASSWORD ?? "test-admin-pw" }) }));
  cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
});

describe("report spec validation", () => {
  it("accepts a valid spec and defaults metrics and version", () => {
    const s = specSchema.parse({ subject: base.subject, sections: ["overview"] });
    expect(s.metrics).toEqual([]);
    expect(s.version).toBe(1);
  });
  it("rejects unknown sections, metrics and keys", () => {
    expect(specSchema.safeParse({ ...base, sections: ["nope"] }).success).toBe(false);
    expect(specSchema.safeParse({ ...base, metrics: ["nope"] }).success).toBe(false);
    expect(specSchema.safeParse({ ...base, extra: 1 }).success).toBe(false);
    expect(specSchema.safeParse({ ...base, sections: [] }).success).toBe(false);
  });
  it("enforces the subject limits", () => {
    const ids = (n: number) => Array.from({ length: n }, (_, i) => `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`);
    expect(specSchema.safeParse({ ...base, subject: { type: "players", profileIds: ids(LIMITS.players) } }).success).toBe(true);
    expect(specSchema.safeParse({ ...base, subject: { type: "players", profileIds: ids(LIMITS.players + 1) } }).success).toBe(false);
    const codes = (n: number) => Array.from({ length: n }, (_, i) => `G${String(i).padStart(3, "0")}`);
    expect(specSchema.safeParse({ ...base, subject: { type: "games", codes: codes(LIMITS.games) } }).success).toBe(true);
    expect(specSchema.safeParse({ ...base, subject: { type: "games", codes: codes(LIMITS.games + 1) } }).success).toBe(false);
  });
  it("limits a date range to 366 days and rejects reversed ranges", () => {
    const r = (from: string, to: string) => specSchema.safeParse({ ...base, subject: { type: "range", from, to } }).success;
    expect(r("2026-01-01", "2026-12-31")).toBe(true);
    expect(r("2025-01-01", "2026-01-03")).toBe(false);
    expect(r("2026-02-01", "2026-01-01")).toBe(false);
    expect(r("2026-02-30", "2026-03-05")).toBe(false);
  });
});

describe("POST /api/owner/reports/run", () => {
  it("needs the admin cookie", async () => {
    expect((await call(base)).status).toBe(401);
  });
  it("answers 400 for a bad spec", async () => {
    const r = await call({ ...base, sections: ["bogus"] }, cookie);
    expect(r.status).toBe(400);
    expect((await r.json()).error.code).toBe("INVALID_INPUT");
    expect((await call("not an object", cookie)).status).toBe(400);
  });
  it("computes only the requested sections", async () => {
    const r = await call(base, cookie);
    expect(r.status).toBe(200);
    const j = await r.json();
    expect(Object.keys(j.sections).sort()).toEqual(["overview", "trends", "wins_by_team"]);
    expect(j.sections.overview).toEqual({ winRate: 1 });
    expect(j.empty).toBe(false);
  });
  it("flags an empty selection", async () => {
    const r = await call({ subject: { type: "range", from: "2020-01-01", to: "2020-02-01" }, sections: ["overview"] }, cookie);
    expect((await r.json()).empty).toBe(true);
  });
});
