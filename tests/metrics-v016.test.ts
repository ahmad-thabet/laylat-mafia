import { describe, expect, it } from "vitest";
import { durationMinutes, LOW_SAMPLE, meanNight, playerMetrics, reportName, trend, type MetricLog } from "@/lib/metrics";

const log = (o: Partial<MetricLog> & { n: number }): MetricLog => ({
  gameKey: `g${o.n}`,
  roundNumber: 1,
  roleKey: "citizen",
  roleNameEn: "Citizen",
  roleNameAr: "مواطن",
  team: "citizens",
  won: true,
  survived: true,
  playedAt: "2026-03-02T10:00:00Z",
  ...o,
});

describe("playerMetrics", () => {
  it("returns nulls, not NaN, with no games", () => {
    const m = playerMetrics([]);
    expect(m.gamesPlayed).toBe(0);
    expect(m.overall.winRate).toBeNull();
    expect(m.survivalRate).toBeNull();
    expect(m.byRole).toEqual([]);
    expect(m.trend.points).toEqual([]);
    expect(m.lowSample).toBe(true);
  });

  it("computes win rate, teams, roles, frequency and survival", () => {
    const rows = [
      log({ n: 1 }),
      log({ n: 2, won: false, survived: false }),
      log({ n: 3, team: "mafia", roleKey: "boss", roleNameEn: "Boss", won: true }),
      log({ n: 4, team: "mafia", roleKey: "boss", roleNameEn: "Boss", won: false, survived: false }),
    ];
    const m = playerMetrics(rows);
    expect(m.gamesPlayed).toBe(4);
    expect(m.overall).toMatchObject({ wins: 2, losses: 2, winRate: 0.5 });
    expect(m.byTeam.mafia).toMatchObject({ games: 2, wins: 1, winRate: 0.5 });
    expect(m.byTeam.citizens.games).toBe(2);
    expect(m.survivalRate).toBe(0.5);
    const boss = m.byRole.find((r) => r.roleKey === "boss")!;
    expect(boss.frequency).toBe(0.5);
    expect(boss.winRate).toBe(0.5);
  });

  it("orders roles by games, ties by key, and flags low sample under the limit", () => {
    const rows = Array.from({ length: LOW_SAMPLE - 1 }, (_, i) => log({ n: i, roleKey: i % 2 ? "b" : "a" }));
    const m = playerMetrics(rows);
    expect(m.lowSample).toBe(true);
    expect(m.byRole.map((r) => r.roleKey)).toEqual(["a", "b"]);
    expect(playerMetrics(Array.from({ length: LOW_SAMPLE }, (_, i) => log({ n: i }))).lowSample).toBe(false);
  });

  it("keeps unknown data null and accepts supplied data", () => {
    expect(playerMetrics([log({ n: 1 })]).avgNightOfDeath).toBeNull();
    expect(playerMetrics([log({ n: 1 })]).storytellerCount).toBeNull();
    const m = playerMetrics([log({ n: 1 })], { avgNightOfDeath: meanNight([2, 4]), storytellerCount: 3 });
    expect(m.avgNightOfDeath).toBe(3);
    expect(m.storytellerCount).toBe(3);
    expect(meanNight([])).toBeNull();
  });
});

describe("trend", () => {
  it("uses weeks under 90 days, with Monday keys in UTC", () => {
    const t = trend([log({ n: 1, playedAt: "2026-03-01T23:00:00Z" }), log({ n: 2, playedAt: "2026-03-02T00:00:00Z", won: false })]);
    expect(t.granularity).toBe("week");
    expect(t.points.map((p) => p.period)).toEqual(["2026-02-23", "2026-03-02"]);
    expect(t.points[1].winRate).toBe(0);
  });

  it("uses months at 90 days or more and sorts ascending", () => {
    const t = trend([log({ n: 1, playedAt: "2026-06-15T00:00:00Z" }), log({ n: 2, playedAt: "2026-01-02T00:00:00Z" })]);
    expect(t.granularity).toBe("month");
    expect(t.points.map((p) => p.period)).toEqual(["2026-01", "2026-06"]);
  });
});

describe("game helpers", () => {
  it("duration is whole minutes and null when abandoned or reversed", () => {
    expect(durationMinutes("2026-03-02T10:00:00Z", "2026-03-02T10:42:30Z")).toBe(43);
    expect(durationMinutes("2026-03-02T10:00:00Z", null)).toBeNull();
    expect(durationMinutes(null, null)).toBeNull();
    expect(durationMinutes("2026-03-02T11:00:00Z", "2026-03-02T10:00:00Z")).toBeNull();
  });

  it("deleted profiles fall back to the snapshot, then blank", () => {
    expect(reportName({ name: "Ann" })).toBe("Ann");
    expect(reportName({ name: null, snapshotName: "Ann" })).toBe("Ann");
    expect(reportName({ name: null })).toBe("");
  });
});
