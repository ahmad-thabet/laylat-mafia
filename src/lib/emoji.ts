// Shared emoji validation, used by the picker (client) and the profile API (server).
// One avatar is exactly one grapheme cluster.

const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });

export type EmojiError = "empty" | "not_emoji" | "multiple" | "too_long";
export const EMOJI_MAX_CODEPOINTS = 16;

const PICTOGRAPHIC = /\p{Extended_Pictographic}/u;
const KEYCAP = /^[0-9#*]\uFE0F\u20E3$/;
const FLAG = /^\p{Regional_Indicator}\p{Regional_Indicator}$/u;
const EMOJI_PROP = /\p{Emoji}/u;
const EMOJI_PRESENTATION = /\p{Emoji_Presentation}/u;

export function validateEmoji(raw: unknown): { ok: true; emoji: string } | { ok: false; error: EmojiError } {
  if (typeof raw !== "string" || raw.length === 0) return { ok: false, error: "empty" };
  const clusters = [...segmenter.segment(raw)];
  if (clusters.length !== 1) return { ok: false, error: clusters.length === 0 ? "empty" : "multiple" };
  const cluster = clusters[0].segment;
  const cps = [...cluster];
  if (cps.length > EMOJI_MAX_CODEPOINTS) return { ok: false, error: "too_long" };
  if (!PICTOGRAPHIC.test(cluster) && !KEYCAP.test(cluster) && !FLAG.test(cluster)) return { ok: false, error: "not_emoji" };
  // Single code point that defaults to text presentation: add the emoji variation selector.
  let emoji = cluster;
  if (cps.length === 1 && EMOJI_PROP.test(cluster) && !EMOJI_PRESENTATION.test(cluster)) emoji = cluster + "\uFE0F";
  return { ok: true, emoji };
}

// Code-point ranges added after Emoji 12.0 (approximate): these may show as tofu on old phones.
const NEWER_RANGES: ReadonlyArray<readonly [number, number]> = [
  [0x1f6d7, 0x1f6dd],
  [0x1f7d9, 0x1f7d9],
  [0x1f7f0, 0x1f7f0],
  [0x1f774, 0x1f77f],
  [0x1f979, 0x1f979],
  [0x1f9cb, 0x1f9cb],
  [0x1faa9, 0x1faac],
  [0x1fac3, 0x1fae9],
  [0x1faf0, 0x1faf8],
  [0x1fa75, 0x1fa77],
  [0x1fa84, 0x1fa89],
  [0x1fa8f, 0x1fa8f],
  [0x1fab7, 0x1fabf],
  [0x1fbcb, 0x1fbcf],
];

/** Heuristic: does this emoji use code points newer than Emoji 12.0? */
export function mayNotRenderOnOldPhones(emoji: string): boolean {
  for (const ch of emoji) {
    const cp = ch.codePointAt(0)!;
    if (NEWER_RANGES.some(([a, b]) => cp >= a && cp <= b)) return true;
  }
  return false;
}
