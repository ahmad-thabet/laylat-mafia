import { describe, expect, it } from "vitest";
import {
  CODE_ALPHABET,
  checkWin,
  deal,
  generateCode,
  isValidCode,
  shuffle,
  suggestDeck,
} from "@/lib/game-logic";
import { generateToken, hashToken, verifyToken } from "@/lib/tokens";

describe("generateCode", () => {
  it("makes 4 chars from the safe alphabet, no 0/O/1/I", () => {
    for (let i = 0; i < 500; i++) {
      const c = generateCode();
      expect(c).toHaveLength(4);
      expect([...c].every((ch) => CODE_ALPHABET.includes(ch))).toBe(true);
      expect(c).not.toMatch(/[01OI]/);
      expect(isValidCode(c)).toBe(true);
    }
  });
  it("rejects bad codes", () => {
    expect(isValidCode("AB0D")).toBe(false);
    expect(isValidCode("ABC")).toBe(false);
  });
});

describe("suggestDeck", () => {
  it("7 players: 2 mafia, 1 detective, 1 doctor, 3 citizens", () => {
    expect(suggestDeck(7)).toEqual({ mafia: 2, detective: 1, doctor: 1, citizen: 3 });
  });
  it("small games skip detective and doctor", () => {
    expect(suggestDeck(3)).toEqual({ mafia: 1, detective: 0, doctor: 0, citizen: 2 });
    expect(suggestDeck(4)).toEqual({ mafia: 1, detective: 0, doctor: 0, citizen: 3 });
  });
  it("always sums to n (n>=3) and never goes negative", () => {
    for (let n = 3; n <= 30; n++) {
      const d = suggestDeck(n);
      expect(d.mafia + d.detective + d.doctor + d.citizen).toBe(n);
      expect(d.citizen).toBeGreaterThanOrEqual(0);
    }
    expect(suggestDeck(0).citizen).toBe(0);
  });
});

describe("checkWin", () => {
  const m = { team: "mafia" as const };
  const c = { team: "citizens" as const };
  it("citizens win with zero mafia alive", () => expect(checkWin([c, c])).toBe("citizens"));
  it("mafia win when mafia >= others", () => {
    expect(checkWin([m, c])).toBe("mafia");
    expect(checkWin([m, m, c, c])).toBe("mafia");
    expect(checkWin([m])).toBe("mafia");
  });
  it("continues otherwise", () => {
    expect(checkWin([m, c, c])).toBeNull();
    expect(checkWin([m, m, c, c, c])).toBeNull();
  });
  it("zero alive is none", () => expect(checkWin([])).toBe("none"));
});

describe("deal", () => {
  const roles = [
    { id: "m", key: "mafia", count: 2 },
    { id: "d", key: "detective", count: 1 },
    { id: "c", key: "citizen", count: 3 },
  ];
  const ids = ["a", "b", "c1", "d1", "e", "f", "g"];
  it("assigns every player exactly one role matching counts", () => {
    const out = deal(ids, [...roles, { id: "x", key: "doctor", count: 1 }], "c");
    expect(out.map((o) => o.playerId)).toEqual(ids);
    const tally: Record<string, number> = {};
    for (const o of out) tally[o.roleId] = (tally[o.roleId] ?? 0) + 1;
    expect(tally).toEqual({ m: 2, d: 1, c: 3, x: 1 });
  });
  it("pads with citizen when the deck is short", () => {
    const out = deal(ids, [{ id: "m", key: "mafia", count: 1 }], "c");
    expect(out.filter((o) => o.roleId === "c")).toHaveLength(6);
  });
  it("truncates when the deck is too big", () => {
    const out = deal(["a", "b", "c1"], [{ id: "m", key: "mafia", count: 10 }], "c");
    expect(out).toHaveLength(3);
  });
  it("shuffle is roughly uniform", () => {
    const N = 6000;
    const pos = [0, 0, 0, 0];
    for (let i = 0; i < N; i++) pos[shuffle(["a", "b", "c", "d"]).indexOf("a")]++;
    for (const p of pos) expect(Math.abs(p / N - 0.25)).toBeLessThan(0.04);
  });
});

describe("tokens", () => {
  it("hashes deterministically and verifies", () => {
    const t = generateToken();
    expect(t.length).toBeGreaterThanOrEqual(43);
    const h = hashToken(t);
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(verifyToken(t, h)).toBe(true);
    expect(verifyToken(generateToken(), h)).toBe(false);
    expect(verifyToken(null, h)).toBe(false);
  });
});
