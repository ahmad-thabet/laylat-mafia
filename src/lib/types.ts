export type Locale = "en" | "ar";
export type Team = "mafia" | "citizens";
export type Winner = "mafia" | "citizens" | "none";

export interface RoleCard {
  id: string;
  key: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  team: Team;
  emoji: string;
  color: string;
}

export interface AdminRole extends RoleCard {
  group: "mafia_boss" | "mafia_silent" | "mafia_plain" | "mafia_special" | "special" | "citizen";
  count: number;
  wakesAtNight: boolean;
  nightOrder: number | null;
}

export interface AdminPlayer {
  id: string;
  name: string;
  status: "active" | "kicked";
  alive: boolean;
  role: RoleCard | null;
  silenced: boolean;
  duty: "kill" | "silence" | "both" | null;
  shotsLeft: number | null;
}

export interface AdminState {
  version: number;
  game: {
    code: string;
    status: "lobby" | "playing" | "ended";
    phase: "lobby" | "night" | "day" | "ended";
    round: number;
    winner: Winner | null;
    storytellerName: string;
  };
  players: AdminPlayer[];
  kickedCount: number;
  setup: import("./game-logic").Setup;
  roles: AdminRole[];
  deckTotal: number;
  citizens: number;
  sniperShots: number;
  suggestedDeck: { mafia: number; detective: number; doctor: number; citizen: number };
  alive: { mafia: number; others: number };
  rounds: { number: number; winner: Winner | null; ended: boolean }[];
}

export interface MeState {
  version: number;
  code: string;
  status: "lobby" | "playing" | "ended";
  phase: "lobby" | "night" | "day" | "ended";
  winner: Winner | null;
  round: number;
  playerStatus: "active" | "kicked";
  storytellerName: string;
  dealtAt: string | null;
  alive: boolean;
  players: { id: string; name: string }[];
  lastWinner?: Winner | null;
  role?: RoleCard;
  silenced?: boolean;
  duty?: "kill" | "silence" | "both" | null;
  shotsLeft?: number;
}

export const roleName = (r: { nameEn: string; nameAr: string }, locale: string) => (locale === "ar" ? r.nameAr : r.nameEn);
export const roleDesc = (r: { descriptionEn: string; descriptionAr: string }, locale: string) =>
  locale === "ar" ? r.descriptionAr : r.descriptionEn;
