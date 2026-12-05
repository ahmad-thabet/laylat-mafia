import { describe, expect, it } from "vitest";
import { formatDate, formatDateTime, formatDuration, formatNumber, formatPercent, gameLabel, intlLocale, isolateLtr } from "@/lib/format";

const AR_DIGITS = /[\u0660-\u0669\u06F0-\u06F9]/;
describe("v0.15 formatting helpers", () => {
  it("uses Latin digits in Arabic", () => {
    expect(intlLocale("ar")).toContain("nu-latn");
    for (const s of [formatNumber(1234567, "ar"), formatPercent(45, "ar"), formatDate("2026-12-12T10:00:00Z", "ar"), formatDateTime("2026-12-12T10:00:00Z", "ar"), formatDuration(3_900_000, "ar")]) {
      expect(s).not.toMatch(AR_DIGITS);
      expect(s).toMatch(/\d/);
    }
  });
  it("renders Arabic month names but English stays English", () => {
    expect(formatDate("2026-12-12T10:00:00Z", "ar")).toMatch(/[\u0600-\u06FF]/);
    expect(formatDate("2026-12-12T10:00:00Z", "en")).toBe("12 December 2026");
  });
  it("formats numbers per language", () => {
    expect(formatNumber(1234, "en")).toBe("1,234");
    expect(formatPercent(7, "en")).toBe("7%");
  });
  it("formats durations", () => {
    expect(formatDuration(3_900_000, "en")).toMatch(/1\s?hr.*5\s?min/);
    expect(formatDuration(20_000, "en")).toMatch(/20\s?sec/);
    expect(formatDuration(-5, "en")).toMatch(/0/);
  });
  it("isolates game codes left to right", () => {
    expect(isolateLtr("ABCD")).toBe("\u2066ABCD\u2069");
    const label = gameLabel({ code: "ABCD", at: "2026-12-12T10:00:00Z", storyteller: "أحمد" }, "ar");
    expect(label.startsWith("\u2066ABCD\u2069 · ")).toBe(true);
    expect(label.endsWith("أحمد")).toBe(true);
  });
});
