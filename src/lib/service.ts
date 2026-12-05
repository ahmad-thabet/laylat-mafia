import { and, asc, desc, eq, inArray, sql } from "drizzle-orm";
import { z } from "zod";
import { getDb, schema, type Db } from "@/db";
import { ApiError } from "./errors";
import {
  assignDuties,
  checkWin,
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
import { clearRoundLog, logRound, profileIdForJoin } from "./profiles";

const { games, players, roles, rounds, assignments } = schema;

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
    .set({ ...set, version: sql`${games.version} + 1`, updatedAt: new Date(), lastActivityAt: new Date() })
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

export async function createGame(req: Request, input: { storytellerName: string; locale: "en" | "ar" }) {
  await rateLimit(req, "create", 20);
  const db = await getDb();
  const token = generateToken();
  for (let attempt = 0; attempt < 10; attempt++) {
    const code = generateCode();
    try {
      await db.transaction(async (tx) => {
        const [g] = await tx
          .insert(games)
          .values({ code, storytellerTokenHash: hashToken(token), storytellerName: input.storytellerName })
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

export async function publicInfo(rawCode: string) {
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
    const [p] = await tx
      .insert(players)
      .values({ gameId: g.id, name: input.name, tokenHash: hashToken(token), locale: input.locale, profileId: await profileIdForJoin(tx, input.profileToken) })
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
  };
  if (player.status === "kicked") {
    return { ...base, alive: false, players: [] as { id: string; name: string }[] };
  }
  const roster = (await activePlayers(db, game.id)).map((p) => ({ id: p.id, name: p.name }));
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
  return out as typeof base & { alive: boolean; players: { id: string; name: string }[]; lastWinner?: Winner | null; role?: ReturnType<typeof publicRole>; silenced?: boolean; shotsLeft?: number };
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
  const roleById = new Map(roleRows.map((r) => [r.id, r]));
  const assign = new Map<string, { roleId: string; alive: boolean; shotsUsed: number; silenced: boolean }>();
  if (rd && game.status === "playing") {
    const rows = await db.select().from(assignments).where(eq(assignments.roundId, rd.id));
    for (const a of rows) assign.set(a.playerId, a);
  }
  const playerList = playerRows.map((p) => {
    const a = assign.get(p.id);
    const r = a ? roleById.get(a.roleId) : undefined;
    return {
      id: p.id,
      name: p.name,
      status: p.status,
      alive: a ? a.alive : p.alive,
      role: r ? publicRole(r) : null,
      silenced: a ? a.silenced && a.alive : false,
      duty: a && r?.team === "mafia" ? p.mafiaDuty : null,
      shotsLeft: r?.key === "sniper" && a ? Math.max(0, game.sniperShots - a.shotsUsed) : null,
    };
  });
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
    },
    players: playerList,
    kickedCount: kicked[0].n,
    setup: game.setup,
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
  doctorBlocksSniper: z.boolean(),
  sniperShots: z.number().int().min(1).max(SNIPER_SHOTS_MAX).optional(),
});

export const winnerSchema = z.enum(["mafia", "citizens", "none"]);

export const adminActions = {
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

  kick: (req: Request, code: string, input: { playerId: string }) =>
    mutate(req, code, async (tx, g) => {
      const [p] = await tx
        .select()
        .from(players)
        .where(and(eq(players.id, input.playerId), eq(players.gameId, g.id)));
      if (!p) throw new ApiError(404, "PLAYER_NOT_FOUND", "Player not found");
      await tx.update(players).set({ status: "kicked", alive: false }).where(eq(players.id, p.id));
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
