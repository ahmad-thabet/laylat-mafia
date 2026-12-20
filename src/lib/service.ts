import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema, type Db } from "@/db";
import type { RemovalReason } from "./removal";
import { ApiError } from "./errors";
import {
  activeWakeGroups,
  assignDuties,
  checkWin,
  normalizeWakeOrder,
  resolveNight,
  NIGHT_SLOTS,
  type NightEntry,
  type NightSlot,
  type WakeRoleInfo,
  DEFAULT_ROLES,
  DEFAULT_SETUP,
  deriveCounts,
  roleGroupFor,
  succeedMafia,
  suggestSetup,
  type Setup,
  deal,
  deckTotal,
  generateCode,
  generateScreenCode,
  isValidScreenCode,
  normalizeScreenCode,
  isValidCode,
  MAX_PLAYERS,
  MAX_ROLES,
  MIN_PLAYERS_HARD,
  normalizeCode,
  SNIPER_SHOTS_MAX,
  suggestDeck,
  type Winner,
} from "./game-logic";
import { bearer, generateToken, hashToken, verifyToken } from "./tokens";
import { rateLimit } from "./rate-limit";
import { clearRoundLog, logRound, profileSnapshotForJoin, verifiedPlayerIds } from "./profiles";

const { removals, games, players, roles, rounds, assignments, nightRounds, nightActions, votes } = schema;

export type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];
type Game = typeof games.$inferSelect;
type Player = typeof players.$inferSelect;
type Role = typeof roles.$inferSelect;

export const localeSchema = z.enum(["en", "ar"]);

// ---------- helpers ----------

async function findGame(db: Db | Tx, rawCode: string): Promise<Game> {
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) throw new ApiError(404, "GAME_NOT_FOUND", "Game not found");
  const [g] = await db.select().from(games).where(eq(games.code, code)).limit(1);
  if (!g) throw new ApiError(404, "GAME_NOT_FOUND", "Game not found");
  return g;
}

async function bump(tx: Tx, gameId: string, set: Partial<typeof games.$inferInsert> = {}) {
  const [g] = await tx
    .update(games)
    .set({ ...set, version: sql`${games.version} + 1`, screenVersion: sql`${games.screenVersion} + 1`, updatedAt: new Date(), lastActivityAt: new Date() })
    .where(eq(games.id, gameId))
    .returning();
  return g;
}

function publicRole(r: Role) {
  return {
    id: r.id,
    key: r.key,
    nameEn: r.nameEn,
    nameAr: r.nameAr,
    descriptionEn: r.descriptionEn,
    descriptionAr: r.descriptionAr,
    team: r.team,
    emoji: r.emoji,
    color: r.color,
  };
}

async function currentRound(db: Db | Tx, game: Game) {
  if (game.currentRound < 1) return null;
  const [r] = await db
    .select()
    .from(rounds)
    .where(and(eq(rounds.gameId, game.id), eq(rounds.number, game.currentRound)))
    .limit(1);
  return r ?? null;
}

async function activePlayers(db: Db | Tx, gameId: string) {
  return db
    .select()
    .from(players)
    .where(and(eq(players.gameId, gameId), eq(players.status, "active")))
    .orderBy(asc(players.joinedAt), asc(players.name));
}

// ---------- create / public / join ----------

export async function createGame(req: Request, input: { storytellerName?: string; locale: "en" | "ar"; profileToken?: string }) {
  await rateLimit(req, "create", 20);
  const db = await getDb();
  // A signed-in creator's name comes from the profile (the server decides, not the form). A bad token never blocks: the typed name is used.
  const prof = await profileSnapshotForJoin(db, input.profileToken);
  const storytellerName = prof?.name ?? input.storytellerName;
  if (!storytellerName) throw new ApiError(400, "BAD_REQUEST", "Name required");
  const token = generateToken();
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateCode();
    try {
      await db.transaction(async (tx) => {
        const [g] = await tx
          .insert(games)
          .values({ code, screenCode: generateScreenCode(), storytellerTokenHash: hashToken(token), storytellerName, storytellerProfileId: prof?.id ?? null })
          .returning();
        const startCounts = deriveCounts(DEFAULT_SETUP, DEFAULT_ROLES.map((r) => ({ key: r.key, team: r.team, count: 0 }))) ?? {};
        await tx.insert(roles).values(
          DEFAULT_ROLES.map((r, i) => ({
            gameId: g.id,
            key: r.key,
            nameEn: r.nameEn,
            nameAr: r.nameAr,
            descriptionEn: r.descriptionEn,
            descriptionAr: r.descriptionAr,
            team: r.team,
            emoji: r.emoji,
            color: r.color,
            count: startCounts[r.key] ?? 0,
            group: roleGroupFor(r.key, r.team),
            wakesAtNight: r.nightOrder !== null,
            nightOrder: r.nightOrder,
            sortOrder: i,
          })),
        );
      });
      return { code, storytellerToken: token };
    } catch (e) {
      // Unique violation on code: retry with a fresh code.
      const msg = e instanceof Error ? `${e.message} ${(e as { code?: string }).code ?? ""}` : "";
      if (/23505|duplicate|unique/i.test(msg)) continue;
      throw e;
    }
  }
  throw new ApiError(503, "CODE_GENERATION_FAILED", "Could not allocate a game code");
}

export async function publicInfo(rawCode: string, req?: Request) {
  // Game codes are short, so the lookup is limited per IP to make guessing live games slow.
  if (req) await rateLimit(req, "game-info", 120);
  const db = await getDb();
  const code = normalizeCode(rawCode);
  if (!isValidCode(code)) return { exists: false as const };
  const [g] = await db.select().from(games).where(eq(games.code, code)).limit(1);
  if (!g) return { exists: false as const };
  const [c] = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(players)
    .where(and(eq(players.gameId, g.id), eq(players.status, "active")));
  return { exists: true as const, status: g.status, playerCount: c.n };
}

export const nameSchema = z
  .string()
  .transform((s) => s.trim().replace(/\s+/g, " "))
  .pipe(z.string().min(1).max(24));

export async function joinGame(req: Request, rawCode: string, input: { name: string; locale: "en" | "ar"; profileToken?: string }) {
  await rateLimit(req, "join", 60);
  const db = await getDb();
  const token = generateToken();
  const playerId = await db.transaction(async (tx) => {
    const g = await findGame(tx, rawCode);
    if (g.status === "ended") throw new ApiError(409, "GAME_ENDED", "This game has ended");
    if (g.status !== "lobby") throw new ApiError(409, "GAME_IN_PROGRESS", "The round already started");
    const existing = await tx.select().from(players).where(eq(players.gameId, g.id));
    if (existing.filter((p) => p.status === "active").length >= MAX_PLAYERS) {
      throw new ApiError(409, "GAME_FULL", "This game is full");
    }
    if (existing.some((p) => p.name.toLowerCase() === input.name.toLowerCase())) {
      throw new ApiError(409, "NAME_TAKEN", "That name is already taken");
    }
    const prof = await profileSnapshotForJoin(tx, input.profileToken);
    const [p] = await tx
      .insert(players)
      .values({
        gameId: g.id,
        name: input.name,
        tokenHash: hashToken(token),
        locale: input.locale,
        profileId: prof?.id ?? null,
        snapshotName: prof?.name ?? null,
        snapshotEmoji: prof?.avatar ?? null,
      })
      .returning();
    await bump(tx, g.id);
    return p.id;
  });
  return { playerId, playerToken: token };
}

// ---------- auth ----------

