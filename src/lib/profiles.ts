import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { and, desc, eq, inArray, lt, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema, type Db } from "@/db";
import { ApiError } from "./errors";
import { rateLimit } from "./rate-limit";
import { bearer, generateToken, hashToken } from "./tokens";

const { removals, profiles, profileTokens, profileLogs, players, assignments, roles, games } = schema;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

import { AVATARS } from "./avatars";
import { validateEmoji } from "./emoji";
export { AVATARS };
export const PROFILE_RETENTION_DAYS = 365;

export const profileNameSchema = z.string().trim().min(1).max(24);
// v0.14: any single valid emoji, normalized; legacy stored values are never touched (validated only on edit).
export const avatarSchema = z.string().transform((a, ctx) => {
  const r = validateEmoji(a);
  if (!r.ok) {
    ctx.addIssue({ code: "custom", message: `invalid_emoji:${r.error}` });
    return z.NEVER;
  }
  return r.emoji;
});

// ---------- recovery code ----------
const ALPHABET = "23456789ABCDEFGHJKMNPQRSTVWXYZ"; // no 0/1/I/L/O/U

export function newRecoveryCode(): string {
  let raw = "";
  for (let i = 0; i < 12; i++) raw += ALPHABET[randomInt(ALPHABET.length)];
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`;
}
export const normalizeRecovery = (c: string) => c.toUpperCase().replace(/[^A-Z0-9]/g, "");
const hashRecovery = (c: string) => createHash("sha256").update("recovery:" + normalizeRecovery(c)).digest("hex");

// ---------- stats ----------
export type LogRow = typeof profileLogs.$inferSelect;

export function computeStats(rows: LogRow[]) {
  const games = rows.length;
  const wins = rows.filter((r) => r.won).length;
  const byRole = new Map<string, { key: string; nameEn: string; nameAr: string; emoji: string; games: number; wins: number }>();
  for (const r of rows) {
    const e = byRole.get(r.roleKey) ?? { key: r.roleKey, nameEn: r.roleNameEn, nameAr: r.roleNameAr, emoji: r.roleEmoji, games: 0, wins: 0 };
    e.games++;
    if (r.won) e.wins++;
    byRole.set(r.roleKey, e);
  }
  const team = (t: "mafia" | "citizens") => {
    const x = rows.filter((r) => r.team === t);
    return { games: x.length, wins: x.filter((r) => r.won).length };
  };
  return {
    games,
    wins,
    winRate: games ? Math.round((wins / games) * 100) : 0,
    byRole: [...byRole.values()].sort((a, b) => b.games - a.games),
    byTeam: { mafia: team("mafia"), citizens: team("citizens") },
  };
}

export const publicLog = (r: LogRow) => ({
  id: r.id,
  gameCode: r.gameCode,
  round: r.roundNumber,
  role: { key: r.roleKey, nameEn: r.roleNameEn, nameAr: r.roleNameAr, emoji: r.roleEmoji },
  team: r.team,
  won: r.won,
  survived: r.survived,
  playedAt: r.playedAt,
});

// ---------- profile CRUD ----------
async function profileFromToken(db: Db | Tx, token: string | null) {
  if (!token) throw new ApiError(401, "UNAUTHORIZED", "Missing profile token");
  const [row] = await db
    .select({ p: profiles })
    .from(profileTokens)
    .innerJoin(profiles, eq(profiles.id, profileTokens.profileId))
    .where(eq(profileTokens.tokenHash, hashToken(token)))
    .limit(1);
  if (!row) throw new ApiError(401, "UNAUTHORIZED", "Invalid profile token");
  return row.p;
}

export async function authProfile(req: Request) {
  const db = await getDb();
  const p = await profileFromToken(db, bearer(req));
  await db.update(profiles).set({ lastSeenAt: new Date() }).where(eq(profiles.id, p.id));
  return { db, profile: p };
}

export async function createProfile(req: Request, input: { name: string }) {
  await rateLimit(req, "profile-create", 20);
  const db = await getDb();
  const token = generateToken();
  const code = newRecoveryCode();
  const [p] = await db
    .insert(profiles)
    .values({ name: input.name, avatar: AVATARS[randomInt(AVATARS.length)], recoveryHash: hashRecovery(code) })
    .returning();
  await db.insert(profileTokens).values({ tokenHash: hashToken(token), profileId: p.id });
  return { profileToken: token, recoveryCode: code, profile: { id: p.id, name: p.name, avatar: p.avatar, verified: false } };
}

export async function getProfile(req: Request) {
  const { db, profile } = await authProfile(req);
  const rows = await db.select().from(profileLogs).where(eq(profileLogs.profileId, profile.id)).orderBy(desc(profileLogs.playedAt));
  return {
    profile: { id: profile.id, name: profile.name, avatar: profile.avatar, verified: profile.verified, createdAt: profile.createdAt },
    stats: computeStats(rows),
    history: rows.slice(0, 50).map(publicLog),
    retentionDays: PROFILE_RETENTION_DAYS,
  };
}

export async function updateProfile(req: Request, input: { name?: string; avatar?: string }) {
  const { db, profile } = await authProfile(req);
  const set: Partial<typeof profiles.$inferInsert> = {};
  let unverified = false;
  if (input.name) {
    set.name = input.name;
    // The badge vouches for one name. A different name drops it so a verified member cannot rename into someone else's identity. Avatar changes keep it.
    if (profile.verified && input.name !== profile.name) {
      set.verified = false;
      set.verifiedAt = null;
      unverified = true;
    }
  }
  if (input.avatar) set.avatar = input.avatar;
  if (Object.keys(set).length) await db.update(profiles).set(set).where(eq(profiles.id, profile.id));
  return { ok: true, unverified };
}

export async function regenerateRecovery(req: Request) {
  const { db, profile } = await authProfile(req);
  const code = newRecoveryCode();
  await db.update(profiles).set({ recoveryHash: hashRecovery(code) }).where(eq(profiles.id, profile.id));
  return { recoveryCode: code };
}

export async function restoreProfile(req: Request, input: { code: string }) {
  await rateLimit(req, "profile-restore", 10);
  const db = await getDb();
  const hash = hashRecovery(input.code);
  const [p] = await db.select().from(profiles).where(eq(profiles.recoveryHash, hash)).limit(1);
  if (!p) throw new ApiError(404, "BAD_RECOVERY_CODE", "Recovery code not found");
  const token = generateToken();
  await db.insert(profileTokens).values({ tokenHash: hashToken(token), profileId: p.id });
  return { profileToken: token, profile: { id: p.id, name: p.name, avatar: p.avatar } };
}

export async function deleteProfile(req: Request) {
  const { db, profile } = await authProfile(req);
  await db.delete(profiles).where(eq(profiles.id, profile.id));
  return { ok: true };
}

/** Verified profile snapshot for a join request, or null. A bad token never blocks joining. */
export async function profileSnapshotForJoin(
  db: Db | Tx,
  token: string | undefined | null,
): Promise<{ id: string; name: string; avatar: string } | null> {
  if (!token) return null;
  try {
    const p = await profileFromToken(db, token);
    return { id: p.id, name: p.name, avatar: p.avatar };
  } catch {
    return null;
  }
}

// ---------- game log ----------
/** Write (or rewrite) the log rows of one round for every linked player. Aborted rounds (no winner) are not logged. */
export async function logRound(tx: Tx, game: { id: string; code: string }, roundId: string, roundNumber: number, winner: string | null) {
  await clearRoundLog(tx, game.id, roundNumber);
  if (!winner || winner === "none") return;
  const rows = await tx
    .select({ profileId: players.profileId, alive: assignments.alive, r: roles })
    .from(assignments)
    .innerJoin(players, eq(players.id, assignments.playerId))
    .innerJoin(roles, eq(roles.id, assignments.roleId))
    .where(and(eq(assignments.roundId, roundId), eq(players.status, "active")));
  const linked = rows.filter((x) => x.profileId);
  if (!linked.length) return;
  await tx
    .insert(profileLogs)
    .values(
      linked.map((x) => ({
        profileId: x.profileId!,
        gameKey: game.id,
        gameCode: game.code,
        roundNumber,
        roleKey: x.r.key,
        roleNameEn: x.r.nameEn,
        roleNameAr: x.r.nameAr,
        roleEmoji: x.r.emoji,
        team: x.r.team,
        won: x.r.team === winner,
        survived: x.alive,
      })),
    )
    .onConflictDoNothing();
}

export async function clearRoundLog(tx: Tx, gameId: string, roundNumber: number) {
  await tx.delete(profileLogs).where(and(eq(profileLogs.gameKey, gameId), eq(profileLogs.roundNumber, roundNumber)));
}

export async function cleanupOldProfiles(days = PROFILE_RETENTION_DAYS) {
  const db = await getDb();
  const cutoff = new Date(Date.now() - days * 86400 * 1000).toISOString();
  const gone = await db.delete(profiles).where(sql`${profiles.lastSeenAt} < ${cutoff}::timestamptz`).returning({ id: profiles.id });
  return gone.length;
}

// ---------- owner admin ----------
const COOKIE = "mafia_admin";
const TTL_MS = 12 * 3600 * 1000;

const adminSecret = () => process.env.ADMIN_PASSWORD || null;
// v0.18.5: the cookie is signed with a dedicated secret when one is configured,
// so the HMAC key is no longer the login password itself. Falls back to the
// password while ADMIN_SESSION_SECRET is unset. Setting it invalidates active
// admin sessions (they sign in again).
const sessionSecret = () => process.env.ADMIN_SESSION_SECRET || process.env.ADMIN_PASSWORD || null;
const sign = (exp: number, secret: string) => createHmac("sha256", secret).update(`admin:v1:${exp}`).digest("hex");

export function adminEnabled() {
  return !!adminSecret();
}

export async function adminLogin(req: Request, password: string) {
  await rateLimit(req, "owner-login", 10);
  const secret = adminSecret();
  if (!secret) throw new ApiError(503, "ADMIN_DISABLED", "The admin panel is not configured");
  const a = createHash("sha256").update(password).digest();
  const b = createHash("sha256").update(secret).digest();
  if (!timingSafeEqual(a, b)) throw new ApiError(401, "BAD_PASSWORD", "Wrong password");
  const exp = Date.now() + TTL_MS;
  return `${exp}.${sign(exp, sessionSecret()!)}`;
}

export function adminCookieName() {
  return COOKIE;
}
export const adminCookieMaxAge = TTL_MS / 1000;

export function requireAdmin(req: Request) {
  const secret = sessionSecret();
  if (!secret) throw new ApiError(503, "ADMIN_DISABLED", "The admin panel is not configured");
  const raw = /(?:^|;\s*)mafia_admin=([^;]+)/.exec(req.headers.get("cookie") ?? "")?.[1];
  const [expStr, sig] = (raw ?? "").split(".");
  const exp = Number(expStr);
  if (!sig || !Number.isFinite(exp) || exp < Date.now()) throw new ApiError(401, "UNAUTHORIZED", "Sign in required");
  const good = Buffer.from(sign(exp, secret), "hex");
  const got = Buffer.from(sig, "hex");
  if (good.length !== got.length || !timingSafeEqual(good, got)) throw new ApiError(401, "UNAUTHORIZED", "Sign in required");
}

export async function adminSummary() {
  const db = await getDb();
  const [[pc], [lc], [gc], byStatus] = await Promise.all([
    db.select({ n: sql<number>`count(*)::int` }).from(profiles),
    db.select({ n: sql<number>`count(*)::int`, w: sql<number>`count(*) filter (where won)::int` }).from(profileLogs),
    db.select({ n: sql<number>`count(*)::int` }).from(games),
    db.select({ status: games.status, n: sql<number>`count(*)::int` }).from(games).groupBy(games.status),
  ]);
  const roleRows = await db.select().from(profileLogs);
  const byReason = await db.select({ reason: removals.reason, n: sql<number>`count(*)::int` }).from(removals).groupBy(removals.reason);
  return {
    removalsByReason: Object.fromEntries(byReason.map((r) => [r.reason, r.n])),
    profiles: pc.n,
    logs: lc.n,
    games: gc.n,
    gamesByStatus: Object.fromEntries(byStatus.map((r) => [r.status, r.n])),
    overall: computeStats(roleRows),
  };
}

export async function adminProfiles() {
  const db = await getDb();
  const rows = await db
    .select({
      id: profiles.id,
      name: profiles.name,
      avatar: profiles.avatar,
      verified: profiles.verified,
      createdAt: profiles.createdAt,
      lastSeenAt: profiles.lastSeenAt,
      games: sql<number>`(select count(*)::int from profile_logs l where l.profile_id = ${profiles.id})`,
      wins: sql<number>`(select count(*)::int from profile_logs l where l.profile_id = ${profiles.id} and l.won)`,
    })
    .from(profiles)
    .orderBy(desc(profiles.lastSeenAt))
    .limit(500);
  return { profiles: rows };
}

export async function adminProfile(id: string) {
  const db = await getDb();
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "Not found");
  const [p] = await db.select().from(profiles).where(eq(profiles.id, id)).limit(1);
  if (!p) throw new ApiError(404, "NOT_FOUND", "Not found");
  const rows = await db.select().from(profileLogs).where(eq(profileLogs.profileId, id)).orderBy(desc(profileLogs.playedAt));
  return {
    profile: { id: p.id, name: p.name, avatar: p.avatar, verified: p.verified, verifiedAt: p.verifiedAt, createdAt: p.createdAt, lastSeenAt: p.lastSeenAt },
    stats: computeStats(rows),
    logs: rows.map(publicLog),
  };
}

/** Admin verifies or unverifies a member. Idempotent. Audit line holds the profile id prefix only. */
export async function adminSetVerified(id: string, verified: boolean) {
  const db = await getDb();
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "Not found");
  const rows = await db
    .update(profiles)
    .set({ verified, verifiedAt: verified ? new Date() : null })
    .where(eq(profiles.id, id))
    .returning({ id: profiles.id });
  if (rows.length === 0) throw new ApiError(404, "NOT_FOUND", "Not found");
  console.info(`[audit] admin ${verified ? "verified" : "unverified"} profile ${id.slice(0, 8)} at ${new Date().toISOString()}`);
  return { ok: true, verified };
}

/**
 * Ids of players that show the verified sign: their profile is verified AND the name they play under
 * is still the profile's name. A verified member who types a different name in a game gets no badge there.
 */
export async function verifiedPlayerIds(db: Db | Tx, rows: { id: string; name: string; profileId?: string | null }[]): Promise<Set<string>> {
  const ids = [...new Set(rows.map((r) => r.profileId).filter((x): x is string => !!x))];
  if (ids.length === 0) return new Set();
  const ps = await db.select({ id: profiles.id, name: profiles.name }).from(profiles).where(and(inArray(profiles.id, ids), eq(profiles.verified, true)));
  const byId = new Map(ps.map((p) => [p.id, p.name.toLowerCase()]));
  return new Set(rows.filter((r) => r.profileId && byId.get(r.profileId) === r.name.toLowerCase()).map((r) => r.id));
}

export async function adminDeleteProfile(id: string) {
  const db = await getDb();
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "Not found");
  await db.delete(profiles).where(eq(profiles.id, id));
  return { ok: true };
}

/** The stored code is hashed and cannot be read back, so the admin issues a fresh one that replaces the old. */
export async function adminIssueRecovery(id: string) {
  const db = await getDb();
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(404, "NOT_FOUND", "Not found");
  const code = newRecoveryCode();
  const rows = await db.update(profiles).set({ recoveryHash: hashRecovery(code) }).where(eq(profiles.id, id)).returning({ id: profiles.id });
  if (rows.length === 0) throw new ApiError(404, "NOT_FOUND", "Not found");
  // Audit line: profile id prefix only, never the code or the name.
  console.info(`[audit] admin issued a new recovery code for profile ${id.slice(0, 8)} at ${new Date().toISOString()}`);
  return { recoveryCode: code };
}

export async function adminGames() {
  const db = await getDb();
  const rows = await db
    .select({
      code: games.code,
      status: games.status,
      phase: games.phase,
      round: games.currentRound,
      storyteller: games.storytellerName,
      createdAt: games.createdAt,
      lastActivityAt: games.lastActivityAt,
      players: sql<number>`(select count(*)::int from players p where p.game_id = ${games.id} and p.status = 'active')`,
    })
    .from(games)
    .orderBy(desc(games.lastActivityAt))
    .limit(200);
  return { games: rows };
}

export async function adminDeleteGame(code: string) {
  const db = await getDb();
  await db.delete(games).where(eq(games.code, code.toUpperCase()));
  return { ok: true };
}

