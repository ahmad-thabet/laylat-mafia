import { and, asc, eq } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema } from "@/db";
import { ApiError } from "./errors";
import { durationMinutes, playerMetrics, reportName } from "./metrics";
import { verifiedPlayerIds } from "./profiles";

const { profiles, profileLogs, games, players, rounds, roles, assignments, nightRounds, removals } = schema;

/** Per-player report (v0.16). Reads the durable profile log, which is independent of the games table. */
export async function playerReport(id: string) {
  const db = await getDb();
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "Not found");
  const [p] = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
  if (!p) throw new ApiError(404, "NOT_FOUND", "Not found");
  const rows = await db.select().from(profileLogs).where(eq(profileLogs.profileId, id)).orderBy(asc(profileLogs.playedAt));
  return {
    profile: { id: p.id, name: p.name, avatar: p.avatar },
    metrics: playerMetrics(rows),
  };
}

/** Per-game report (v0.16). Only games still stored: the owner can delete a game by hand. */
export async function gameReport(code: string) {
  const db = await getDb();
  const [g] = await db.select().from(games).where(eq(games.code, code.toUpperCase())).limit(1);
  if (!g) throw new ApiError(404, "NOT_FOUND", "Not found");
  const rds = await db.select().from(rounds).where(eq(rounds.gameId, g.id)).orderBy(asc(rounds.number));
  const rs = await db.select().from(roles).where(eq(roles.gameId, g.id)).orderBy(asc(roles.sortOrder));
  const ps = await db.select().from(players).where(eq(players.gameId, g.id)).orderBy(asc(players.joinedAt));
  const vSet = await verifiedPlayerIds(db, ps);
  const nameOf = new Map(ps.map((p) => [p.id, reportName({ name: p.name, snapshotName: p.snapshotName })]));
  const roleOf = new Map(rs.map((r) => [r.id, r]));

  const rounds_ = [];
  for (const rd of rds) {
    const asg = await db.select().from(assignments).where(eq(assignments.roundId, rd.id));
    const nights = await db.select().from(nightRounds).where(and(eq(nightRounds.roundId, rd.id), eq(nightRounds.state, "revealed"))).orderBy(asc(nightRounds.number));
    rounds_.push({
      number: rd.number,
      winner: rd.winner,
      startedAt: rd.startedAt,
      endedAt: rd.endedAt,
      durationMinutes: rd.winner ? durationMinutes(rd.startedAt, rd.endedAt) : null,
      dealt: asg
        .map((a) => {
          const r = roleOf.get(a.roleId);
          const p = ps.find((x) => x.id === a.playerId);
          return {
            name: nameOf.get(a.playerId) ?? "",
            emoji: p?.snapshotEmoji ?? null,
            role: r ? { key: r.key, nameEn: r.nameEn, nameAr: r.nameAr, emoji: r.emoji, team: r.team } : null,
            alive: a.alive,
          };
        })
        .sort((a, b) => a.name.localeCompare(b.name)),
      timeline: nights.map((n) => {
        const res = (n.result as null | { result: { deaths: { id: string; cause: "kill" | "shot" | "miss" }[]; silenced: string[] } })?.result;
        return {
          night: n.number,
          deaths: (res?.deaths ?? []).map((d) => ({ name: nameOf.get(d.id) ?? "", cause: d.cause })),
          silenced: (res?.silenced ?? []).map((id) => nameOf.get(id) ?? ""),
        };
      }),
    });
  }
  const rem = await db.select().from(removals).where(eq(removals.gameId, g.id)).orderBy(asc(removals.createdAt));
  return {
    game: { code: g.code, status: g.status, storyteller: g.storytellerName, createdAt: g.createdAt, round: g.currentRound, winner: g.winner },
    setup: g.setup,
    players: ps.map((p) => ({ name: reportName({ name: p.name, snapshotName: p.snapshotName }), emoji: p.snapshotEmoji, status: p.status, verified: vSet.has(p.id) })),
    rounds: rounds_,
    removals: rem.map((r) => ({ name: r.playerName, round: r.roundNumber, reason: r.reason })),
    hasNightLog: rounds_.some((r) => r.timeline.length > 0),
  };
}