export async function authPlayer(req: Request, rawCode: string) {
  const db = await getDb();
  const g = await findGame(db, rawCode);
  const token = bearer(req);
  if (!token) throw new ApiError(401, "UNAUTHORIZED", "Missing token");
  const hash = hashToken(token);
  const candidates = await db.select().from(players).where(and(eq(players.gameId, g.id), eq(players.tokenHash, hash)));
  const p = candidates.find((c) => verifyToken(token, c.tokenHash));
  if (!p) throw new ApiError(401, "UNAUTHORIZED", "Invalid token");
  return { db, game: g, player: p };
}

export async function authStoryteller(req: Request, rawCode: string) {
  const db = await getDb();
  const g = await findGame(db, rawCode);
  if (!verifyToken(bearer(req), g.storytellerTokenHash)) {
    throw new ApiError(401, "UNAUTHORIZED", "Invalid storyteller token");
  }
  return { db, game: g };
}

// ---------- player state ----------

/** The storyteller shows the sign only while their profile is verified and still has the name used for the game. */
async function storytellerVerified(db: Db | Tx, game: Game): Promise<boolean> {
  if (!game.storytellerProfileId) return false;
  const ids = await verifiedPlayerIds(db, [{ id: "st", name: game.storytellerName, profileId: game.storytellerProfileId }]);
  return ids.has("st");
}

export async function playerState(game: Game, player: Player, db: Db) {
  const base = {
    code: game.code,
    status: game.status,
    phase: game.phase,
    winner: game.winner,
    round: game.currentRound,
    playerStatus: player.status,
    dealtAt: null as string | null,
    storytellerName: game.storytellerName,
    storytellerVerified: await storytellerVerified(db, game),
  };
  if (player.status === "kicked") {
    return { ...base, alive: false, players: [] as { id: string; name: string; verified: boolean }[] };
  }
  const rosterRows = await activePlayers(db, game.id);
  const rosterVerified = await verifiedPlayerIds(db, rosterRows);
  const roster = rosterRows.map((p) => ({ id: p.id, name: p.name, verified: rosterVerified.has(p.id) }));
  const lastEnded = await db
    .select({ winner: rounds.winner })
    .from(rounds)
    .where(and(eq(rounds.gameId, game.id), sql`${rounds.endedAt} is not null`))
    .orderBy(desc(rounds.number))
    .limit(1);
  const out: Record<string, unknown> = {
    ...base,
    alive: player.alive,
    players: roster,
    lastWinner: lastEnded[0]?.winner ?? null,
  };
  if (game.status === "playing") {
    const r = await currentRound(db, game);
    if (r) {
      out.dealtAt = r.startedAt.toISOString();
      const [row] = await db
        .select({ role: roles, alive: assignments.alive, silenced: assignments.silenced, shotsUsed: assignments.shotsUsed })
        .from(assignments)
        .innerJoin(roles, eq(roles.id, assignments.roleId))
        .where(and(eq(assignments.roundId, r.id), eq(assignments.playerId, player.id)))
        .limit(1);
      if (row) {
        let shown = row.role;
        if (row.role.team === "mafia" && player.mafiaDuty) {
          // The card follows the duty: an heir shows the Boss or Silent mafia card.
          const wantKey = player.mafiaDuty === "silence" ? "silent_mafia" : "boss";
          if (shown.key !== wantKey) {
            const [eff] = await db.select().from(roles).where(and(eq(roles.gameId, game.id), eq(roles.key, wantKey))).limit(1);
            if (eff) shown = eff;
          }
        }
        out.role = publicRole(shown);
        out.duty = player.mafiaDuty;
        out.alive = row.alive;
        out.silenced = row.silenced && row.alive;
        if (row.role.key === "sniper") out.shotsLeft = Math.max(0, game.sniperShots - row.shotsUsed);
      }
    }
  }
  if (game.votingEnabled && game.status === "playing") {
    const view = await votingView(db, game, false);
    const [mine] = view.active
      ? await db.select().from(votes).where(and(eq(votes.gameId, game.id), eq(votes.session, game.votingSession), eq(votes.voterPlayerId, player.id))).limit(1)
      : [];
    out.voting = { ...view, myVote: mine ? mine.targetPlayerId : undefined, canVote: view.open && out.alive === true };
  }
  return out as typeof base & { alive: boolean; players: { id: string; name: string; verified: boolean }[]; lastWinner?: Winner | null; role?: ReturnType<typeof publicRole>; silenced?: boolean; shotsLeft?: number };
}

export async function setPlayerLocale(req: Request, rawCode: string, locale: "en" | "ar") {
  const { db, game, player } = await authPlayer(req, rawCode);
  await db.transaction(async (tx) => {
    await tx.update(players).set({ locale }).where(eq(players.id, player.id));
    await bump(tx, game.id);
  });
}

// ---------- storyteller state ----------

export async function adminState(game: Game, db: Db) {
  const [roleRows, playerRows, roundRows, rd] = await Promise.all([
    db.select().from(roles).where(eq(roles.gameId, game.id)).orderBy(asc(roles.sortOrder)),
    activePlayers(db, game.id),
    db.select().from(rounds).where(eq(rounds.gameId, game.id)).orderBy(asc(rounds.number)),
    currentRound(db, game),
  ]);
  const kicked = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(players)
    .where(and(eq(players.gameId, game.id), eq(players.status, "kicked")));
  const removalRows = await db.select().from(removals).where(eq(removals.gameId, game.id)).orderBy(asc(removals.createdAt));
  const roleById = new Map(roleRows.map((r) => [r.id, r]));
  const assign = new Map<string, { roleId: string; alive: boolean; shotsUsed: number; silenced: boolean }>();
  if (rd && game.status === "playing") {
    const rows = await db.select().from(assignments).where(eq(assignments.roundId, rd.id));
    for (const a of rows) assign.set(a.playerId, a);
  }
  const verifiedSet = await verifiedPlayerIds(db, playerRows);
  const playerList = playerRows.map((p) => {
    const a = assign.get(p.id);
    const r = a ? roleById.get(a.roleId) : undefined;
    return {
      id: p.id,
      name: p.name,
      verified: verifiedSet.has(p.id),
      status: p.status,
      alive: a ? a.alive : p.alive,
      role: r ? publicRole(r) : null,
      silenced: a ? a.silenced && a.alive : false,
      duty: a && r?.team === "mafia" ? p.mafiaDuty : null,
      shotsLeft: r?.key === "sniper" && a ? Math.max(0, game.sniperShots - a.shotsUsed) : null,
    };
  });
  const night = game.status === "playing" ? await nightView(db, game, rd) : null;
  const wake = await wakeState(db, game, rd);
  const aliveRows = playerList.filter((p) => p.role && p.alive);
  const aliveMafia = aliveRows.filter((p) => p.role!.team === "mafia").length;
  return {
    game: {
      code: game.code,
      status: game.status,
      phase: game.phase,
      round: game.currentRound,
      winner: game.winner,
      storytellerName: game.storytellerName,
      storytellerVerified: await storytellerVerified(db, game),
    },
    players: playerList,
    kickedCount: kicked[0].n,
    removals: removalRows.map((r) => ({ id: r.id, playerName: r.playerName, round: r.roundNumber, reason: r.reason, note: r.note, at: r.createdAt.toISOString() })),
    setup: game.setup,
    screenCode: game.screenCode,
    screenStyle: game.screenStyle === "fun" ? "fun" : "calm",
    voting: await votingView(db, game, true),
    night,
    ...wake,
    roles: roleRows.map((r) => ({
      ...publicRole(r),
      group: r.group,
      count: r.count,
      wakesAtNight: r.wakesAtNight,
      nightOrder: r.nightOrder,
    })),
    deckTotal: deckTotal(roleRows),
    citizens: Math.max(0, playerRows.length - deckTotal(roleRows)),
    sniperShots: game.sniperShots,
    suggestedDeck: suggestDeck(playerRows.length),
    alive: { mafia: aliveMafia, others: aliveRows.length - aliveMafia },
    rounds: roundRows.map((r) => ({ number: r.number, winner: r.winner, ended: r.endedAt !== null })),
  };
}

