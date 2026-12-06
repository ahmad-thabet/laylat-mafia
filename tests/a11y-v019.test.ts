import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync, statSync } from "node:fs";
import path from "node:path";
import { contrastRatio, readableOn } from "@/lib/contrast";

const root = path.resolve(__dirname, "..");
const css = readFileSync(path.join(root, "src/app/globals.css"), "utf8");

/** Parse `--color-name: #hex;` declarations out of one CSS block. */
function tokens(block: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const m of block.matchAll(/--color-([\w-]+):\s*(#[0-9a-fA-F]{6})\s*;/g)) out[m[1]] = m[2].toLowerCase();
  return out;
}

const themeBlock = /@theme\s*\{([\s\S]*?)\}/.exec(css)?.[1] ?? "";
const lightBlock = /html\[data-theme="light"\]\s*\{([\s\S]*?)\}/.exec(css)?.[1] ?? "";
const dark = tokens(themeBlock);
const light = { ...dark, ...tokens(lightBlock) };

// Pairs that must read at WCAG AA (4.5:1) in both themes: [foreground token or hex, background token or hex].
const PAIRS: [string, string][] = [
  ["muted", "ink"],
  ["muted", "navy"],
  ["muted", "panel"],
  ["gold-soft", "ink"],
  ["gold-soft", "panel"],
  ["team-mafia", "panel"],
  ["team-citizen", "panel"],
  ["#eef2fb", "panel"], // dark --fg on panel
];

const LIGHT_PAIRS: [string, string][] = [
  ["muted", "ink"],
  ["muted", "navy"],
  ["muted", "panel"],
  ["gold-soft", "ink"],
  ["gold-soft", "panel"],
  ["team-mafia", "panel"],
  ["team-citizen", "panel"],
  ["#172036", "panel"], // light --fg on panel
];

function resolve(palette: Record<string, string>, token: string): string {
  return palette[token] ?? token;
}

describe("theme contrast (v0.19)", () => {
  it("dark theme token pairs pass WCAG AA", () => {
    for (const [fg, bg] of PAIRS) {
      const ratio = contrastRatio(resolve(dark, fg), resolve(dark, bg));
      expect(ratio, `${fg} on ${bg} (dark): ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("light theme token pairs pass WCAG AA", () => {
    for (const [fg, bg] of LIGHT_PAIRS) {
      const ratio = contrastRatio(resolve(light, fg), resolve(light, bg));
      expect(ratio, `${fg} on ${bg} (light): ${ratio.toFixed(2)}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("button text passes on its fill", () => {
    expect(contrastRatio("#1a1304", dark["gold"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#1a1304", dark["gold-soft"])).toBeGreaterThanOrEqual(4.5);
    expect(contrastRatio("#ffffff", "#7d1f16")).toBeGreaterThanOrEqual(4.5); // btn-danger
  });
});

describe("readableOn role colors (v0.19)", () => {
  const CREAM = "#fffdf6";
  it("darkens brand colors that fail on the cream role card", () => {
    for (const color of ["#d4a017", "#ffffff", "#9be3b0", "#ff8a7a"]) {
      const fixed = readableOn(color, CREAM);
      expect(contrastRatio(fixed, CREAM), `${color} -> ${fixed}`).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("keeps already-readable colors readable", () => {
    for (const color of ["#b42318", "#166534", "#1a1a1a"]) {
      expect(contrastRatio(readableOn(color, CREAM), CREAM)).toBeGreaterThanOrEqual(4.5);
    }
  });
  it("falls back to near-black on invalid input", () => {
    expect(readableOn("not-a-color", CREAM)).toBe("#1a1a1a");
  });
});

function* tsxFiles(dir: string): Generator<string> {
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      if (entry !== "node_modules") yield* tsxFiles(full);
    } else if (entry.endsWith(".tsx")) {
      yield full;
    }
  }
}

function visibleText(inner: string): boolean {
  let s = inner;
  // Drop elements hidden from assistive tech (icons, decorative emoji).
  s = s.replace(/<[^>]*aria-hidden[^>]*>[\s\S]*?<\/[a-zA-Z]+>/g, " ");
  s = s.replace(/<[^>]*aria-hidden[^>]*\/>/g, " ");
  if (/\bt\w*\(\s*["']/.test(s)) return true; // a translation call renders text
  s = s.replace(/<[^>]+>/g, " ").replace(/\{[\s\S]*?\}/g, " ");
  return /[A-Za-z0-9\u0600-\u06FF]/.test(s);
}

describe("icon-only buttons (v0.19)", () => {
  it("every icon-only <button> has an aria-label", () => {
    const offenders: string[] = [];
    for (const file of tsxFiles(path.join(root, "src"))) {
      const src = readFileSync(file, "utf8");
      for (const m of src.matchAll(/<button\b([\s\S]*?)>([\s\S]*?)<\/button>/g)) {
        if (!visibleText(m[2]) && !/aria-label=/.test(m[1])) {
          offenders.push(`${path.relative(root, file)}: <button${m[1].slice(0, 80)}>`);
        }
      }
    }
    expect(offenders).toEqual([]);
  });
});

describe("a11y source guards (v0.19)", () => {
  it("ConfirmDialog is a labelled modal that traps Tab and closes on Escape", () => {
    const src = readFileSync(path.join(root, "src/components/ConfirmDialog.tsx"), "utf8");
    expect(src).toContain('aria-modal="true"');
    expect(src).toContain('role="dialog"');
    expect(src).toContain('"Tab"');
    expect(src).toContain('"Escape"');
  });
  it("globals.css honors prefers-reduced-motion with a global rule", () => {
    const block = /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
    expect(block).not.toBe("");
    expect(block).toMatch(/\*\s*,/);
  });
  it("TV end list marks eliminated players in text, not opacity alone", () => {
    const src = readFileSync(path.join(root, "src/components/ScreenView.tsx"), "utf8");
    expect(src).toContain('tc("dead")');
  });
  it("admin and report controls keep 44px+ touch targets", () => {
    for (const f of ["src/components/AdminClient.tsx", "src/components/ReportBuilder.tsx"]) {
      const src = readFileSync(path.join(root, f), "utf8");
      expect(src, f).not.toContain("min-h-10");
    }
    expect(css).toMatch(/\.btn\s*\{[\s\S]*?min-height:\s*48px/);
  });
  it("role team text uses theme tokens, not raw hex", () => {
    const src = readFileSync(path.join(root, "src/components/StorytellerView.tsx"), "utf8");
    expect(src).not.toMatch(/#[0-9a-fA-F]{6}/);
    expect(src).toContain("text-team-mafia");
    expect(src).toContain("text-team-citizen");
  });
});
