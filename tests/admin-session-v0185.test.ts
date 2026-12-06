import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { adminLogin, requireAdmin } from "@/lib/profiles";

// v0.18.5: the admin cookie is signed with ADMIN_SESSION_SECRET when set, and
// falls back to the admin password while it is unset. The login password stays
// ADMIN_PASSWORD either way.
const PW = "unit-admin-pw";
const SESSION = "unit-session-secret";
let ip = 0;

const req = (cookie?: string) =>
  new Request("http://t/x", {
    headers: { "x-forwarded-for": `10.88.0.${++ip}`, ...(cookie ? { cookie: `mafia_admin=${cookie}` } : {}) },
  });

beforeEach(() => {
  process.env.ADMIN_PASSWORD = PW;
});
afterEach(() => {
  delete process.env.ADMIN_SESSION_SECRET;
});

describe("admin session secret", () => {
  it("falls back to the password as the signing key when unset", async () => {
    const cookie = await adminLogin(req(), PW);
    expect(() => requireAdmin(req(cookie))).not.toThrow();
  });

  it("signs with ADMIN_SESSION_SECRET when set; password-signed cookies stop verifying", async () => {
    const old = await adminLogin(req(), PW);
    process.env.ADMIN_SESSION_SECRET = SESSION;
    const cookie = await adminLogin(req(), PW);
    expect(() => requireAdmin(req(cookie))).not.toThrow();
    expect(() => requireAdmin(req(old))).toThrowError(/Sign in required/);
  });

  it("the session secret is not a login password", async () => {
    process.env.ADMIN_SESSION_SECRET = SESSION;
    await expect(adminLogin(req(), SESSION)).rejects.toThrowError(/Wrong password/);
    const cookie = await adminLogin(req(), PW);
    expect(() => requireAdmin(req(cookie))).not.toThrow();
  });
});