// ---------- storyteller mutations ----------

/** Auth + rate limit + transaction + version bump for every admin mutation. */
async function mutate<T>(req: Request, rawCode: string, fn: (tx: Tx, game: Game) => Promise<T>): Promise<T> {
  await rateLimit(req, "admin", 240);
  const { db, game } = await authStoryteller(req, rawCode);
  return db.transaction(async (tx) => {
    const result = await fn(tx, game);
    await bump(tx, game.id);
    return result;
  });
}

async function reload(tx: Tx, gameId: string): Promise<Game> {
  const [g] = await tx.select().from(games).where(eq(games.id, gameId)).limit(1);
  return g;
}

/** A removed duty holder (vote, kill, sniper, bomber, kick) hands the duty to a random alive plain or special mafia. */
async function applySuccession(tx: Tx, roundId: string, gameId: string) {
  const rows = await tx
    .select({ p: players, a: assignments, r: roles })
    .from(assignments)
    .innerJoin(players, eq(players.id, assignments.playerId))
    .innerJoin(roles, eq(roles.id, assignments.roleId))
    .where(and(eq(assignments.roundId, roundId), eq(players.gameId, gameId)));
  const mafia = rows
    .filter((x) => x.r.team === "mafia")
    .map((x) => ({
      id: x.p.id,
      key: x.r.key,
      group: x.r.group,
      alive: x.a.alive && x.p.status === "active",
      duty: x.p.mafiaDuty,
    }));
  for (const [pid, duty] of succeedMafia(mafia)) {
    await tx.update(players).set({ mafiaDuty: duty }).where(eq(players.id, pid));
  }
}

/** Re-check win condition after any alive/kick change. */
async function recheckWin(tx: Tx, game: Game) {
  if (game.status !== "playing") return;
  const rd = await currentRound(tx, game);
  if (!rd) return;
  await applySuccession(tx, rd.id, game.id);
  const rows = await tx
    .select({ team: roles.team })
    .from(assignments)
    .innerJoin(players, eq(players.id, assignments.playerId))
    .innerJoin(roles, eq(roles.id, assignments.roleId))
    .where(and(eq(assignments.roundId, rd.id), eq(assignments.alive, true), eq(players.status, "active")));
  const winner = checkWin(rows);
  if (winner) {
    await tx.update(rounds).set({ endedAt: new Date(), winner }).where(eq(rounds.id, rd.id));
    await tx.update(games).set({ winner, phase: "ended" }).where(eq(games.id, game.id));
    await logRound(tx, game, rd.id, rd.number, winner);
  } else if (game.phase === "ended") {
    // A correction undid the win: resume the round.
    await tx.update(rounds).set({ endedAt: null, winner: null }).where(eq(rounds.id, rd.id));
    await tx.update(games).set({ winner: null, phase: "day" }).where(eq(games.id, game.id));
    await clearRoundLog(tx, game.id, rd.number);
  }
}

async function clearSilence(tx: Tx, game: Game) {
  const rd = await currentRound(tx, game);
  if (rd) await tx.update(assignments).set({ silenced: false }).where(eq(assignments.roundId, rd.id));
}

async function dealRound(tx: Tx, game: Game, roundNumber: number) {
  const active = await activePlayers(tx, game.id);
  const roleRows = await tx.select().from(roles).where(eq(roles.gameId, game.id));
  const citizen = roleRows.find((r) => r.key === "citizen");
  if (!citizen) throw new ApiError(400, "NO_CITIZEN_ROLE", "The Citizen role is required");
  await tx.delete(rounds).where(and(eq(rounds.gameId, game.id), eq(rounds.number, roundNumber)));
  await clearRoundLog(tx, game.id, roundNumber);
  const [rd] = await tx.insert(rounds).values({ gameId: game.id, number: roundNumber }).returning();
  const dealt = deal(
    active.map((p) => p.id),
    roleRows,
    citizen.id,
  );
  await tx.insert(assignments).values(dealt.map((d) => ({ roundId: rd.id, playerId: d.playerId, roleId: d.roleId })));
  await tx.update(players).set({ alive: true, mafiaDuty: null }).where(eq(players.gameId, game.id));
  const roleOf = new Map(roleRows.map((r) => [r.id, r]));
  const mafia = dealt
    .map((d) => ({ id: d.playerId, r: roleOf.get(d.roleId)! }))
    .filter((x) => x.r.team === "mafia")
    .map((x) => ({ id: x.id, key: x.r.key, group: x.r.group }));
  for (const [pid, duty] of assignDuties(mafia, game.setup)) {
    await tx.update(players).set({ mafiaDuty: duty }).where(eq(players.id, pid));
  }
  await tx.insert(nightRounds).values({ gameId: game.id, roundId: rd.id, number: 1 });
  await tx.update(games).set({ status: "playing", phase: "night", winner: null, currentRound: roundNumber }).where(eq(games.id, game.id));
}

async function startRound(tx: Tx, game: Game) {
  const active = await activePlayers(tx, game.id);
  if (active.length < MIN_PLAYERS_HARD) {
    throw new ApiError(400, "TOO_FEW_PLAYERS", `At least ${MIN_PLAYERS_HARD} players are needed`);
  }
  // Idempotent guard: only one request can flip lobby -> playing.
  const claimed = await tx
    .update(games)
    .set({ status: "playing" })
    .where(and(eq(games.id, game.id), eq(games.status, "lobby")))
    .returning({ id: games.id });
  if (claimed.length === 0) throw new ApiError(409, "GAME_IN_PROGRESS", "A round is already running");
  await dealRound(tx, game, game.currentRound + 1);
}

async function endRound(tx: Tx, game: Game, winner: Winner = "none") {
  if (game.status !== "playing") throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
  const rd = await currentRound(tx, game);
  if (rd) {
    await tx
      .update(rounds)
      .set({ endedAt: rd.endedAt ?? new Date(), winner: rd.winner ?? winner })
      .where(eq(rounds.id, rd.id));
    await logRound(tx, game, rd.id, rd.number, rd.winner ?? winner);
  }
  await tx.update(games).set({ status: "lobby", phase: "lobby", winner: null }).where(eq(games.id, game.id));
  await tx.update(players).set({ alive: true }).where(eq(players.gameId, game.id));
}

async function applySetup(tx: Tx, g: Game, setup: Setup) {
  const rs = await tx.select().from(roles).where(eq(roles.gameId, g.id));
  const counts = deriveCounts(setup, rs);
  if (!counts) throw new ApiError(400, "MAFIA_COUNT_TOO_LOW", "The mafia count is smaller than the chosen mafia types");
  await tx.update(games).set({ setup }).where(eq(games.id, g.id));
  for (const r of rs) {
    if (r.key in counts) await tx.update(roles).set({ count: counts[r.key] }).where(eq(roles.id, r.id));
  }
}

export const setupSchema = z.object({
  mafiaCount: z.number().int().min(1).max(MAX_PLAYERS),
  boss: z.boolean(),
  silent: z.boolean(),
  specialMafia: z.boolean(),
  cards: z.object({ detective: z.boolean(), doctor: z.boolean(), sniper: z.boolean(), bomber: z.boolean() }),
  doctorBlocksSniper: z.boolean().default(false), // optional for legacy (pre-v0.11) clients
  sniperShots: z.number().int().min(1).max(SNIPER_SHOTS_MAX).optional(),
});



