import { describe, expect, it } from "vitest";
import en from "../messages/en.json";
import ar from "../messages/ar.json";
import pkg from "../../package.json";

describe("release notes", () => {
  it("has the same versions in English and Arabic, newest first, matching package.json", () => {
    const e = en.releases.items.map((r) => r.version);
    const a = ar.releases.items.map((r) => r.version);
    expect(a).toEqual(e);
    expect(e[0]).toBe(pkg.version);
    const key = (v: string) => v.split(".").map(Number);
    for (let i = 1; i < e.length; i++) {
      const [x, y] = [key(e[i - 1]), key(e[i])];
      expect(x[1] * 100 + x[2]).toBeGreaterThan(y[1] * 100 + y[2]);
    }
    for (const r of [...en.releases.items, ...ar.releases.items]) {
      expect(r.title.length).toBeGreaterThan(0);
      expect(r.summary.length).toBeGreaterThan(0);
    }
  });
});
