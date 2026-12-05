import { readdirSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { beforeAll, describe, expect, it } from "vitest";

// v0.15 T15: every /api/owner/* handler denies by default. New routes are picked up automatically.
// There is one admin credential (the signed cookie), so a signed-in non-admin (profile or player token) is also denied with 401.
const ROOT = join(process.cwd(), "src/app/api/owner");
const PUBLIC = new Set(["login/route.ts"]); // the sign-in endpoint itself; checked separately below
const METHODS = ["GET", "POST", "PUT", "PATCH", "DELETE"] as const;

function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? walk(p) : n === "route.ts" ? [p] : [];
  });
}
const files = walk(ROOT).map((f) => relative(ROOT, f).split(sep).join("/"));

beforeAll(() => {
  process.env.ADMIN_PASSWORD = "contract-test-pw";
});

describe("owner admin access contract", () => {
  it("finds the owner routes", () => {
    expect(files.length).toBeGreaterThanOrEqual(7);
    expect([...PUBLIC].every((p) => files.includes(p))).toBe(true);
  });

  for (const file of files.filter((f) => !PUBLIC.has(f))) {
    it(`${file}: anonymous, non-admin token and forged cookie get 401`, async () => {
      const mod = (await import(`@/app/api/owner/${file.replace(/\.ts$/, "")}`)) as Record<string, unknown>;
      const handlers = METHODS.filter((m) => typeof mod[m] === "function");
      expect(handlers.length).toBeGreaterThan(0);
      const ctx = { params: Promise.resolve({ code: "ABCD", id: "00000000-0000-4000-8000-000000000000" }) };
      const variants: Record<string, string>[] = [
        {},
        { authorization: "Bearer not-an-admin-profile-token" },
        { cookie: "mafia_admin=9999999999999.deadbeef" },
        { cookie: "mafia_admin=1.00" },
      ];
      for (const m of handlers) {
        for (const headers of variants) {
          const req = new Request("http://test/api/owner/x", {
            method: m,
            headers: { "content-type": "application/json", ...headers },
            body: m === "GET" || m === "DELETE" ? undefined : "{}",
          });
          const res = await (mod[m] as (r: Request, c: unknown) => Promise<Response>)(req, ctx);
          expect(res.status, `${m} ${file} with ${Object.keys(headers)[0] ?? "no credentials"}`).toBe(401);
        }
      }
    });
  }

  it("login: wrong password is 401, and GET never leaks admin data when signed out", async () => {
    const mod = await import("@/app/api/owner/login/route");
    const bad = await mod.POST(
      new Request("http://test/api/owner/login", {
        method: "POST",
        headers: { "content-type": "application/json", "x-forwarded-for": "10.15.0.1" },
        body: JSON.stringify({ password: "nope" }),
      }),
    );
    expect(bad.status).toBe(401);
    const st = await mod.GET(new Request("http://test/api/owner/login"));
    expect(await st.json()).toEqual({ enabled: true, signedIn: false });
  });
});
