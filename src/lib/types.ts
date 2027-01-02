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
  verified: boolean;
  status: "active" | "kicked";
  alive: boolean;
  role: RoleCard | null;
  silenced: boolean;
  duty: "kill" | "silence" | "both" | null;
  shotsLeft: number | null;
}

export type NightSlotName = "kill" | "silence" | "protect" | "check" | "shoot";
export interface NightState {
  id: string;
  number: number;
  state: "open" | "committed" | "revealed";
  slots: { slot: NightSlotName; actorId: string; actorName: string; roleKey: string; logged: boolean; targetId: string | null; targetName: string; skipped: boolean }[];
  complete: boolean;
  lastProtect: { actorId: string; targetId: string | null }[];
  canUndo: boolean;
  result: null | {
    deaths: { id: string; name: string; cause: "kill" | "shot" | "miss" }[];
    silenced: { id: string; name: string }[];
    saved: { id: string; name: string }[];
    shots: { sniperId: string; targetId: string; sniperName: string; targetName: string; outcome: "hit" | "miss" | "blocked" }[];
    detective: { actorId: string; targetId: string; actorName: string; targetName: string; isMafia: boolean }[];
  };
}

export interface VotingState {
  enabled: boolean;
  abstain: boolean;
  open: boolean;
  active: boolean;
  eligible: number;
  voted: number;
  abstained: number;
  tally: { id: string; name: string; count: number; voters?: string[] }[];
  missing?: string[];
  leaders: string[];
  tie: boolean;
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
    storytellerVerified: boolean;
  };
  players: AdminPlayer[];
  kickedCount: number;
  removals: { id: string; playerName: string; round: number; reason: string; note: string | null; at: string }[];
  setup: import("./game-logic").Setup;
  screenCode: string | null;
  /** v0.24: TV scene and sound style. */
  screenStyle: "calm" | "fun";
  voting: VotingState;
  wakeOrder: string[][];
  wakeGroups: string[][];
  night: NightState | null;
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
  storytellerVerified: boolean;
  dealtAt: string | null;
  alive: boolean;
  players: { id: string; name: string; verified: boolean }[];
  lastWinner?: Winner | null;
  role?: RoleCard;
  silenced?: boolean;
  duty?: "kill" | "silence" | "both" | null;
  shotsLeft?: number;
  /** v0.21: present only while the game has voting turned on. `myVote`: undefined = not voted, null = abstained. */
  voting?: VotingState & { myVote?: string | null; canVote: boolean };
}

export const roleName = (r: { nameEn: string; nameAr: string }, locale: string) => (locale === "ar" ? r.nameAr : r.nameEn);
export const roleDesc = (r: { descriptionEn: string; descriptionAr: string }, locale: string) =>
  locale === "ar" ? r.descriptionAr : r.descriptionEn;

export interface ScreenState {
  status: "lobby" | "playing";
  /** v0.27: the game code players type to join. Public (it is printed on the Storyteller lobby) and only usable while the lobby is open. */
  joinCode: string;
  /** v0.24: drives the night/dawn scenes. Public information (the storyteller announces the phase out loud). */
  phase: "lobby" | "night" | "day" | "ended";
  /** v0.24: scene and sound style picked by the storyteller. */
  style: "calm" | "fun";
  round: number;
  alive: { name: string; verified: boolean }[];
  result: { deaths: string[]; silenced: string[] } | null;
  end: null | {
    winner: Winner;
    roles: { name: string; nameEn: string; nameAr: string; emoji: string; team: Team; alive: boolean }[];
  };
}
