import { z } from "zod";

export const SECTIONS = ["overview", "wins_by_team", "wins_by_role", "role_frequency", "survival", "storyteller", "trends", "game_list", "game_details"] as const;
export const METRICS = ["gamesPlayed", "winRate", "survivalRate", "avgNightOfDeath", "storytellerCount"] as const;
export const LIMITS = { players: 20, games: 50, rangeDays: 366 } as const;
export const SPEC_VERSION = 1;

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const uuids = z.array(z.string().uuid()).min(1).max(LIMITS.players);

const subject = z.discriminatedUnion("type", [
  z.object({ type: z.literal("players"), profileIds: uuids }).strict(),
  z.object({ type: z.literal("games"), codes: z.array(z.string().regex(/^[A-Za-z0-9]{4}$/)).min(1).max(LIMITS.games) }).strict(),
  z.object({ type: z.literal("range"), from: day, to: day, profileIds: uuids.optional() }).strict(),
]);

/** Strict: unknown keys, sections or metrics are rejected (400 at the route). */
export const specSchema = z
  .object({
    version: z.literal(SPEC_VERSION).default(SPEC_VERSION),
    subject,
    sections: z.array(z.enum(SECTIONS)).min(1).max(SECTIONS.length),
    metrics: z.array(z.enum(METRICS)).max(METRICS.length).default([]),
  })
  .strict()
  .superRefine((s, ctx) => {
    if (s.subject.type === "range") {
      const a = Date.parse(s.subject.from + "T00:00:00Z");
      const b = Date.parse(s.subject.to + "T00:00:00Z");
      const real = (d: string, t: number) => !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d;
      if (!real(s.subject.from, a) || !real(s.subject.to, b) || b < a) ctx.addIssue({ code: "custom", message: "range_invalid" });
      else if ((b - a) / 86_400_000 > LIMITS.rangeDays) ctx.addIssue({ code: "custom", message: "range_too_long" });
    }
  });

export type ReportSpec = z.infer<typeof specSchema>;
