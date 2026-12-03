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
    descriptionEn: "You know your fellow Mafia. At night, silently choose a victim. Blend in during the day.",
    descriptionAr: "أنت تعرف أفراد المافيا. في الليل تختارون ضحية بصمت. في النهار اندمج مع الجميع.",
  },
  {
    key: "boss",
    nameEn: "Boss",
    nameAr: "الزعيم",
    team: "mafia" as Team,
    emoji: "👑",
    color: "#922b21",
    nightOrder: null,
    descriptionEn: "You are Mafia and you know your team. When the Mafia disagree at night, you make the final decision.",
    descriptionAr: "أنت من المافيا وتعرف فريقك. عندما تختلف المافيا في الليل يكون القرار النهائي لك.",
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
