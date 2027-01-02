import { and, asc, gte, inArray, lt } from "drizzle-orm";
import { getDb, schema } from "@/db";
import { ApiError } from "./errors";
import { playerMetrics, type MetricLog } from "./metrics";
import { gameReport } from "./reports";
import type { ReportSpec } from "./report-spec";

const { profileLogs, profiles } = schema;
const TIMEOUT_MS = 10_000;

const pick = <T extends object>(o: T, keys: string[]) => Object.fromEntries(Object.entries(o).filter(([k]) => keys.includes(k)));

async function compute(spec: ReportSpec) {
  const db = await getDb();
  const want = new Set<string>(spec.sections);

  if (spec.subject.type === "games") {
    const reports = [];
    for (const code of spec.subject.codes) {
      try {
        reports.push(await gameReport(code));
      } catch (e) {
        if (!(e instanceof ApiError && e.status === 404)) throw e; // the owner may have deleted the game: skip missing ones
      }
    }
    return {
      empty: reports.length === 0,
      sections: {
        ...(want.has("game_list") ? { game_list: reports.map((r) => ({ code: r.game.code, status: r.game.status, storyteller: r.game.storyteller, winner: r.game.winner, rounds: r.rounds.length })) } : {}),
        ...(want.has("game_details") ? { game_details: reports } : {}),
      },
    };
  }

  const conds = [];
  if (spec.subject.type === "players") conds.push(inArray(profileLogs.profileId, spec.subject.profileIds));
  if (spec.subject.type === "range") {
    conds.push(gte(profileLogs.playedAt, new Date(spec.subject.from + "T00:00:00Z")));
    conds.push(lt(profileLogs.playedAt, new Date(Date.parse(spec.subject.to + "T00:00:00Z") + 86_400_000)));
    if (spec.subject.profileIds) conds.push(inArray(profileLogs.profileId, spec.subject.profileIds));
  }
  const rows = await db.select().from(profileLogs).where(and(...conds)).orderBy(asc(profileLogs.playedAt));
  const m = playerMetrics(rows as MetricLog[]);
  const names = spec.subject.type === "players" ? await db.select({ id: profiles.id, name: profiles.name }).from(profiles).where(inArray(profiles.id, spec.subject.profileIds)) : [];
  const overview = pick(
    { gamesPlayed: m.gamesPlayed, winRate: m.overall.winRate, survivalRate: m.survivalRate, avgNightOfDeath: m.avgNightOfDeath, storytellerCount: m.storytellerCount },
    spec.metrics.length ? spec.metrics : ["gamesPlayed", "winRate", "survivalRate", "avgNightOfDeath", "storytellerCount"],
  );
  return {
    empty: rows.length === 0,
    lowSample: m.lowSample,
    players: names.map((n) => n.name),
    sections: {
      ...(want.has("overview") ? { overview } : {}),
      ...(want.has("wins_by_team") ? { wins_by_team: m.byTeam } : {}),
      ...(want.has("wins_by_role") ? { wins_by_role: m.byRole.map(({ frequency: _f, ...r }) => r) } : {}),
      ...(want.has("role_frequency") ? { role_frequency: m.byRole.map((r) => ({ roleKey: r.roleKey, nameEn: r.nameEn, nameAr: r.nameAr, frequency: r.frequency })) } : {}),
      ...(want.has("survival") ? { survival: { survivalRate: m.survivalRate, avgNightOfDeath: m.avgNightOfDeath } } : {}),
      ...(want.has("storyteller") ? { storyteller: { count: m.storytellerCount } } : {}),
      ...(want.has("trends") ? { trends: m.trend } : {}),
      ...(want.has("game_list") ? { game_list: rows.map((r) => ({ gameCode: r.gameCode, round: r.roundNumber, team: r.team, won: r.won, playedAt: r.playedAt })) } : {}),
    },
  };
}

/** Runs a validated spec. A 10-second budget returns a clear "narrow your selection" error. */
export async function runReport(spec: ReportSpec) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, rej) => {
    timer = setTimeout(() => rej(new ApiError(408, "NARROW_SELECTION", "Narrow your selection and try again")), TIMEOUT_MS);
  });
  try {
    const result = await Promise.race([compute(spec), timeout]);
    return { spec, ...result };
  } finally {
    clearTimeout(timer);
  }
}
