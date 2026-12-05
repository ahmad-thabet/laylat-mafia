import { describe, expect, it } from "vitest";
import { suggestDeck } from "@/lib/game-logic";

describe("v0.13 deck summary numbers", () => {
  it("suggested deck never exceeds the player count", () => {
    for (let n = 3; n <= 30; n++) {
      const d = suggestDeck(n);
      expect(d.mafia + d.detective + d.doctor).toBeLessThanOrEqual(n);
      expect(d.mafia).toBeGreaterThanOrEqual(1);
    }
  });
  it("special cards only appear from 5 players", () => {
    expect(suggestDeck(4)).toMatchObject({ detective: 0, doctor: 0 });
    expect(suggestDeck(5)).toMatchObject({ detective: 1, doctor: 1 });
  });
  it("mafia is a third of the players, rounded down, at least one", () => {
    expect(suggestDeck(2).mafia).toBe(1);
    expect(suggestDeck(9).mafia).toBe(3);
    expect(suggestDeck(10).mafia).toBe(3);
  });
  it("bad input is clamped", () => {
    expect(suggestDeck(-4).mafia).toBe(1);
    expect(suggestDeck(7.9).mafia).toBe(2);
  });
});
