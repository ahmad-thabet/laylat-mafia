/** Pure game logic. No I/O, fully unit-tested. */

export const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 4;
export const MIN_PLAYERS_HARD = 3;
export const MIN_PLAYERS_RECOMMENDED = 7;
export const MAX_PLAYERS = 30;
export const MAX_ROLES = 20;

export type Team = "mafia" | "citizens";
export type Winner = "mafia" | "citizens" | "none";

export function randomInt(max: number): number {
  // Rejection sampling on crypto randomness: unbiased.
  const limit = Math.floor(0x100000000 / max) * max;
  const buf = new Uint32Array(1);
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= limit);
  return buf[0] % max;
}

export function generateCode(): string {
  let out = "";
  for (let i = 0; i < CODE_LENGTH; i++) out += CODE_ALPHABET[randomInt(CODE_ALPHABET.length)];
  return out;
}

export function normalizeCode(input: string): string {
  return input.trim().toUpperCase();
}

export function isValidCode(code: string): boolean {
  return code.length === CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}

export interface SuggestedDeck {
  mafia: number;
  detective: number;
  doctor: number;
}

export function suggestDeck(n: number): SuggestedDeck {
  const players = Math.max(0, Math.floor(n));
  const mafia = Math.max(1, Math.floor(players / 3));
  const detective = players >= 5 ? 1 : 0;
  const doctor = players >= 5 ? 1 : 0;
  return { mafia, detective, doctor };
}

