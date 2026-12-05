import { describe, expect, it } from "vitest";
import { EMOJI_MAX_CODEPOINTS, mayNotRenderOnOldPhones, validateEmoji } from "@/lib/emoji";

describe("v0.14 emoji validation", () => {
  it("accepts one plain emoji", () => {
    expect(validateEmoji("😀")).toEqual({ ok: true, emoji: "😀" });
  });
  it("accepts skin tone, flag, keycap and ZWJ sequences as one cluster", () => {
    expect(validateEmoji("👍🏽").ok).toBe(true);
    expect(validateEmoji("🇵🇸").ok).toBe(true);
    expect(validateEmoji("1️⃣").ok).toBe(true);
    expect(validateEmoji("👨‍👩‍👧‍👦").ok).toBe(true);
  });
  it("normalizes text-presentation emoji with a variation selector", () => {
    const r = validateEmoji("☺");
    expect(r.ok && r.emoji).toBe("☺️");
  });
  it("rejects empty input", () => {
    expect(validateEmoji("")).toEqual({ ok: false, error: "empty" });
    expect(validateEmoji(5)).toEqual({ ok: false, error: "empty" });
  });
  it("rejects letters, digits and whitespace", () => {
    expect(validateEmoji("a").ok).toBe(false);
    expect(validateEmoji("1").ok).toBe(false);
    expect(validateEmoji(" ").ok).toBe(false);
  });
  it("rejects multiple clusters", () => {
    expect(validateEmoji("ab").ok).toBe(false);
    expect(validateEmoji("😀😀")).toEqual({ ok: false, error: "multiple" });
    expect(validateEmoji("👍🏽x").ok).toBe(false);
  });
  it("rejects input over the code-point cap", () => {
    const long = "👨" + "‍👩".repeat(20);
    expect([...long].length).toBeGreaterThan(EMOJI_MAX_CODEPOINTS);
    expect(validateEmoji(long)).toEqual({ ok: false, error: "too_long" });
  });
  it("flags newer emoji as old-phone risky", () => {
    expect(mayNotRenderOnOldPhones("😀")).toBe(false);
    expect(mayNotRenderOnOldPhones("🫠")).toBe(true); // Emoji 14
    expect(mayNotRenderOnOldPhones("🩷")).toBe(true); // Emoji 15
  });
});
