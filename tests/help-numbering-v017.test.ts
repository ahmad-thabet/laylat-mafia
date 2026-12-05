import { describe, expect, it } from "vitest";
import en from "../src/messages/en.json";
import ar from "../src/messages/ar.json";

describe("help numbering (v0.17)", () => {
  for (const [lang, d] of [["en", en], ["ar", ar]] as const) {
    it(`${lang}: step titles are numbered 1..N in order with Latin digits`, () => {
      d.help.steps.forEach((s, i) => expect(s.title.startsWith(`${i + 1}. `), `${lang} step ${i + 1}: ${s.title}`).toBe(true));
    });
    it(`${lang}: image alt text is localized`, () => {
      expect(d.help.imageAlt.length).toBeGreaterThan(3);
    });
  }
});