// ---------- v0.12: TV screen, reveal ----------

const screenBuckets = new Map<string, { win: number; hits: number }>();
/** Best-effort per-code limiter (in memory, per instance). The CDN and ETag/304 do the real work. */
const missBuckets = new Map<string, { win: number; hits: number }>();
/** Best-effort per-IP limit on wrong screen codes (guessing). Counts misses only, so real TVs are never affected. */
function missLimit(ip: string, limit = 30) {
  const win = Math.floor(Date.now() / 60000);
  const b = missBuckets.get(ip);
  if (!b || b.win !== win) {
    if (missBuckets.size > 2000) missBuckets.clear();
    missBuckets.set(ip, { win, hits: 1 });
    return;
  }
  b.hits += 1;
  if (b.hits > limit) throw new ApiError(429, "RATE_LIMITED", "Too many requests, slow down");
}

function screenLimit(code: string, limit = 600) {
  const win = Math.floor(Date.now() / 60000);
  const b = screenBuckets.get(code);
  if (!b || b.win !== win) {
    if (screenBuckets.size > 500) screenBuckets.clear();
    screenBuckets.set(code, { win, hits: 1 });
    return;
  }
  b.hits += 1;
  if (b.hits > limit) throw new ApiError(429, "RATE_LIMITED", "Too many requests, slow down");
}

/**
 * Public whitelist view for the TV. Only names, the round number, a revealed result and, at the end,
 * the winner and every role. Pending entries, unrevealed results and saves never appear.
 * A wrong code and an ended game are the same 404.
 */
