import { beforeAll, describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { POST as profilePost, GET as profileGet } from "@/app/api/profile/route";
import { getDb, schema } from "@/db";
import { sql } from "drizzle-orm";

type Handler = (req: Request) => Promise<Response>;
let ip = 0;
function call(handler: Handler, opts: { method?: string; token?: string; body?: unknown } = {}) {
  const req = new Request("http://test/api/profile", {
    method: opts.method ?? "GET",
    headers: {
      "content-type": "application/json",
      "x-forwarded-for": `10.7.${Math.floor(ip / 250)}.${(ip++ % 250) + 1}`,
      ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}),
    },
    body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
  });
  return handler(req);
}

beforeAll(async () => {
  await getDb();
});

describe("nothing is cleaned up automatically (v0.26)", () => {
  it("ships no scheduled cleanup job", () => {
    const vercel = JSON.parse(readFileSync("vercel.json", "utf8")) as { crons?: unknown };
    expect(vercel.crons).toBeUndefined();
    expect(existsSync("src/app/api/cron")).toBe(false);
  });

  it("keeps a profile untouched for more than a year, with its history", async () => {
    const created = await (await call(profilePost as Handler, { method: "POST", body: { name: "Kept Player" } })).json();
    const token = created.profileToken as string;
    expect(token).toBeTruthy();
    const before = await (await call(profileGet as Handler, { token })).json();
    expect(before.profile.name).toBe("Kept Player");
    expect(before).not.toHaveProperty("retentionDays");
    const db = await getDb();
    await db.update(schema.profiles).set({ lastSeenAt: sql`now() - interval '400 days'` }).where(sql`${schema.profiles.id} = ${created.profile.id}`);
    const res = await call(profileGet as Handler, { token });
    expect(res.status).toBe(200);
    const after = await res.json();
    expect(after.profile.id).toBe(before.profile.id);
    expect(after.history).toEqual(before.history);
    // The owner admin still lists the player too.
    const rows = await db.select({ n: sql<number>`count(*)::int` }).from(schema.profiles).where(sql`${schema.profiles.id} = ${created.profile.id}`);
    expect(rows[0].n).toBe(1);
  });
});
