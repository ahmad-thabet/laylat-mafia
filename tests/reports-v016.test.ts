import { beforeAll, describe, expect, it } from "vitest";
import { getDb, schema } from "@/db";
import { gameReport, playerReport } from "@/lib/reports";

const { profiles, profileLogs, games, players, rounds, roles, assignments, nightRounds } = schema;
const PID = "11111111-1111-4111-8111-111111111111";

beforeAll(async () => {
  const db = await getDb();
  await db.insert(profiles).values({ id: PID, name: "Ann", avatar: "🦊", recoveryHash: "x" });
  await db.insert(profileLogs).values([
    { profileId: PID, gameKey: "k1", gameCode: "RPT1", roundNumber: 1, roleKey: "citizen", roleNameEn: "Citizen", roleNameAr: "مواطن", roleEmoji: "🙂", team: "citizens", won: true, survived: true },
    { profileId: PID, gameKey: "k2", gameCode: "RPT2", roundNumber: 1, roleKey: "boss", roleNameEn: "Boss", roleNameAr: "زعيم", roleEmoji: "🕴️", team: "mafia", won: false, survived: false },
  ]);
  const [g] = await db.insert(games).values({ code: "RPT1", storytellerTokenHash: "h", storytellerName: "Host" }).returning();
  const [old] = await db.insert(games).values({ code: "RPT2", storytellerTokenHash: "h", storytellerName: "Host", status: "ended", phase: "ended" }).returning();
  void old;
  const [p1] = await db.insert(players).values({ gameId: g.id, name: "Ann", tokenHash: "t1", snapshotName: "Ann", snapshotEmoji: "🦊" }).returning();
  const [p2] = await db.insert(players).values({ gameId: g.id, name: "Bo", tokenHash: "t2" }).returning();
  const [r1] = await db.insert(roles).values({ gameId: g.id, key: "citizen", nameEn: "Citizen", nameAr: "مواطن", descriptionEn: "d", descriptionAr: "d", team: "citizens", emoji: "🙂", color: "#fff" }).returning();
  const [r2] = await db.insert(roles).values({ gameId: g.id, key: "boss", nameEn: "Boss", nameAr: "زعيم", descriptionEn: "d", descriptionAr: "d", team: "mafia", emoji: "🕴️", color: "#000" }).returning();
  const [rd] = await db.insert(rounds).values({ gameId: g.id, number: 1, startedAt: new Date("2026-03-02T10:00:00Z"), endedAt: new Date("2026-03-02T10:30:00Z"), winner: "citizens" }).returning();
  await db.insert(assignments).values([
    { roundId: rd.id, playerId: p1.id, roleId: r1.id, alive: true },
    { roundId: rd.id, playerId: p2.id, roleId: r2.id, alive: false },
  ]);
  await db.insert(nightRounds).values({
    gameId: g.id,
    roundId: rd.id,
    number: 1,
    state: "revealed",
    result: { result: { deaths: [{ id: p2.id, cause: "kill" }], silenced: [], saved: [], shots: [], detective: [], protectedIds: [] } },
  });
});

describe("reports", () => {
  it("player report uses the durable log and keeps unknown metrics null", async () => {
    const r = await playerReport(PID);
    expect(r.metrics.gamesPlayed).toBe(2);
    expect(r.metrics.overall.winRate).toBe(0.5);
    expect(r.metrics.byTeam.mafia.games).toBe(1);
    expect(r.metrics.avgNightOfDeath).toBeNull();
    expect(r.metrics.storytellerCount).toBeNull();
  });

  it("player report 404s for unknown or malformed ids", async () => {
    await expect(playerReport("not-a-uuid")).rejects.toMatchObject({ status: 404 });
    await expect(playerReport("22222222-2222-4222-8222-222222222222")).rejects.toMatchObject({ status: 404 });
  });

  it("game report lists roles, timeline, duration and a snapshot-less name", async () => {
    const r = await gameReport("rpt1");
    expect(r.rounds).toHaveLength(1);
    expect(r.rounds[0].durationMinutes).toBe(30);
    expect(r.rounds[0].dealt.map((d) => d.role?.key).sort()).toEqual(["boss", "citizen"]);
    expect(r.rounds[0].timeline[0]).toMatchObject({ night: 1, deaths: [{ name: "Bo", cause: "kill" }] });
    expect(r.hasNightLog).toBe(true);
  });

  it("a game with no rounds or log reports no night log, and a missing game 404s", async () => {
    const r = await gameReport("RPT2");
    expect(r.rounds).toEqual([]);
    expect(r.hasNightLog).toBe(false);
    await expect(gameReport("ZZZZ")).rejects.toMatchObject({ status: 404 });
  });
});
