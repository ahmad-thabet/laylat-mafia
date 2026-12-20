export const ORIGIN = "https://laylat-mafia.vercel.app";
const HOST = new URL(ORIGIN).hostname;
const ROOM = /^[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{4}$/;
export type Locale = "ar" | "en";
export type Winner = "mafia" | "citizens" | "none";
export type Phase = "lobby" | "night" | "day" | "ended";
export type Session = { code: string; token: string; kind: "player" | "st" };
export type RosterMember = { id: string; name: string; verified: boolean };
export type RoleCard = { key: string; nameEn: string; nameAr: string; descriptionEn: string; descriptionAr: string; team: "mafia" | "citizens"; emoji: string };
export type Vote = { enabled: boolean; abstain: boolean; open: boolean; active: boolean; eligible: number; voted: number; tally: { id: string; name: string; count: number }[]; leaders: string[]; tie: boolean };
export type Player = { version: number; status: "lobby" | "playing" | "ended"; phase: Phase; winner: Winner | null; lastWinner?: Winner | null; round: number; dealtAt: string | null; playerStatus: "active" | "kicked"; alive: boolean; silenced?: boolean; duty?: "kill" | "silence" | "both" | null; shotsLeft?: number; role?: RoleCard; players: RosterMember[]; voting?: Vote & { canVote: boolean; myVote?: string | null } };
export type HostPlayer = RosterMember & { status: "active" | "kicked"; alive: boolean; role: RoleCard | null };
export type Slot = { slot: "kill" | "silence" | "protect" | "check" | "shoot"; actorId: string; actorName: string; logged: boolean; targetId: string | null; targetName: string; skipped: boolean };
export type Host = {
  version: number; game: { status: "lobby" | "playing" | "ended"; phase: Phase; round: number; winner: Winner | null };
  players: HostPlayer[]; screenCode: string | null; voting: Vote;
  night: null | { number: number; state: "open" | "committed" | "revealed"; slots: Slot[]; complete: boolean; canUndo: boolean; result: null | { deaths: { name: string }[]; silenced: { name: string }[]; saved: { name: string }[]; detective: { targetName: string; isMafia: boolean }[] } };
};

export function parseRoom(input: string): string | null {
  const trimmed = input.trim();
  const code = trimmed.toUpperCase();
  if (ROOM.test(code)) return code;
  try {
    const url = new URL(trimmed);
    if (url.protocol !== "https:" || url.hostname !== HOST || url.port || url.username || url.password) return null;
    const path = /^\/(?:ar\/|en\/)?g\/([a-z2-9]{4})\/?$/i.exec(url.pathname);
    return path && ROOM.test(path[1].toUpperCase()) ? path[1].toUpperCase() : null;
  } catch { return null; }
}

export function decodeSession(value: string | null): Session | null {
  try {
    if (!value) return null;
    const s = JSON.parse(value) as Session;
    return ROOM.test(s.code) && /^[\w-]{16,256}$/.test(s.token) && (s.kind === "st" || s.kind === "player") ? s : null;
  } catch { return null; }
}

export function gameUrl(locale: Locale, code: string) {
  if (!ROOM.test(code)) throw new Error("Invalid room code");
  return `${ORIGIN}/${locale}/g/${code}`;
}

export function screenUrl(locale: Locale, code: string) {
  if (!/^(?:[0-9]{10}|[ABCDEFGHJKLMNPQRSTUVWXYZ23456789]{6})$/.test(code)) throw new Error("Invalid TV code");
  return `${ORIGIN}/${locale}/screen/${code}`;
}

export class RequestFailed extends Error {
  readonly status: number;
  readonly code: string;
  constructor(status: number, code: string) { super(code); this.status = status; this.code = code; }
}

export async function request<T>(path: string, options: { token?: string; method?: "GET" | "POST" | "PUT"; data?: unknown; signal?: AbortSignal } = {}, run = fetch): Promise<T | null> {
  // Paths and credentials are never taken from a scanned URL.
  if (!/^\/api\/games(?:\/|$)/.test(path) || path.includes("..")) throw new Error("Invalid endpoint");
  let response: Response;
  try {
    response = await run(`${ORIGIN}${path}`, {
      method: options.method ?? "GET",
      headers: {
        Accept: "application/json",
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.data !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: options.data !== undefined ? JSON.stringify(options.data) : undefined,
      signal: options.signal,
    });
  } catch { throw new RequestFailed(0, "NETWORK"); }
  if (response.status === 304) return null;
  const json = await response.json().catch(() => null);
  if (!response.ok || !json) throw new RequestFailed(response.status, json?.error?.code ?? "REQUEST_FAILED");
  return json as T;
}

export function sessionPath(session: Session, version?: number) {
  if (!ROOM.test(session.code)) throw new Error("Invalid room code");
  return `/api/games/${session.code}/${session.kind === "st" ? "admin" : "me"}${version === undefined ? "" : `?v=${version}`}`;
}