export async function screenState(rawCode: string, req?: Request) {
  const code = normalizeScreenCode(rawCode);
  const notFound = new ApiError(404, "SCREEN_NOT_FOUND", "Screen not found");
  const ip = req ? (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim() || "local" : null;
  const miss = () => {
    if (ip) missLimit(ip);
    return notFound;
  };
  if (!isValidScreenCode(code)) throw miss();
  screenLimit(code);
  const db = await getDb();
  const [g] = await db.select().from(games).where(eq(games.screenCode, code)).limit(1);
  if (!g || g.status === "ended") throw miss();
  const roster = await activePlayers(db, g.id);
  const vSet = await verifiedPlayerIds(db, roster);
  const base = {
    etag: `W/"${g.version}-${g.screenVersion}"`,
    status: g.status as "lobby" | "playing",
    phase: g.phase,
    style: (g.screenStyle === "fun" ? "fun" : "calm") as "calm" | "fun",
    round: g.currentRound,
  };
  const rd = g.status === "playing" ? await currentRound(db, g) : null;
  if (!rd) {
    return { ...base, alive: roster.map((p) => ({ name: p.name, verified: vSet.has(p.id) })), result: null, end: null };
  }
  const night = await latestNight(db, rd.id);
  const ps = await roundPlayers(db, g, rd.id);
  const pending = night?.state === "committed";
  const preCommit = pending ? night.undo as { phase: Game["phase"]; assignments: { id: string; alive: boolean }[] } : null;
  const before = preCommit ? new Map(preCommit.assignments.map((a) => [a.id, a.alive])) : null;
  const aliveNow = (p: RoundPlayer) => (before ? (before.get(p.id) ?? p.alive) : p.alive);
  const alive = ps.filter(aliveNow).map((p) => ({ name: p.name, verified: vSet.has(p.id) }));
  let result: { deaths: string[]; silenced: string[] } | null = null;
  if (night?.state === "revealed" && night.result) {
    const r = (night.result as { result: ReturnType<typeof resolveNight> }).result;
    const nm = (id: string) => ps.find((p) => p.id === id)?.name ?? "";
    result = { deaths: r.deaths.map((d) => nm(d.id)), silenced: r.silenced.map((id) => nm(id)) };
  }
  let end: null | { winner: Winner; roles: { name: string; nameEn: string; nameAr: string; emoji: string; team: "mafia" | "citizens"; alive: boolean }[] } = null;
  if (g.winner && !pending) {
    const rows = await db
      .select({ p: players, r: roles, a: assignments })
      .from(assignments)
      .innerJoin(players, eq(players.id, assignments.playerId))
      .innerJoin(roles, eq(roles.id, assignments.roleId))
      .where(and(eq(assignments.roundId, rd.id), eq(players.status, "active")));
    end = {
      winner: g.winner,
      roles: rows.map((x) => ({ name: x.p.name, nameEn: x.r.nameEn, nameAr: x.r.nameAr, emoji: x.r.emoji, team: x.r.team, alive: x.a.alive })),
    };
  }
  // A winning commit can end the internal phase before the storyteller announces it.
  return { ...base, phase: preCommit?.phase ?? base.phase, alive: end ? [] : alive, result: end ? null : result, end };
}

// ---------- night log, commit, undo (v0.11) ----------

type NightRow = typeof nightRounds.$inferSelect;

async function latestNight(db: Db | Tx, roundId: string): Promise<NightRow | null> {
  const [n] = await db.select().from(nightRounds).where(eq(nightRounds.roundId, roundId)).orderBy(desc(nightRounds.number)).limit(1);
  return n ?? null;
}

interface RoundPlayer {
  id: string;
  name: string;
  roleKey: string;
  team: "mafia" | "citizens";
  alive: boolean;
  duty: "kill" | "silence" | "both" | null;
  shotsUsed: number;
  silenced: boolean;
}

async function roundPlayers(db: Db | Tx, game: Game, roundId: string): Promise<RoundPlayer[]> {
  const rows = await db
    .select({ p: players, a: assignments, r: roles })
    .from(assignments)
    .innerJoin(players, eq(players.id, assignments.playerId))
    .innerJoin(roles, eq(roles.id, assignments.roleId))
    .where(and(eq(assignments.roundId, roundId), eq(players.gameId, game.id), eq(players.status, "active")));
  return rows.map((x) => ({
    id: x.p.id,
    name: x.p.name,
    roleKey: x.r.key,
    team: x.r.team,
    alive: x.a.alive,
    duty: x.r.team === "mafia" ? x.p.mafiaDuty : null,
    shotsUsed: x.a.shotsUsed,
    silenced: x.a.silenced,
  }));
}

/** Who has to act tonight: one slot per acting alive player. */
function nightSlots(game: Game, ps: RoundPlayer[]) {
  const out: { slot: NightSlot; actorId: string; actorName: string; roleKey: string }[] = [];
  const add = (slot: NightSlot, p: RoundPlayer) => out.push({ slot, actorId: p.id, actorName: p.name, roleKey: p.roleKey });
  for (const p of ps) {
    if (!p.alive) continue;
    if (p.team === "mafia" && (p.duty === "kill" || p.duty === "both")) add("kill", p);
    if (p.team === "mafia" && (p.duty === "silence" || p.duty === "both")) add("silence", p);
    if (p.roleKey === "doctor") add("protect", p);
    if (p.roleKey === "sniper" && p.shotsUsed < game.sniperShots) add("shoot", p);
    if (p.roleKey === "detective") add("check", p);
  }
  return out.sort((a, b) => NIGHT_SLOTS.indexOf(a.slot) - NIGHT_SLOTS.indexOf(b.slot));
}

function roleInfos(rs: Role[], present: Set<string>): WakeRoleInfo[] {
  return rs.map((r) => ({ key: r.key, team: r.team, wakesAtNight: r.wakesAtNight, nightOrder: r.nightOrder, present: present.has(r.id) }));
}

export type NightView = Awaited<ReturnType<typeof nightView>>;

/** Storyteller-only view of the current night. Never sent to players or screens. */
async function nightView(db: Db | Tx, game: Game, rd: typeof rounds.$inferSelect | null) {
  if (!rd) return null;
  const night = await latestNight(db, rd.id);
  if (!night) return null;
  const ps = await roundPlayers(db, game, rd.id);
  const entries = await db.select().from(nightActions).where(eq(nightActions.nightId, night.id));
  const name = (id: string | null) => ps.find((p) => p.id === id)?.name ?? "";
  const slots = nightSlots(game, ps).map((s) => {
    const e = entries.find((x) => x.actorPlayerId === s.actorId && x.slot === s.slot);
    return { ...s, logged: !!e, targetId: e?.targetPlayerId ?? null, targetName: name(e?.targetPlayerId ?? null), skipped: !!e && !e.targetPlayerId };
  });
  // Last night's protected player per doctor, for the repeat warning.
  const prev = await db
    .select({ a: nightActions })
    .from(nightActions)
    .innerJoin(nightRounds, eq(nightRounds.id, nightActions.nightId))
    .where(and(eq(nightRounds.roundId, rd.id), eq(nightRounds.number, night.number - 1), eq(nightActions.slot, "protect")));
  const res = night.result as null | {
    result: ReturnType<typeof resolveNight>;
  };
  let result = null;
  if (res) {
    const r = res.result;
    result = {
      deaths: r.deaths.map((d) => ({ id: d.id, name: name(d.id), cause: d.cause })),
      silenced: r.silenced.map((id) => ({ id, name: name(id) })),
      saved: r.saved.map((id) => ({ id, name: name(id) })),
      shots: r.shots.map((x) => ({ ...x, sniperName: name(x.sniperId), targetName: name(x.targetId) })),
      detective: r.detective.map((x) => ({ ...x, actorName: name(x.actorId), targetName: name(x.targetId) })),
    };
  }
  return {
    id: night.id,
    number: night.number,
    state: night.state,
    slots,
    complete: slots.every((s) => s.logged),
    lastProtect: prev.map((x) => ({ actorId: x.a.actorPlayerId, targetId: x.a.targetPlayerId })),
    result,
    canUndo: night.state === "committed",
  };
}

async function wakeState(db: Db | Tx, game: Game, rd: typeof rounds.$inferSelect | null) {
  const rs = await db.select().from(roles).where(eq(roles.gameId, game.id)).orderBy(asc(roles.sortOrder));
  let present = new Set<string>();
  const alivePresent = new Set<string>();
  if (rd && game.status === "playing") {
    const rows = await db
      .select({ r: roles, a: assignments })
      .from(assignments)
      .innerJoin(roles, eq(roles.id, assignments.roleId))
      .innerJoin(players, eq(players.id, assignments.playerId))
      .where(and(eq(assignments.roundId, rd.id), eq(players.status, "active")));
    present = new Set(rows.map((x) => x.r.id));
    for (const x of rows) {
      if (!x.a.alive) continue;
      alivePresent.add(x.r.team === "mafia" ? "mafia" : x.r.key);
    }
  } else {
    for (const r of rs) if (r.count > 0) present.add(r.id);
    for (const r of rs) if (r.count > 0) alivePresent.add(r.team === "mafia" ? "mafia" : r.key);
  }
  const order = normalizeWakeOrder(game.wakeOrder, roleInfos(rs, present));
  return { wakeOrder: order, wakeGroups: activeWakeGroups(order, alivePresent) };
}

export const wakeOrderSchema = z.object({ groups: z.array(z.array(z.string().min(1).max(40)).min(1).max(20)).max(20) });
export const nightActionSchema = z.object({
  slot: z.enum(["kill", "silence", "protect", "check", "shoot"]),
  actorId: z.string().uuid(),
  targetId: z.string().uuid().nullable(),
  override: z.boolean().optional(),
});
export const nightActionDeleteSchema = z.object({ slot: nightActionSchema.shape.slot, actorId: z.string().uuid() });

async function openNight(tx: Tx, g: Game) {
  if (g.status !== "playing" || g.phase !== "night") throw new ApiError(409, "NOT_NIGHT", "The night log works during the night");
  const rd = await currentRound(tx, g);
  if (!rd) throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
  let n = await latestNight(tx, rd.id);
  if (!n) {
    await tx.insert(nightRounds).values({ gameId: g.id, roundId: rd.id, number: 1 });
    n = (await latestNight(tx, rd.id))!;
  }
  if (n.state !== "open") throw new ApiError(409, "NIGHT_LOCKED", "This night is already committed");
  return { rd, night: n };
}

const nightActions_ = {
  putWakeOrder: (req: Request, code: string, input: z.infer<typeof wakeOrderSchema>) =>
    mutate(req, code, async (tx, g) => {
      const rd = await currentRound(tx, g);
      const { wakeOrder } = await wakeState(tx, g, rd);
      const valid = new Set(wakeOrder.flat());
      for (const k of input.groups.flat()) if (!valid.has(k)) throw new ApiError(400, "INVALID_INPUT", "Unknown wake key");
      const rs = await tx.select().from(roles).where(eq(roles.gameId, g.id));
      const keys = normalizeWakeOrder(input.groups, roleInfos(rs, new Set(rs.map((r) => r.id))));
      await tx.update(games).set({ wakeOrder: keys }).where(eq(games.id, g.id));
    }),

  logAction: (req: Request, code: string, input: z.infer<typeof nightActionSchema>) =>
    mutate(req, code, async (tx, g) => {
      const { rd, night } = await openNight(tx, g);
      const ps = await roundPlayers(tx, g, rd.id);
      const slot = nightSlots(g, ps).find((s) => s.slot === input.slot && s.actorId === input.actorId);
      if (!slot) throw new ApiError(400, "NOT_AN_ACTOR", "That player has no such action tonight");
      if (input.targetId) {
        const t = ps.find((p) => p.id === input.targetId);
        if (!t) throw new ApiError(404, "PLAYER_NOT_FOUND", "Player not found");
        if (!t.alive) throw new ApiError(409, "ALREADY_OUT", "That player is already out");
        if ((input.slot === "shoot" || input.slot === "check") && input.targetId === input.actorId) {
          throw new ApiError(400, "INVALID_TARGET", "A player cannot target himself with this action");
        }
        if (input.slot === "protect" && !input.override) {
          const prev = await tx
            .select({ t: nightActions.targetPlayerId })
            .from(nightActions)
            .innerJoin(nightRounds, eq(nightRounds.id, nightActions.nightId))
            .where(and(eq(nightRounds.roundId, rd.id), eq(nightRounds.number, night.number - 1), eq(nightActions.slot, "protect"), eq(nightActions.actorPlayerId, input.actorId)));
          if (prev[0]?.t === input.targetId) throw new ApiError(409, "DOCTOR_REPEAT", "The doctor cannot protect the same player two nights in a row");
        }
      }
      await tx.delete(nightActions).where(and(eq(nightActions.nightId, night.id), eq(nightActions.actorPlayerId, input.actorId), eq(nightActions.slot, input.slot)));
      await tx.insert(nightActions).values({ nightId: night.id, actorPlayerId: input.actorId, slot: input.slot, targetPlayerId: input.targetId });
    }),

  deleteAction: (req: Request, code: string, input: z.infer<typeof nightActionDeleteSchema>) =>
    mutate(req, code, async (tx, g) => {
      const { night } = await openNight(tx, g);
      await tx.delete(nightActions).where(and(eq(nightActions.nightId, night.id), eq(nightActions.actorPlayerId, input.actorId), eq(nightActions.slot, input.slot)));
    }),

  /** Resolves the logged night: protect, kill, silence, shot, check. Stores a snapshot for undo. */
  commit: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      const { rd, night } = await openNight(tx, g);
      const ps = await roundPlayers(tx, g, rd.id);
      const slots = nightSlots(g, ps);
      const entries = await tx.select().from(nightActions).where(eq(nightActions.nightId, night.id));
      const missing = slots.filter((s) => !entries.some((e) => e.actorPlayerId === s.actorId && e.slot === s.slot));
      if (missing.length) throw new ApiError(409, "NIGHT_INCOMPLETE", "Every acting player needs an entry or a skip");
      const result = resolveNight(
        ps.map((p) => ({ id: p.id, team: p.team, alive: p.alive })),
        entries.map((e) => ({ slot: e.slot as NightSlot, actorId: e.actorPlayerId, targetId: e.targetPlayerId })) as NightEntry[],
        { doctorBlocksSniper: g.setup.doctorBlocksSniper },
      );
      const allPlayers = await tx.select().from(players).where(eq(players.gameId, g.id));
      const snapshot = {
        phase: g.phase,
        winner: g.winner,
        roundEnded: rd.endedAt !== null,
        assignments: ps.map((p) => ({ id: p.id, alive: p.alive, silenced: p.silenced, shotsUsed: p.shotsUsed })),
        duties: allPlayers.map((p) => ({ id: p.id, alive: p.alive, duty: p.mafiaDuty })),
      };
      const dead = result.deaths.map((d) => d.id);
      if (dead.length) {
        await tx.update(assignments).set({ alive: false }).where(and(eq(assignments.roundId, rd.id), inArray(assignments.playerId, dead)));
        await tx.update(players).set({ alive: false }).where(inArray(players.id, dead));
      }
      await clearSilence(tx, g);
      if (result.silenced.length) {
        await tx.update(assignments).set({ silenced: true }).where(and(eq(assignments.roundId, rd.id), inArray(assignments.playerId, result.silenced)));
      }
      for (const sh of result.shots) {
        const row = ps.find((p) => p.id === sh.sniperId)!;
        await tx
          .update(assignments)
          .set({ shotsUsed: row.shotsUsed + 1 })
          .where(and(eq(assignments.roundId, rd.id), eq(assignments.playerId, sh.sniperId)));
      }
      await tx
        .update(nightRounds)
        .set({ state: "committed", committedAt: new Date(), result: { result }, undo: snapshot })
        .where(eq(nightRounds.id, night.id));
      await recheckWin(tx, g);
    }),

  /** Announces the committed night on the TV. After this the night is locked (no undo). */
  reveal: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "playing") throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      const rd = await currentRound(tx, g);
      const night = rd ? await latestNight(tx, rd.id) : null;
      if (!night || night.state !== "committed") throw new ApiError(409, "NOTHING_TO_REVEAL", "Commit the night before showing the result");
      await tx.update(nightRounds).set({ state: "revealed", revealedAt: new Date() }).where(eq(nightRounds.id, night.id));
      await tx.update(games).set({ revealedRound: night.number }).where(eq(games.id, g.id));
    }),

  /** v0.24: the storyteller picks the TV scene and sound style. */
  setScreenStyle: (req: Request, code: string, input: z.infer<typeof screenStyleSchema>) =>
    mutate(req, code, async (tx, g) => {
      if (g.status === "ended") throw new ApiError(409, "GAME_ENDED", "This game has ended");
      await tx.update(games).set({ screenStyle: input.style }).where(eq(games.id, g.id));
    }),

  /** New screen code. The old one stops working. */
  regenerateScreen: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      for (let i = 0; i < 10; i++) {
        try {
          await tx.execute(sql`savepoint sc`);
          await tx.update(games).set({ screenCode: generateScreenCode() }).where(eq(games.id, g.id));
          await tx.execute(sql`release savepoint sc`);
          return;
        } catch {
          await tx.execute(sql`rollback to savepoint sc`);
        }
      }
      throw new ApiError(503, "CODE_GENERATION_FAILED", "Could not allocate a screen code");
    }),

  /** Restores the state before the commit. Only until the result is announced. */
  undo: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "playing" && g.phase !== "ended") throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      const rd = await currentRound(tx, g);
      if (!rd) throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      const night = await latestNight(tx, rd.id);
      if (!night || night.state !== "committed") throw new ApiError(409, "NOTHING_TO_UNDO", "There is no committed night to undo");
      const snap = night.undo as {
        phase: Game["phase"];
        winner: Game["winner"];
        roundEnded: boolean;
        assignments: { id: string; alive: boolean; silenced: boolean; shotsUsed: number }[];
        duties: { id: string; alive: boolean; duty: Player["mafiaDuty"] }[];
      };
      for (const a of snap.assignments) {
        await tx.update(assignments).set({ alive: a.alive, silenced: a.silenced, shotsUsed: a.shotsUsed }).where(and(eq(assignments.roundId, rd.id), eq(assignments.playerId, a.id)));
      }
      for (const p of snap.duties) await tx.update(players).set({ alive: p.alive, mafiaDuty: p.duty }).where(eq(players.id, p.id));
      if (g.phase === "ended" && !snap.roundEnded) {
        await tx.update(rounds).set({ endedAt: null, winner: null }).where(eq(rounds.id, rd.id));
        await clearRoundLog(tx, g.id, rd.number);
      }
      await tx.update(games).set({ phase: snap.phase, winner: snap.winner, status: "playing" }).where(eq(games.id, g.id));
      await tx.update(nightRounds).set({ state: "open", committedAt: null, result: null, undo: null }).where(eq(nightRounds.id, night.id));
    }),
};