/** Fisher-Yates with crypto randomness. Returns a new array. */
export function shuffle<T>(items: readonly T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export interface DeckRole {
  id: string;
  key: string;
  count: number;
}

/**
 * Deal roles to players. Pool is built from counts, shuffled, truncated if too
 * big, padded with the citizen role if too small. Returns playerId -> roleId.
 */
export function deal(playerIds: readonly string[], roles: readonly DeckRole[], citizenRoleId: string) {
  let pool: string[] = [];
  // Citizens are automatic: only special cards are dealt, everyone else is a Citizen.
  for (const r of roles) if (r.id !== citizenRoleId) for (let i = 0; i < r.count; i++) pool.push(r.id);
  pool = shuffle(pool);
  if (pool.length > playerIds.length) pool = pool.slice(0, playerIds.length);
  while (pool.length < playerIds.length) pool.push(citizenRoleId);
  pool = shuffle(pool);
  return playerIds.map((playerId, i) => ({ playerId, roleId: pool[i] }));
}

/** Number of special cards (the Citizen role is automatic and never counted). */
export function deckTotal(roles: readonly { count: number; key?: string }[]): number {
  return roles.reduce((s, r) => s + (r.key === "citizen" ? 0 : r.count), 0);
}

export function checkWin(alive: readonly { team: Team }[]): Winner | null {
  if (alive.length === 0) return "none";
  const aliveMafia = alive.filter((a) => a.team === "mafia").length;
  const aliveOthers = alive.length - aliveMafia;
  if (aliveMafia === 0) return "citizens";
  if (aliveMafia >= aliveOthers) return "mafia";
  return null;
}

// ---------- v0.10: sections, duties, succession ----------

export type RoleGroup = "mafia_boss" | "mafia_silent" | "mafia_plain" | "mafia_special" | "special" | "citizen";
export type MafiaDuty = "kill" | "silence" | "both";

/** Which section a role belongs to. Built-in keys are fixed, custom roles follow their team. */
export function roleGroupFor(key: string, team: Team): RoleGroup {
  if (key === "boss") return "mafia_boss";
  if (key === "silent_mafia") return "mafia_silent";
  if (key === "mafia") return "mafia_plain";
  if (key === "citizen") return "citizen";
  return team === "mafia" ? "mafia_special" : "special";
}

export interface Setup {
  mafiaCount: number;
  boss: boolean;
  silent: boolean;
  specialMafia: boolean;
  cards: { detective: boolean; doctor: boolean; sniper: boolean; bomber: boolean };
  doctorBlocksSniper: boolean;
}

export const DEFAULT_SETUP: Setup = {
  mafiaCount: 2,
  boss: true,
  silent: false,
  specialMafia: false,
  cards: { detective: true, doctor: true, sniper: false, bomber: false },
  doctorBlocksSniper: false,
};

/** Suggested setup for n players: same numbers as suggestDeck, boss on, silent mafia from 8 players. */
export function suggestSetup(n: number): Setup {
  const d = suggestDeck(n);
  return {
    mafiaCount: d.mafia,
    boss: true,
    silent: n >= 8 && d.mafia >= 2,
    specialMafia: false,
    cards: { detective: d.detective > 0, doctor: d.doctor > 0, sniper: false, bomber: false },
    doctorBlocksSniper: false,
  };
}

const BUILT_IN_CARDS = ["detective", "doctor", "sniper", "bomber"] as const;

/**
 * Role counts for a setup. Custom mafia roles keep their own count when the
 * special-mafia box is on (otherwise 0) and are part of the mafia total.
 * Returns null when the mafia total is too small for the chosen types.
 */
export function deriveCounts(
  setup: Setup,
  roles: readonly { key: string; team: Team; count: number }[],
): Record<string, number> | null {
  const out: Record<string, number> = {};
  let slots = Math.max(0, Math.floor(setup.mafiaCount));
  const boss = setup.boss && slots > 0 ? 1 : 0;
  slots -= boss;
  const silent = setup.silent && slots > 0 ? 1 : 0;
  slots -= silent;
  out.boss = boss;
  out.silent_mafia = silent;
  let special = 0;
  for (const r of roles) {
    if (roleGroupFor(r.key, r.team) === "mafia_special") {
      const c = setup.specialMafia ? r.count : 0;
      out[r.key] = c;
      special += c;
    } else if (roleGroupFor(r.key, r.team) === "special" && !(BUILT_IN_CARDS as readonly string[]).includes(r.key)) {
      out[r.key] = r.count;
    }
  }
  if (special > slots) return null;
  out.mafia = slots - special;
  for (const k of BUILT_IN_CARDS) out[k] = setup.cards[k] ? 1 : 0;
  out.citizen = 0;
  return out;
}

export interface DutyPlayer {
  id: string;
  key: string;
  group: RoleGroup;
}

/**
 * Duties at the deal. Boss holder kills, silent mafia holder silences. Without a boss
 * a random mafia member kills. A lone mafia member holds every duty that is switched on.
 */
export function assignDuties(
  mafia: readonly DutyPlayer[],
  setup: Pick<Setup, "silent">,
  rand: (n: number) => number = randomInt,
): Map<string, MafiaDuty> {
  const out = new Map<string, MafiaDuty>();
  if (mafia.length === 0) return out;
  const silentHolder = mafia.find((m) => m.group === "mafia_silent");
  let killer = mafia.find((m) => m.group === "mafia_boss");
  if (!killer) {
    const pool = mafia.filter((m) => m.group !== "mafia_silent");
    const from = pool.length ? pool : mafia;
    killer = from[rand(from.length)];
  }
  if (silentHolder && silentHolder.id !== killer.id) {
    out.set(killer.id, "kill");
    out.set(silentHolder.id, "silence");
  } else {
    out.set(killer.id, setup.silent ? "both" : "kill");
  }
  return out;
}

export interface SuccessionPlayer extends DutyPlayer {
  alive: boolean;
  duty: MafiaDuty | null;
}

const addDuty = (a: MafiaDuty | null, b: MafiaDuty): MafiaDuty => (a && a !== b ? "both" : b);

/**
 * When a duty holder is out (dead or removed), the duty passes in this order:
 * 1. a random alive plain mafia (preferring one without a duty),
 * 2. else a random alive special mafia (custom mafia card),
 * 3. else the other alive Boss or Silent mafia, who may then hold both duties.
 * A holder of both duties passes both to one successor. With no mafia left alive the duty is lost.
 * Returns only the changed duties (null = none).
 */
export function succeedMafia(
  players: readonly SuccessionPlayer[],
  rand: (n: number) => number = randomInt,
): Map<string, MafiaDuty | null> {
  const next = new Map(players.map((p) => [p.id, p.duty]));
  const changes = new Map<string, MafiaDuty | null>();
  for (const lost of players.filter((p) => !p.alive && p.duty)) {
    const duty = lost.duty!;
    next.set(lost.id, null);
    changes.set(lost.id, null);
    const alive = players.filter((p) => p.alive && p.id !== lost.id);
    const pool =
      [alive.filter((p) => p.group === "mafia_plain"), alive.filter((p) => p.group === "mafia_special"), alive].find((t) => t.length > 0) ?? [];
    if (pool.length === 0) continue;
    const free = pool.filter((p) => !next.get(p.id));
    const from = free.length ? free : pool;
    const heir = from[rand(from.length)];
    const merged = addDuty(next.get(heir.id) ?? null, duty);
    next.set(heir.id, merged);
    changes.set(heir.id, merged);
  }
  return changes;
}

export const SNIPER_SHOTS_DEFAULT = 1;
export const SNIPER_SHOTS_MAX = 5;

export const DEFAULT_ROLES = [
  {
    key: "mafia",
    nameEn: "Mafia",
    nameAr: "مافيا",
    team: "mafia" as Team,
    emoji: "🔪",
    color: "#c0392b",
    nightOrder: 1,
    descriptionEn: "You know your fellow Mafia. You take the place of the Boss or the Silent mafia if they are out. Blend in during the day.",
    descriptionAr: "أنت تعرف أفراد المافيا. تأخذ مكان الزعيم أو مافيا الصمت إذا خرج. في النهار اندمج مع الجميع.",
  },
  {
    key: "boss",
    nameEn: "Boss",
    nameAr: "الزعيم",
    team: "mafia" as Team,
    emoji: "👑",
    color: "#922b21",
    nightOrder: null,
    descriptionEn: "You are Mafia and you know your team. You do the killing: at night you silently choose the victim.",
    descriptionAr: "أنت من المافيا وتعرف فريقك. أنت من يقوم بالقتل: في الليل تختار الضحية بصمت.",
  },
  {
    key: "silent_mafia",
    nameEn: "Silent mafia",
    nameAr: "مافيا الصمت",
    team: "mafia" as Team,
    emoji: "🤐",
    color: "#7b241c",
    nightOrder: 2,
    descriptionEn: "You are Mafia. Each night, silently choose one player to silence for the next round. They cannot speak.",
    descriptionAr: "أنت من المافيا. في كل ليلة تختار لاعباً بصمت لإسكاته في الجولة التالية. لا يحق له الكلام.",
  },
  {
    key: "detective",
    nameEn: "Detective",
    nameAr: "محقق",
    team: "citizens" as Team,
    emoji: "🕵️",
    color: "#2980b9",
    nightOrder: 3,
    descriptionEn: "At night, secretly check whether one player is Mafia.",
    descriptionAr: "في الليل تتحقق سراً إن كان لاعب واحد من المافيا.",
  },
  {
    key: "doctor",
    nameEn: "Doctor",
    nameAr: "طبيب",
    team: "citizens" as Team,
    emoji: "🩺",
    color: "#27ae60",
    nightOrder: 4,
    descriptionEn: "At night, protect one player from being killed.",
    descriptionAr: "في الليل تحمي لاعباً واحداً من القتل.",
  },
  {
    key: "sniper",
    nameEn: "Sniper",
    nameAr: "القناص",
    team: "citizens" as Team,
    emoji: "🎯",
    color: "#16a085",
    nightOrder: 5,
    descriptionEn: "At night you may shoot one player. You have a limited number of shots. If you hit a Mafia member you stay in the game. If not, you are out.",
    descriptionAr: "في الليل يمكنك إطلاق النار على لاعب واحد، ولديك عدد محدود من الطلقات. إن أصبت أحد المافيا تبقى في اللعبة، وإلا تخرج منها.",
  },
  {
    key: "bomber",
    nameEn: "Suicide bomber",
    nameAr: "الانتحاري",
    team: "citizens" as Team,
    emoji: "💣",
    color: "#e67e22",
    nightOrder: null,
    descriptionEn: "If the group votes you out, you take one other player out with you.",
    descriptionAr: "إذا صوّتت المجموعة على إقصائك، تسحب معك لاعباً آخر خارج اللعبة.",
  },
  {
    key: "citizen",
    nameEn: "Citizen",
    nameAr: "مواطن",
    team: "citizens" as Team,
    emoji: "🏠",
    color: "#d4a017",
    nightOrder: null,
    descriptionEn: "You have no special power. Find the Mafia through discussion and your vote.",
    descriptionAr: "ليس لديك قدرة خاصة. اكشف المافيا بالنقاش وبصوتك في التصويت.",
  },
];

// ---------- v0.11: night engine ----------

export type NightSlot = "kill" | "silence" | "protect" | "check" | "shoot";
export const NIGHT_SLOTS: NightSlot[] = ["protect", "kill", "silence", "shoot", "check"];

export interface NightPlayer {
  id: string;
  team: Team;
  alive: boolean;
}
export interface NightEntry {
  slot: NightSlot;
  actorId: string;
  /** null means the actor skipped. */
  targetId: string | null;
}
export interface NightResult {
  /** Players who die this night, with the cause. */
  deaths: { id: string; cause: "kill" | "shot" | "miss" }[];
  silenced: string[];
  /** Storyteller only. */
  saved: string[];
  shots: { sniperId: string; targetId: string; outcome: "hit" | "miss" | "blocked" }[];
  detective: { actorId: string; targetId: string; isMafia: boolean }[];
  protectedIds: string[];
}

/**
 * Resolves one night. Order: 1 protect, 2 kill, 3 silence, 4 sniper shot, 5 detective check.
 * All actions are simultaneous: an actor who dies in the same night still counts.
 */
export function resolveNight(players: NightPlayer[], entries: NightEntry[], opts: { doctorBlocksSniper: boolean }): NightResult {
  const byId = new Map(players.map((p) => [p.id, p]));
  const all = (slot: NightSlot) => entries.filter((e) => e.slot === slot && e.targetId) as (NightEntry & { targetId: string })[];
  const dead = new Map<string, "kill" | "shot" | "miss">();
  const saved: string[] = [];
  const prot = new Set(all("protect").map((e) => e.targetId));

  for (const k of all("kill")) {
    if (!byId.get(k.targetId)?.alive) continue;
    if (prot.has(k.targetId)) saved.push(k.targetId);
    else dead.set(k.targetId, "kill");
  }

  const sil = all("silence").map((e) => e.targetId);

  const shots: NightResult["shots"] = [];
  for (const sh of all("shoot")) {
    const t = byId.get(sh.targetId);
    if (!t?.alive) continue;
    if (opts.doctorBlocksSniper && prot.has(t.id)) {
      saved.push(t.id);
      shots.push({ sniperId: sh.actorId, targetId: t.id, outcome: "blocked" });
    } else if (t.team === "mafia") {
      if (!dead.has(t.id)) dead.set(t.id, "shot");
      shots.push({ sniperId: sh.actorId, targetId: t.id, outcome: "hit" });
    } else {
      if (!dead.has(t.id)) dead.set(t.id, "miss");
      if (byId.get(sh.actorId)?.alive && !dead.has(sh.actorId)) dead.set(sh.actorId, "miss");
      shots.push({ sniperId: sh.actorId, targetId: t.id, outcome: "miss" });
    }
  }

  const detective = all("check")
    .filter((e) => byId.has(e.targetId))
    .map((e) => ({ actorId: e.actorId, targetId: e.targetId, isMafia: byId.get(e.targetId)!.team === "mafia" }));

  const silenced = [...new Set(sil)].filter((id) => byId.get(id)?.alive && !dead.has(id));
  return {
    deaths: [...dead].map(([id, cause]) => ({ id, cause })),
    silenced,
    saved: [...new Set(saved)],
    shots,
    detective,
    protectedIds: [...prot],
  };
}

// ---------- v0.11: wake order ----------

/** A wake group is a list of wake keys that wake together. "mafia" covers every mafia role. */
export type WakeGroup = string[];

export interface WakeRoleInfo {
  key: string;
  team: Team;
  wakesAtNight: boolean;
  nightOrder: number | null;
  present: boolean;
}

/** Keys that can wake: "mafia" plus every non-mafia role that wakes at night. */
export function wakeKeys(roles: WakeRoleInfo[]): string[] {
  const keys: { k: string; o: number }[] = [{ k: "mafia", o: 1 }];
  for (const r of roles) {
    if (r.team === "mafia" || !r.wakesAtNight) continue;
    keys.push({ k: r.key, o: r.nightOrder ?? 99 });
  }
  return keys.sort((a, b) => a.o - b.o).map((x) => x.k);
}

/** Saved order merged with the current keys: unknown keys are dropped, new keys are appended as their own group. */
export function normalizeWakeOrder(saved: WakeGroup[], roles: WakeRoleInfo[]): WakeGroup[] {
  const valid = new Set(wakeKeys(roles));
  const seen = new Set<string>();
  const out: WakeGroup[] = [];
  for (const g of saved) {
    const keep = g.filter((k) => valid.has(k) && !seen.has(k));
    keep.forEach((k) => seen.add(k));
    if (keep.length) out.push(keep);
  }
  for (const k of wakeKeys(roles)) if (!seen.has(k)) out.push([k]);
  return out;
}

/** Groups that actually wake: keys with nobody alive are dropped, empty groups hidden. */
export function activeWakeGroups(order: WakeGroup[], alivePresent: Set<string>): WakeGroup[] {
  return order.map((g) => g.filter((k) => alivePresent.has(k))).filter((g) => g.length > 0);
}

// ---------- v0.12: TV screen ----------

export const SCREEN_CODE_LENGTH = 10;
const LEGACY_SCREEN_CODE_LENGTH = 6;

export function generateScreenCode(): string {
  let out = "";
  for (let i = 0; i < SCREEN_CODE_LENGTH; i++) out += String(randomInt(10));
  return out;
}

/** Keep leading zeroes and accept Arabic and Persian keyboard digits as well as ASCII. */
export function normalizeScreenCode(input: string): string {
  return input.replace(/[\s\u061c\u200e\u200f]/g, "").replace(/[٠-٩۰-۹]/g, (c) => String(c.charCodeAt(0) & 15)).toUpperCase();
}

export function isValidScreenCode(code: string): boolean {
  if (code.length === SCREEN_CODE_LENGTH) return /^[0-9]+$/.test(code);
  return code.length === LEGACY_SCREEN_CODE_LENGTH && [...code].every((c) => CODE_ALPHABET.includes(c));
}
