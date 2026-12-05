/**
 * One CSV cell. Text that starts with a formula character (= + - @, tab or CR) gets a leading
 * apostrophe so a spreadsheet shows it as text instead of running it (CSV injection). Numbers are
 * written as they are. Cells with commas, quotes or line breaks are quoted.
 */
export function csvCell(v: unknown): string {
  let s = v === null || v === undefined ? "" : String(v);
  if (typeof v === "string" && /^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}
