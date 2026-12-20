import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import en from "@/messages/en.json";
import ar from "@/messages/ar.json";

describe("docs stay in sync with the app", () => {
  it("help has one step and one screenshot per step, in both languages", () => {
    expect(en.help.steps.length).toBe(ar.help.steps.length);
    for (const [lang, d] of [["en", en], ["ar", ar]] as const) {
      d.help.steps.forEach((_, i) => expect(existsSync(`public/help/${lang}/${i + 1}.png`), `${lang} ${i + 1}.png`).toBe(true));
      expect(existsSync(`public/help/${lang}/${d.help.steps.length + 1}.png`)).toBe(false);
      for (const step of [5, 6, 12]) expect(existsSync(`public/help/${lang}/light/${step}.png`)).toBe(true);
    }
  });
  it("READMEs state the right step count and describe the TV screen", () => {
    const n = en.help.steps.length;
    expect(readFileSync("README.md", "utf8")).toContain(`in ${n} steps`);
    expect(readFileSync("README.ar.md", "utf8")).toContain(`في ${n} خطوة`);
    expect(readFileSync("README.md", "utf8")).toContain("## TV screen");
  });
  it("English and Arabic have the same message keys", () => {
    const keys = (o: unknown, p = ""): string[] =>
      o && typeof o === "object" && !Array.isArray(o) ? Object.entries(o).flatMap(([k, v]) => keys(v, `${p}.${k}`)) : [p];
    expect(keys(ar).sort()).toEqual(keys(en).sort());
  });
});
