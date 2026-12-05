import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { adminSetVerified, createProfile, getProfile, updateProfile, adminProfile, adminProfiles } from "@/lib/profiles";
import { createGame, joinGame, screenState, playerState } from "@/lib/service";
import { gameReport } from "@/lib/reports";

let n = 0;
const req = (token?: string, body?: unknown) =>
  new Request("http://test/api/x", {
    method: body === undefined ? "GET" : "POST",
    headers: { "content-type": "application/json", "x-forwarded-for": `10.9.${Math.floor(n / 200)}.${(n++ % 200) + 1}`, ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

async function setup(profileName: string, playAs: string) {
  const db = await getDb();
  const p = await createProfile(req(), { name: profileName });
  const g = await createGame(req(), { storytellerName: "Host", locale: "en" });
  const code = (g as unknown as { code: string }).code;
  const j = await joinGame(req(), code, { name: playAs, locale: "en", profileToken: p.profileToken });
  const [game] = await db.select().from(schema.games).where(eq(schema.games.code, code));
  const [pl] = await db.select().from(schema.players).where(eq(schema.players.id, j.playerId));
  return { db, p, code, game, pl };
}

describe("verified members (v0.18)", () => {
  it("defaults to unverified, admin can verify and unverify (idempotent), unknown id is 404", async () => {
    const p = await createProfile(req(), { name: "Sam" });
    expect(p.profile.verified).toBe(false);
    expect(await adminSetVerified(p.profile.id, true)).toEqual({ ok: true, verified: true });
    expect(await adminSetVerified(p.profile.id, true)).toEqual({ ok: true, verified: true });
    expect((await adminProfile(p.profile.id)).profile.verified).toBe(true);
    expect((await adminProfiles()).profiles.find((r) => r.id === p.profile.id)?.verified).toBe(true);
    expect((await getProfile(req(p.profileToken))).profile.verified).toBe(true);
    await adminSetVerified(p.profile.id, false);
    expect((await adminProfile(p.profile.id)).profile.verified).toBe(false);
    expect((await adminProfile(p.profile.id)).profile.verifiedAt).toBeNull();
    await expect(adminSetVerified("00000000-0000-4000-8000-000000000000", true)).rejects.toMatchObject({ status: 404 });
    await expect(adminSetVerified("not-a-uuid", true)).rejects.toMatchObject({ status: 404 });
  });

  it("an avatar change keeps verification; a name change drops it", async () => {
    const p = await createProfile(req(), { name: "Lina" });
    await adminSetVerified(p.profile.id, true);
    expect(await updateProfile(req(p.profileToken), { avatar: "🦊" })).toMatchObject({ unverified: false });
    expect((await getProfile(req(p.profileToken))).profile.verified).toBe(true);
    expect(await updateProfile(req(p.profileToken), { name: "Lina" })).toMatchObject({ unverified: false });
    expect((await getProfile(req(p.profileToken))).profile.verified).toBe(true);
    expect(await updateProfile(req(p.profileToken), { name: "Someone Else" })).toMatchObject({ unverified: true });
    expect((await getProfile(req(p.profileToken))).profile.verified).toBe(false);
  });

  it("the badge shows in the player roster, TV screen and game report only when the played name is the profile name", async () => {
    const a = await setup("Omar", "Omar");
    await adminSetVerified(a.p.profile.id, true);
    const me = await playerState(a.game, a.pl, a.db);
    expect(me.players.find((x) => x.id === a.pl.id)?.verified).toBe(true);
    const tv = await screenState(a.game.screenCode!);
    expect(tv.alive.find((x) => x.name === "Omar")?.verified).toBe(true);
    expect((await gameReport(a.code)).players.find((x) => x.name === "Omar")?.verified).toBe(true);
    await adminSetVerified(a.p.profile.id, false);
    expect((await playerState(a.game, a.pl, a.db)).players.find((x) => x.id === a.pl.id)?.verified).toBe(false);

    // A verified member who types someone else's name in a game gets no badge there.
    const b = await setup("Huda", "Dana");
    await adminSetVerified(b.p.profile.id, true);
    const tv2 = await screenState(b.game.screenCode!);
    expect(tv2.alive.find((x) => x.name === "Dana")?.verified).toBe(false);
  });
});

describe("storyteller name from the signed-in profile (v0.18)", () => {
  it("takes the name from the profile and ignores a typed one; a bad token falls back to the typed name", async () => {
    const db = await getDb();
    const p = await createProfile(req(), { name: "Rana" });
    const g = (await createGame(req(), { storytellerName: "Typed", locale: "en", profileToken: p.profileToken })) as unknown as { code: string };
    const [game] = await db.select().from(schema.games).where(eq(schema.games.code, g.code));
    expect(game.storytellerName).toBe("Rana");
    expect(game.storytellerProfileId).toBe(p.profile.id);
    const g2 = (await createGame(req(), { storytellerName: "Typed", locale: "en", profileToken: "bad" })) as unknown as { code: string };
    const [game2] = await db.select().from(schema.games).where(eq(schema.games.code, g2.code));
    expect(game2.storytellerName).toBe("Typed");
    expect(game2.storytellerProfileId).toBeNull();
    await expect(createGame(req(), { locale: "en" })).rejects.toMatchObject({ status: 400 });
  });

  it("the storyteller badge follows verification and the profile name", async () => {
    const db = await getDb();
    const p = await createProfile(req(), { name: "Nour" });
    const g = (await createGame(req(), { locale: "en", profileToken: p.profileToken })) as unknown as { code: string };
    const j = await joinGame(req(), g.code, { name: "Guest", locale: "en" });
    const [game] = await db.select().from(schema.games).where(eq(schema.games.code, g.code));
    const [pl] = await db.select().from(schema.players).where(eq(schema.players.id, j.playerId));
    expect((await playerState(game, pl, db)).storytellerVerified).toBe(false);
    await adminSetVerified(p.profile.id, true);
    expect((await playerState(game, pl, db)).storytellerVerified).toBe(true);
    await updateProfile(req(p.profileToken), { name: "Nour B" });
    expect((await playerState(game, pl, db)).storytellerVerified).toBe(false);
  });
});