// ---------- v0.21: player voting add-on ----------

export type VotingView = {
  enabled: boolean;
  abstain: boolean;
  /** Voting is open right now (this round, game running). */
  open: boolean;
  /** A voting session exists for the current round, so counts are shown (open or closed). */
  active: boolean;
  eligible: number;
  voted: number;
  abstained: number;
  tally: { id: string; name: string; count: number; voters?: string[] }[];
  missing?: string[];
  leaders: string[];
  tie: boolean;
};

/** Counts only votes from alive voters for alive targets. Names are for the storyteller only. */
async function votingView(db: Db | Tx, game: Game, withNames: boolean): Promise<VotingView> {
  const empty: VotingView = {
    enabled: game.votingEnabled,
    abstain: game.votingAbstain,
    open: false,
    active: false,
    eligible: 0,
    voted: 0,
    abstained: 0,
    tally: [],
    leaders: [],
    tie: false,
  };
  if (!game.votingEnabled || game.status !== "playing") return empty;
  const rd = await currentRound(db, game);
  if (!rd) return empty;
  const active = game.votingSession > 0 && game.votingRound === game.currentRound;
  const rows = await db
    .select({ p: players, alive: assignments.alive })
    .from(assignments)
    .innerJoin(players, eq(players.id, assignments.playerId))
    .where(and(eq(assignments.roundId, rd.id), eq(players.gameId, game.id), eq(players.status, "active")));
  const alive = rows.filter((r) => r.alive).map((r) => r.p);
  const open = game.votingOpen && active;
  if (!active) return { ...empty, open: false, eligible: alive.length };
  const cast = await db.select().from(votes).where(and(eq(votes.gameId, game.id), eq(votes.session, game.votingSession)));
  const aliveIds = new Set(alive.map((p) => p.id));
  const valid = cast.filter((v) => aliveIds.has(v.voterPlayerId) && (v.targetPlayerId === null || aliveIds.has(v.targetPlayerId)));
  const nameOf = new Map(alive.map((p) => [p.id, p.name]));
  const tally = alive.map((p) => {
    const mine = valid.filter((v) => v.targetPlayerId === p.id);
    return { id: p.id, name: p.name, count: mine.length, ...(withNames ? { voters: mine.map((v) => nameOf.get(v.voterPlayerId) ?? "") } : {}) };
  });
  tally.sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const top = tally[0]?.count ?? 0;
  const leaders = top > 0 ? tally.filter((t) => t.count === top).map((t) => t.id) : [];
  const votedIds = new Set(valid.map((v) => v.voterPlayerId));
  return {
    enabled: true,
    abstain: game.votingAbstain,
    open,
    active: true,
    eligible: alive.length,
    voted: votedIds.size,
    abstained: valid.filter((v) => v.targetPlayerId === null).length,
    tally,
    ...(withNames ? { missing: alive.filter((p) => !votedIds.has(p.id)).map((p) => p.name) } : {}),
    leaders,
    tie: leaders.length > 1,
  };
}

