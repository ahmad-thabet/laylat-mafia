// v0.15 T17: one place for dates, numbers, durations and game labels (admin screens and reports).
// Arabic uses Latin digits (0-9) on purpose, to match game codes and the rest of the app.

export type Loc = "ar" | "en" | string;
export const intlLocale = (l: Loc) => (l === "ar" ? "ar-u-nu-latn" : "en-GB");

const LRI = "\u2066"; // left-to-right isolate
const PDI = "\u2069"; // pop directional isolate
/** Wrap text that must read left to right (game codes, recovery codes) so it never reorders neighbouring Arabic. */
export const isolateLtr = (s: string) => `${LRI}${s}${PDI}`;

export const formatNumber = (n: number, l: Loc) => new Intl.NumberFormat(intlLocale(l)).format(n);
export const formatPercent = (n: number, l: Loc) => `${formatNumber(n, l)}%`;
export const formatDate = (iso: string | Date, l: Loc) =>
  new Intl.DateTimeFormat(intlLocale(l), { dateStyle: "long", timeZone: "UTC" }).format(new Date(iso));
export const formatTime = (iso: string | Date, l: Loc) =>
  new Intl.DateTimeFormat(intlLocale(l), { timeStyle: "short" }).format(new Date(iso));
export const formatDateTime = (iso: string | Date, l: Loc) =>
  new Intl.DateTimeFormat(intlLocale(l), { dateStyle: "long", timeStyle: "short" }).format(new Date(iso));

/** "1 h 5 min" style, narrow units, locale aware. Under a minute shows seconds. */
export function formatDuration(ms: number, l: Loc): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const unit = (v: number, u: "hour" | "minute" | "second") =>
    new Intl.NumberFormat(intlLocale(l), { style: "unit", unit: u, unitDisplay: "short" }).format(v);
  const parts: string[] = [];
  if (h) parts.push(unit(h, "hour"));
  if (m) parts.push(unit(m, "minute"));
  if (!h && !m) parts.push(unit(s, "second"));
  return parts.join(" ");
}

/** Plain-text game label, e.g. "ABCD · 12 December 2026 · Host". Codes stay left to right. */
export const gameLabel = (g: { code: string; at: string | Date; storyteller: string }, l: Loc) =>
  [isolateLtr(g.code), formatDate(g.at, l), g.storyteller].join(" · ");
