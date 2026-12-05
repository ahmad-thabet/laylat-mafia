export const REMOVAL_REASONS = [
  "cheating",
  "revealed_own_card",
  "revealed_other",
  "night_talking",
  "peeking",
  "left_game",
  "disruptive",
  "other",
] as const;
export type RemovalReason = (typeof REMOVAL_REASONS)[number];