export const votingSettingsSchema = z.object({ enabled: z.boolean().optional(), abstain: z.boolean().optional() });
export const screenStyleSchema = z.object({ style: z.enum(["calm", "fun"]) });
export const castVoteSchema = z.object({ targetId: z.string().uuid().nullable() });

export const votingAdmin = {
  settings: (req: Request, code: string, input: z.infer<typeof votingSettingsSchema>) =>
    mutate(req, code, async (tx, g) => {
      if (g.status === "ended") throw new ApiError(409, "GAME_ENDED", "This game has ended");
      const set: Partial<typeof games.$inferInsert> = {};
      if (input.enabled !== undefined) {
        set.votingEnabled = input.enabled;
        if (!input.enabled) set.votingOpen = false;
      }
      if (input.abstain !== undefined) set.votingAbstain = input.abstain;
      if (Object.keys(set).length) await tx.update(games).set(set).where(eq(games.id, g.id));
    }),
  open: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      if (!g.votingEnabled) throw new ApiError(409, "VOTING_OFF", "Voting is turned off for this game");
      if (g.status !== "playing") throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      if (g.votingOpen && g.votingRound === g.currentRound) return;
      await tx
        .update(games)
        .set({ votingOpen: true, votingSession: sql`${games.votingSession} + 1`, votingRound: g.currentRound })
        .where(eq(games.id, g.id));
    }),
  close: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      await tx.update(games).set({ votingOpen: false }).where(eq(games.id, g.id));
    }),
};

export async function castVote(req: Request, rawCode: string, input: z.infer<typeof castVoteSchema>) {
  await rateLimit(req, "vote", 300);
  const { db, game, player } = await authPlayer(req, rawCode);
  return db.transaction(async (tx) => {
    const [g] = await tx.select().from(games).where(eq(games.id, game.id)).limit(1);
    if (!g.votingEnabled || g.status !== "playing" || !g.votingOpen || g.votingRound !== g.currentRound) {
      throw new ApiError(409, "VOTING_CLOSED", "Voting is not open");
    }
    if (player.status !== "active") throw new ApiError(403, "NOT_ALLOWED", "You were removed from this game");
    const rd = await currentRound(tx, g);
    if (!rd) throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
    const rows = await tx
      .select({ id: assignments.playerId, alive: assignments.alive })
      .from(assignments)
      .innerJoin(players, eq(players.id, assignments.playerId))
      .where(and(eq(assignments.roundId, rd.id), eq(players.status, "active")));
    const me = rows.find((r) => r.id === player.id);
    if (!me || !me.alive) throw new ApiError(403, "NOT_ALLOWED", "Only alive players can vote");
    if (input.targetId === null) {
      if (!g.votingAbstain) throw new ApiError(400, "ABSTAIN_OFF", "Abstaining is not allowed in this game");
    } else if (!rows.some((r) => r.id === input.targetId && r.alive)) {
      throw new ApiError(400, "INVALID_INPUT", "Pick an alive player");
    }
    await tx
      .insert(votes)
      .values({ gameId: g.id, session: g.votingSession, voterPlayerId: player.id, targetPlayerId: input.targetId })
      .onConflictDoUpdate({
        target: [votes.gameId, votes.session, votes.voterPlayerId],
        set: { targetPlayerId: input.targetId, updatedAt: new Date() },
      });
    await bump(tx, g.id);
    return { ok: true };
  });
}

export const winnerSchema = z.enum(["mafia", "citizens", "none"]);

