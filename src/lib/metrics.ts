/**
 * v0.16 report metrics. Pure functions, no database access.
 *
 * Definitions (plan section 3):
 * - A "game played" is one finished, logged round with a seat for the player. Rounds that end without a winner
 *   (abandoned) or in "none" are never logged, so they are excluded from every rate by construction.
 * - Win rate = wins / games played. null when there are no games (never NaN or 0 by default).
 * - Two teams: mafia and citizens (Detective, Doctor, Sniper count as citizens).
 * - Low sample: fewer than LOW_SAMPLE games.
 * - Data limits: games and night logs are deleted after 24h, so the durable per-player log holds no night number
 *   and no Storyteller history. Average night of death and Storyteller count are therefore null (shown as a dash)
 *   unless the caller supplies the data.
 */

export const LOW_SAMPLE = 5;

export interface MetricLog {
  gameKey: string;
  roundNumber: number;
  roleKey: string;
  roleNameEn: string;
  roleNameAr: string;
  roleEmoji?: string;
  team: "mafia" | "citizens";
  won: boolean;
  survived: boolean;
  playedAt: Date | string;
}

export interface Rate {
  games: number;
  wins: number;
  losses: number;
  winRate: number | null;
}

const rate = (rows: { won: boolean }[]): Rate => {
  const games = rows.length;
  const wins = rows.filter((r) => r.won).length;
  return { games, wins, losses: games - wins, winRate: games ? wins / games : null };
};

export interface RoleMetric extends Rate {
  roleKey: string;
  nameEn: string;
  nameAr: string;
  emoji: string;
  /** Times dealt this role divided by games played. */
  frequency: number;
}

export interface TrendPoint extends Rate {
  /** YYYY-MM for months, YYYY-MM-DD (Monday) for weeks. UTC. */
  period: string;
}

export interface PlayerMetrics {
  gamesPlayed: number;
  lowSample: boolean;
  overall: Rate;
  byTeam: { mafia: Rate; citizens: Rate };
  byRole: RoleMetric[];
  /** Games where the player was alive at the end divided by games played. */
  survivalRate: number | null;
  /** Mean night number across games the player died in. null when unknown. */
  avgNightOfDeath: number | null;
  /** Finished games hosted. null when unknown. */
  storytellerCount: number | null;
  trend: { granularity: "week" | "month"; points: TrendPoint[] };
}

const toDate = (d: Date | string) => (d instanceof Date ? d : new Date(d));

function mondayOf(d: Date): string {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const back = (x.getUTCDay() + 6) % 7;
  x.setUTCDate(x.getUTCDate() - back);
  return x.toISOString().slice(0, 10);
}

/** Per-week when the played range is under 90 days, per-month otherwise. */
export function trend(rows: MetricLog[]): PlayerMetrics["trend"] {
  if (rows.length === 0) return { granularity: "month", points: [] };
  const times = rows.map((r) => toDate(r.playedAt).getTime());
  const spanDays = (Math.max(...times) - Math.min(...times)) / 86_400_000;
  const granularity = spanDays < 90 ? "week" : "month";
  const buckets = new Map<string, MetricLog[]>();
  for (const r of rows) {
    const d = toDate(r.playedAt);
    const key = granularity === "week" ? mondayOf(d) : d.toISOString().slice(0, 7);
    buckets.set(key, [...(buckets.get(key) ?? []), r]);
  }
  const points = [...buckets.entries()].sort(([a], [b]) => (a < b ? -1 : 1)).map(([period, rs]) => ({ period, ...rate(rs) }));
  return { granularity, points };
}

export function playerMetrics(rows: MetricLog[], extra: { avgNightOfDeath?: number | null; storytellerCount?: number | null } = {}): PlayerMetrics {
  const games = rows.length;
  const roleMap = new Map<string, MetricLog[]>();
  for (const r of rows) roleMap.set(r.roleKey, [...(roleMap.get(r.roleKey) ?? []), r]);
  const byRole: RoleMetric[] = [...roleMap.entries()]
    .map(([roleKey, rs]) => ({
      roleKey,
      nameEn: rs[0].roleNameEn,
      nameAr: rs[0].roleNameAr,
      emoji: rs[0].roleEmoji ?? "",
      ...rate(rs),
      frequency: rs.length / games,
    }))
    .sort((a, b) => b.games - a.games || (a.roleKey < b.roleKey ? -1 : 1));
  return {
    gamesPlayed: games,
    lowSample: games < LOW_SAMPLE,
    overall: rate(rows),
    byTeam: { mafia: rate(rows.filter((r) => r.team === "mafia")), citizens: rate(rows.filter((r) => r.team === "citizens")) },
    byRole,
    survivalRate: games ? rows.filter((r) => r.survived).length / games : null,
    avgNightOfDeath: extra.avgNightOfDeath ?? null,
    storytellerCount: extra.storytellerCount ?? null,
    trend: trend(rows),
  };
}

/** Mean of night numbers (null for an empty list). Exposed so a caller with night data can feed playerMetrics. */
export function meanNight(nights: number[]): number | null {
  return nights.length ? nights.reduce((a, b) => a + b, 0) / nights.length : null;
}

// ---------- per game ----------

export interface GameTimelineNight {
  number: number;
  deaths: { name: string; cause: "kill" | "shot" | "miss" }[];
  silenced: string[];
}

/** Game duration in whole minutes. null for a game that never finished (abandoned). */
export function durationMinutes(startedAt: Date | string | null, endedAt: Date | string | null): number | null {
  if (!startedAt || !endedAt) return null;
  const ms = toDate(endedAt).getTime() - toDate(startedAt).getTime();
  return ms >= 0 ? Math.round(ms / 60_000) : null;
}

/** A player's display name for reports: current seat name, snapshot name, or blank for a deleted profile with no snapshot. */
export function reportName(p: { name: string | null; snapshotName?: string | null }): string {
  return p.name ?? p.snapshotName ?? "";
}
