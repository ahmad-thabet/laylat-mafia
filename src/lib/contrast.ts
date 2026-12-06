// WCAG contrast helpers (v0.19). Used to keep role colors readable on the cream role card.
function channel(c: number): number {
  const v = c / 255;
  return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
}

function parse(hex: string): [number, number, number] | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function luminance(hex: string): number {
  const rgb = parse(hex);
  if (!rgb) return 0;
  return 0.2126 * channel(rgb[0]) + 0.7152 * channel(rgb[1]) + 0.0722 * channel(rgb[2]);
}

export function contrastRatio(a: string, b: string): number {
  const x = luminance(a);
  const y = luminance(b);
  return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
}

/** Darken a color toward black until it reads on `bg` at `min` contrast (default 4.5:1). Invalid colors fall back to near-black. */
export function readableOn(color: string, bg: string, min = 4.5): string {
  const rgb = parse(color);
  if (!rgb) return "#1a1a1a";
  let [r, g, b] = rgb;
  for (let i = 0; i < 40; i++) {
    const hex = `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("")}`;
    if (contrastRatio(hex, bg) >= min) return hex;
    r *= 0.9;
    g *= 0.9;
    b *= 0.9;
  }
  return "#1a1a1a";
}