export const adminActions = {
  ...nightActions_,
  start: (req: Request, code: string) => mutate(req, code, (tx, g) => startRound(tx, g)),

  endRound: (req: Request, code: string, winner?: Winner) =>
    mutate(req, code, (tx, g) => endRound(tx, g, winner ?? "none")),

  newRound: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      if (g.status === "ended") throw new ApiError(409, "GAME_ENDED", "This game has ended");
      if (g.status === "playing") await endRound(tx, g);
      await startRound(tx, await reload(tx, g.id));
    }),

  restart: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "playing") throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      await dealRound(tx, g, g.currentRound);
    }),

  endGame: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      if (g.status === "playing") await endRound(tx, g);
      await tx.update(games).set({ status: "ended", phase: "ended" }).where(eq(games.id, g.id));
    }),

  phase: (req: Request, code: string, phase: "night" | "day") =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "playing" || g.phase === "ended") {
        throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      }
      await tx.update(games).set({ phase }).where(eq(games.id, g.id));
      const rd = await currentRound(tx, g);
      if (rd) {
        const last = await latestNight(tx, rd.id);
        if (phase === "day" && last?.state === "committed") {
          // Moving to day announces the result: it is locked (no undo).
          await tx.update(nightRounds).set({ state: "revealed", revealedAt: new Date() }).where(eq(nightRounds.id, last.id));
        }
        if (phase === "night") {
          if (!last) await tx.insert(nightRounds).values({ gameId: g.id, roundId: rd.id, number: 1 });
          else if (last.state !== "open") await tx.insert(nightRounds).values({ gameId: g.id, roundId: rd.id, number: last.number + 1 });
        }
      }
      if (phase === "night") await clearSilence(tx, g);
    }),

  /** The Sniper shoots a player. A Mafia hit keeps the Sniper in, any other hit eliminates him too. */
  sniper: (req: Request, code: string, input: { sniperId: string; targetId: string }) =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "playing" || g.phase === "ended") throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      const rd = await currentRound(tx, g);
      if (!rd) throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      const rows = await tx
        .select({ a: assignments, r: roles, p: players })
        .from(assignments)
        .innerJoin(roles, eq(roles.id, assignments.roleId))
        .innerJoin(players, eq(players.id, assignments.playerId))
        .where(and(eq(assignments.roundId, rd.id), inArray(assignments.playerId, [input.sniperId, input.targetId]), eq(players.status, "active")));
      const sn = rows.find((x) => x.a.playerId === input.sniperId);
      const tg = rows.find((x) => x.a.playerId === input.targetId);
      if (!sn || sn.r.key !== "sniper") throw new ApiError(400, "NOT_A_SNIPER", "That player is not the Sniper");
      if (!tg || input.sniperId === input.targetId) throw new ApiError(404, "PLAYER_NOT_FOUND", "Player not found");
      if (!sn.a.alive) throw new ApiError(409, "SNIPER_OUT", "The Sniper is already out");
      if (!tg.a.alive) throw new ApiError(409, "ALREADY_OUT", "That player is already out");
      if (sn.a.shotsUsed >= g.sniperShots) throw new ApiError(409, "NO_SHOTS_LEFT", "The Sniper has no shots left");
      const hitMafia = tg.r.team === "mafia";
      const out = hitMafia ? [input.targetId] : [input.targetId, input.sniperId];
      await tx.update(assignments).set({ alive: false }).where(and(eq(assignments.roundId, rd.id), inArray(assignments.playerId, out)));
      await tx.update(players).set({ alive: false }).where(inArray(players.id, out));
      await tx.update(assignments).set({ shotsUsed: sn.a.shotsUsed + 1 }).where(and(eq(assignments.roundId, rd.id), eq(assignments.playerId, input.sniperId)));
      await recheckWin(tx, g);
      return { hitMafia };
    }),

  /** Silent mafia silences one alive player for this round (null clears it). */
  silence: (req: Request, code: string, input: { playerId: string | null }) =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "playing") throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      const rd = await currentRound(tx, g);
      if (!rd) throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      await clearSilence(tx, g);
      if (!input.playerId) return;
      const [row] = await tx
        .select({ a: assignments })
        .from(assignments)
        .innerJoin(players, eq(players.id, assignments.playerId))
        .where(and(eq(assignments.roundId, rd.id), eq(assignments.playerId, input.playerId), eq(players.status, "active")));
      if (!row) throw new ApiError(404, "PLAYER_NOT_FOUND", "Player not found");
      if (!row.a.alive) throw new ApiError(409, "ALREADY_OUT", "That player is already out");
      await tx.update(assignments).set({ silenced: true }).where(and(eq(assignments.roundId, rd.id), eq(assignments.playerId, input.playerId)));
    }),

  setAlive: (req: Request, code: string, input: { playerId: string; alive: boolean }) =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "playing") throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      const rd = await currentRound(tx, g);
      if (!rd) throw new ApiError(409, "NO_ACTIVE_ROUND", "No round is running");
      const [p] = await tx
        .select()
        .from(players)
        .where(and(eq(players.id, input.playerId), eq(players.gameId, g.id), eq(players.status, "active")));
      if (!p) throw new ApiError(404, "PLAYER_NOT_FOUND", "Player not found");
      await tx
        .update(assignments)
        .set({ alive: input.alive })
        .where(and(eq(assignments.roundId, rd.id), eq(assignments.playerId, p.id)));
      await tx.update(players).set({ alive: input.alive }).where(eq(players.id, p.id));
      await recheckWin(tx, g);
    }),

  kick: (req: Request, code: string, input: { playerId: string; reason?: RemovalReason; note?: string }) =>
    mutate(req, code, async (tx, g) => {
      const [p] = await tx
        .select()
        .from(players)
        .where(and(eq(players.id, input.playerId), eq(players.gameId, g.id)));
      if (!p) throw new ApiError(404, "PLAYER_NOT_FOUND", "Player not found");
      if (p.status === "kicked") return; // already removed: never log twice
      await tx.update(players).set({ status: "kicked", alive: false }).where(eq(players.id, p.id));
      await tx.insert(removals).values({
        gameId: g.id,
        playerId: p.id,
        playerName: p.name,
        roundNumber: g.currentRound,
        reason: input.reason ?? "other",
        note: input.note?.trim() || null,
      });
      await recheckWin(tx, g);
    }),

  suggest: (req: Request, code: string) =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "lobby") throw new ApiError(409, "ROUND_RUNNING", "Roles can only change between rounds");
      const n = (await activePlayers(tx, g.id)).length;
      await applySetup(tx, g, { ...suggestSetup(n), doctorBlocksSniper: g.setup.doctorBlocksSniper });
    }),

  /** Three-section setup: mafia count and types, special cards, sniper options. Lobby only. */
  putSetup: (req: Request, code: string, input: Setup & { sniperShots?: number }) =>
    mutate(req, code, async (tx, g) => {
      if (g.status !== "lobby") throw new ApiError(409, "ROUND_RUNNING", "Roles can only change between rounds");
      const { sniperShots, ...setup } = input;
      await applySetup(tx, g, setup);
      if (sniperShots !== undefined) await tx.update(games).set({ sniperShots }).where(eq(games.id, g.id));
    }),

  putRoles: (req: Request, code: string, input: RolesInput) =>
    mutate(req, code, async (tx, g) => {
      const existing = await tx.select().from(roles).where(eq(roles.gameId, g.id));
      const byId = new Map(existing.map((r) => [r.id, r]));
      const structural = g.status === "lobby";
      if (input.sniperShots !== undefined && structural) {
        await tx.update(games).set({ sniperShots: input.sniperShots }).where(eq(games.id, g.id));
      }
      if (!structural) {
        // During a round only names/descriptions may change.
        for (const r of input.roles) {
          if (!r.id || !byId.has(r.id)) throw new ApiError(409, "ROUND_RUNNING", "Roles can only change between rounds");
          await tx
            .update(roles)
            .set({ nameEn: r.nameEn, nameAr: r.nameAr, descriptionEn: r.descriptionEn, descriptionAr: r.descriptionAr })
            .where(eq(roles.id, r.id));
        }
        return;
      }
      if (input.roles.length > MAX_ROLES) throw new ApiError(400, "TOO_MANY_ROLES", `At most ${MAX_ROLES} roles`);
      const keepIds = new Set(input.roles.filter((r) => r.id && byId.has(r.id)).map((r) => r.id!));
      const citizen = existing.find((r) => r.key === "citizen");
      if (citizen && !keepIds.has(citizen.id)) {
        throw new ApiError(400, "NO_CITIZEN_ROLE", "The Citizen role cannot be removed");
      }
      const removed = existing.filter((r) => !keepIds.has(r.id)).map((r) => r.id);
      if (removed.length) await tx.delete(roles).where(inArray(roles.id, removed));
      let nextCustom = existing.reduce((m, r) => {
        const n = /^custom_(\d+)$/.exec(r.key);
        return n ? Math.max(m, Number(n[1])) : m;
      }, 0);
      for (const [i, r] of input.roles.entries()) {
        const values = {
          nameEn: r.nameEn,
          nameAr: r.nameAr,
          descriptionEn: r.descriptionEn,
          descriptionAr: r.descriptionAr,
          team: r.team,
          emoji: r.emoji,
          color: r.color,
          count: r.id && byId.get(r.id)?.key === "citizen" ? 0 : r.count,
          wakesAtNight: r.wakesAtNight,
          nightOrder: r.wakesAtNight ? r.nightOrder : null,
          group: roleGroupFor(r.id && byId.get(r.id) ? byId.get(r.id)!.key : "custom", r.team),
          sortOrder: i,
        };
        if (r.id && byId.has(r.id)) {
          await tx.update(roles).set(values).where(eq(roles.id, r.id));
        } else {
          nextCustom += 1;
          await tx.insert(roles).values({ ...values, gameId: g.id, key: `custom_${nextCustom}` });
        }
      }
    }),
};

const text = (max: number) => z.string().trim().min(1).max(max);
export const rolesSchema = z.object({
  roles: z
    .array(
      z.object({
        id: z.string().uuid().optional(),
        nameEn: text(32),
        nameAr: text(32),
        descriptionEn: text(280),
        descriptionAr: text(280),
        team: z.enum(["mafia", "citizens"]),
        emoji: text(8),
        color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
        count: z.number().int().min(0).max(MAX_PLAYERS),
        wakesAtNight: z.boolean(),
        nightOrder: z.number().int().min(0).max(99).nullable(),
      }),
    )
    .min(1)
    .max(MAX_ROLES),
  sniperShots: z.number().int().min(1).max(SNIPER_SHOTS_MAX).optional(),
});
export type RolesInput = z.infer<typeof rolesSchema>;

export async function cleanupOldGames(hours = 24) {
  const db = await getDb();
  const cutoff = new Date(Date.now() - hours * 3600 * 1000);
  const deleted = await db
    .delete(games)
    .where(sql`${games.lastActivityAt} < ${cutoff.toISOString()}::timestamptz`)
    .returning({ id: games.id });
  return deleted.length;
}
