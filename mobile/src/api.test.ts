import { readFileSync } from "node:fs";
import assert from "node:assert/strict";
import test from "node:test";
import { decodeSession, gameUrl, ORIGIN, parseRoom, request, RequestFailed, screenUrl, sessionPath } from "./api.ts";

const fixture = { code: "AB23", token: "dummy_session_token_for_tests", kind: "player" } as const;
test("opens typed room codes and this app's room QR, not arbitrary links or TV codes", () => {
  assert.equal(parseRoom(" ab23 "), "AB23");
  assert.equal(parseRoom(`${ORIGIN}/ar/g/AB23`), "AB23");
  assert.equal(parseRoom(`${ORIGIN}/en/g/AB23?source=qr`), "AB23");
  assert.equal(parseRoom("https://example.invalid/en/g/AB23"), null);
  assert.equal(parseRoom(`${ORIGIN}/ar/screen/0123456789`), null);
  assert.equal(parseRoom("AB01"), null);
});
test("validates the saved seat and preserves leading zeros in a TV URL", () => {
  assert.deepEqual(decodeSession(JSON.stringify(fixture)), fixture);
  assert.equal(decodeSession('{"code":"AB23","token":"short","kind":"st"}'), null);
  assert.equal(sessionPath(fixture, 3), "/api/games/AB23/me?v=3");
  assert.equal(sessionPath({ ...fixture, kind: "st" }), "/api/games/AB23/admin");
  assert.equal(gameUrl("en", fixture.code), `${ORIGIN}/en/g/AB23`);
  assert.equal(screenUrl("ar", "0123456789"), `${ORIGIN}/ar/screen/0123456789`);
});
test("sends a scoped request through the existing API with typed errors and 304", async () => {
  const returned = await request<{ ok: boolean }>("/api/games/AB23/vote", { method: "POST", token: fixture.token, data: { targetId: null } }, async (url, init) => {
    assert.equal(url, `${ORIGIN}/api/games/AB23/vote`);
    assert.equal(init?.method, "POST");
    assert.equal(new Headers(init?.headers).get("Authorization"), `Bearer ${fixture.token}`);
    assert.equal(init?.body, '{"targetId":null}');
    return Response.json({ ok: true });
  });
  assert.deepEqual(returned, { ok: true });
  assert.equal(await request("/api/games/AB23/me?v=3", {}, async () => new Response(null, { status: 304 })), null);
  await assert.rejects(request("/api/games/AB23/vote", {}, async () => Response.json({ error: { code: "VOTING_CLOSED" } }, { status: 409 })), (e) => e instanceof RequestFailed && e.code === "VOTING_CLOSED");
});

test("native metadata matches the package and keeps the same bundle identity on both platforms", () => {
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../${name}`, import.meta.url), "utf8"));
  const { expo } = read("app.json");
  assert.equal(expo.version, read("package.json").version);
  assert.equal(expo.android.package, expo.ios.bundleIdentifier);
  assert.equal(expo.name, "Laylat Mafia");
});
