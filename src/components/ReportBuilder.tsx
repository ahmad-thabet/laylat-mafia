"use client";

import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";
import { formatDateTime, formatNumber, formatPercent } from "@/lib/format";
import { csvCell } from "@/lib/csv";
import { ConfirmDialog } from "./ConfirmDialog";
import { VerifiedBadge } from "./common";

const SECTIONS = ["overview", "wins_by_team", "wins_by_role", "role_frequency", "survival", "storyteller", "trends", "game_list", "game_details"] as const;
const METRICS = ["gamesPlayed", "winRate", "survivalRate", "avgNightOfDeath", "storytellerCount"] as const;
type Sec = (typeof SECTIONS)[number];
type Met = (typeof METRICS)[number];
type Row = { id: string; name: string; avatar: string; verified?: boolean };
type Template = { id: string; name: string; spec: Spec };
type Subject = { type: "players"; profileIds: string[] } | { type: "games"; codes: string[] } | { type: "range"; from: string; to: string; profileIds?: string[] };
type Spec = { subject: Subject; sections: Sec[]; metrics: Met[] };
type Result = { empty: boolean; lowSample?: boolean; players?: string[]; sections: Record<string, unknown>; spec: Spec };
type Rate = { games: number; wins: number; losses: number; winRate: number | null };

export function ReportBuilder() {
  const t = useTranslations("reports");
  const ta = useTranslations("admin");
  const locale = useLocale();
  const errText = useErrorText();
  const [step, setStep] = useState(1);
  const [subjectType, setSubjectType] = useState<"players" | "games" | "range">("range");
  const [ids, setIds] = useState<string[]>([]);
  const [codes, setCodes] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [sections, setSections] = useState<Sec[]>(["overview", "wins_by_team", "wins_by_role", "trends"]);
  const [metrics, setMetrics] = useState<Met[]>([]);
  const [profiles, setProfiles] = useState<Row[]>([]);
  const [result, setResult] = useState<Result | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [tplName, setTplName] = useState("");
  const [renaming, setRenaming] = useState<{ id: string; name: string } | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);

  const loadTemplates = useCallback(() => {
    apiFetch<{ templates: Template[] }>("/api/owner/reports/templates").then((r) => setTemplates(r.templates)).catch(() => {});
  }, []);
  useEffect(() => {
    apiFetch<{ profiles: Row[] }>("/api/owner/profiles").then((r) => setProfiles(r.profiles)).catch(() => {});
    loadTemplates();
  }, [loadTemplates]);

  const buildSpec = (): Spec | null => {
    if (subjectType === "players" && ids.length === 0) return null;
    if (subjectType === "games") {
      const list = codes.trim().split(/[\s,]+/).filter(Boolean);
      if (!list.length) return null;
      return { subject: { type: "games", codes: list }, sections, metrics };
    }
    if (subjectType === "range" && (!from || !to)) return null;
    const subject: Subject =
      subjectType === "players" ? { type: "players", profileIds: ids }
      : { type: "range", from, to, ...(ids.length ? { profileIds: ids } : {}) };
    return { subject, sections, metrics };
  };

  const run = async (spec: Spec | null = buildSpec()) => {
    if (!spec) return;
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<Result>("/api/owner/reports/run", { method: "POST", body: spec });
      setResult(r);
      setStep(3);
    } catch (e) {
      const msg = errText(e);
      setError(/NARROW/.test(String((e as Error).message)) || /widen/i.test(msg) ? t("narrow") : msg);
    } finally {
      setBusy(false);
    }
  };

  const saveTemplate = async () => {
    const spec = result?.spec ?? buildSpec();
    if (!spec || !tplName.trim()) return;
    try {
      await apiFetch("/api/owner/reports/templates", { method: "POST", body: { name: tplName.trim(), spec } });
      setTplName("");
      loadTemplates();
    } catch (e) {
      setError(/NAME_TAKEN/.test(String((e as Error).message)) ? t("nameTaken") : errText(e));
    }
  };

  const pct = (r: number | null | undefined) => (r === null || r === undefined ? "—" : formatPercent(Math.round(r * 100), locale));
  const rateText = (r: Rate) => (r.games ? `${formatNumber(r.wins, locale)}/${formatNumber(r.games, locale)} (${pct(r.winRate)})` : "—");

  const csvValue = csvCell;
  const downloadCsv = () => {
    if (!result) return;
    const blocks: string[] = [];
    const sec = result.sections as Record<string, unknown>;
    const table = (name: string, head: string[], rows: unknown[][]) => {
      blocks.push(`# ${t(`sec_${name}` as Sec)}\n${head.map(csvValue).join(",")}\n${rows.map((r) => r.map(csvValue).join(",")).join("\n")}`);
    };
    if (sec.overview) table("overview", [t("title"), ""], Object.entries(sec.overview as Record<string, unknown>).map(([k, v]) => [k, typeof v === "number" && v !== null && k !== "gamesPlayed" && k !== "storytellerCount" ? pct(v as number | null) : v]));
    if (sec.wins_by_team) table("wins_by_team", ["team", "games", "wins", "losses", "winRate"], Object.entries(sec.wins_by_team as Record<string, Rate>).map(([k, r]) => [k, r.games, r.wins, r.losses, r.winRate === null ? "" : r.winRate]));
    if (sec.wins_by_role) table("wins_by_role", ["role", "nameEn", "nameAr", "games", "wins", "losses", "winRate"], (sec.wins_by_role as (Rate & { roleKey: string; nameEn: string; nameAr: string })[]).map((r) => [r.roleKey, r.nameEn, r.nameAr, r.games, r.wins, r.losses, r.winRate === null ? "" : r.winRate]));
    if (sec.role_frequency) table("role_frequency", ["role", "nameEn", "nameAr", "frequency"], (sec.role_frequency as { roleKey: string; nameEn: string; nameAr: string; frequency: number }[]).map((r) => [r.roleKey, r.nameEn, r.nameAr, r.frequency]));
    if (sec.trends) {
      const tr = sec.trends as { granularity: string; points: (Rate & { period: string })[] };
      table("trends", ["period", "games", "wins", "winRate"], tr.points.map((p) => [p.period, p.games, p.wins, p.winRate === null ? "" : p.winRate]));
    }
    if (sec.survival) table("survival", ["survivalRate", "avgNightOfDeath"], [[(sec.survival as { survivalRate: number | null }).survivalRate, (sec.survival as { avgNightOfDeath: number | null }).avgNightOfDeath ?? ""]]);
    if (sec.game_list) table("game_list", ["game", "statusOrTeam", "storytellerOrRound", "winnerOrWon"], (sec.game_list as Record<string, unknown>[]).map((g) => [g.code ?? g.gameCode, g.status ?? g.team, g.storyteller ?? g.round, g.winner ?? g.won]));
    const blob = new Blob(["﻿" + blocks.join("\n\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "report.csv";
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const check = (list: Sec[], s: Sec, set: (v: Sec[]) => void) => (
    <label key={s} className="flex min-h-11 items-center gap-2 rounded-xl bg-navy px-3">
      <input type="checkbox" checked={list.includes(s)} onChange={(e) => set(e.target.checked ? [...list, s] : list.filter((x) => x !== s))} />
      {t(`sec_${s}`)}
    </label>
  );

  return (
    <section className="panel space-y-4 print-report" data-testid="report-builder">
      <h2 className="font-bold">{t("title")}</h2>
      <ol className="flex gap-2 text-xs text-muted" aria-hidden>
        {[t("step1"), t("step2"), t("step3")].map((s, i) => (
          <li key={s} className={step === i + 1 ? "font-bold text-gold-soft" : ""}>{i + 1}. {s}</li>
        ))}
      </ol>

      {step === 1 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {(["range", "players", "games"] as const).map((k) => (
              <button key={k} type="button" className={`btn ${subjectType === k ? "btn-gold" : "btn-ghost"}`} onClick={() => setSubjectType(k)}>
                {k === "range" ? t("subjectRange") : k === "players" ? t("subjectPlayers") : t("subjectGames")}
              </button>
            ))}
          </div>
          {subjectType !== "games" && (
            <div className="space-y-2">
              <p className="text-xs text-muted">{subjectType === "range" ? t("filterPlayers") : t("max20")}</p>
              <div className="flex flex-wrap gap-2">
                {profiles.slice(0, 40).map((p) => (
                  <label key={p.id} className={`flex min-h-11 items-center gap-1 rounded-xl px-3 focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-gold-soft ${ids.includes(p.id) ? "bg-gold/20 text-gold-soft" : "bg-navy"}`}>
                    <input type="checkbox" className="sr-only" checked={ids.includes(p.id)} onChange={(e) => setIds(e.target.checked ? [...ids, p.id].slice(0, 20) : ids.filter((x) => x !== p.id))} />
                    <span className="emoji-font">{p.avatar}</span> <bdi>{p.name}</bdi>{p.verified && <> <VerifiedBadge /></>}
                  </label>
                ))}
              </div>
            </div>
          )}
          {subjectType === "range" && (
            <div className="flex flex-wrap items-end gap-2">
              <label className="block"><span className="mb-1 block text-xs text-muted">{t("from")}</span><input type="date" className="field" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
              <label className="block"><span className="mb-1 block text-xs text-muted">{t("to")}</span><input type="date" className="field" value={to} onChange={(e) => setTo(e.target.value)} /></label>
              <span className="text-xs text-muted">{t("rangeNote")}</span>
            </div>
          )}
          {subjectType === "games" && (
            <div className="space-y-1">
              <p className="text-xs text-muted">{t("gamesSubject")} · {t("max50")}</p>
              <input className="field w-full" dir="ltr" aria-label={t("gamesSubject")} placeholder={t("codesPlaceholder")} value={codes} onChange={(e) => setCodes(e.target.value.toUpperCase())} />
            </div>
          )}
          <button type="button" className="btn btn-gold" disabled={!buildSpec()} onClick={() => setStep(2)}>{t("next")}</button>
        </div>
      )}

      {step === 2 && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">{SECTIONS.map((s) => check(sections, s, setSections))}</div>
          <div className="flex flex-wrap gap-2">
            {METRICS.map((m) => (
              <label key={m} className="flex min-h-11 items-center gap-2 rounded-xl bg-navy px-3 text-sm">
                <input type="checkbox" checked={metrics.includes(m)} onChange={(e) => setMetrics(e.target.checked ? [...metrics, m] : metrics.filter((x) => x !== m))} />
                {t(`met_${m}`)}
              </label>
            ))}
          </div>
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(1)}>{t("backStep")}</button>
            <button type="button" className="btn btn-gold" disabled={sections.length === 0 || busy} onClick={() => void run()}>{busy ? t("running") : t("run")}</button>
          </div>
        </div>
      )}

      {error && <p role="alert" className="text-red-400">{error}</p>}

      {step === 3 && result && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2 print:hidden">
            <button type="button" className="btn btn-ghost" onClick={() => setStep(2)}>{t("backStep")}</button>
            <button type="button" className="btn btn-ghost" onClick={downloadCsv}>{t("csv")}</button>
            <button type="button" className="btn btn-ghost" onClick={() => window.print()}>{t("print")}</button>
            <input className="field w-40" aria-label={t("templateName")} placeholder={t("templateName")} value={tplName} onChange={(e) => setTplName(e.target.value)} />
            <button type="button" className="btn btn-ghost" disabled={!tplName.trim()} onClick={() => void saveTemplate()}>{t("saveTemplate")}</button>
          </div>
          {result.empty ? (
            <p className="text-muted">{t("noGames")}. {t("widen")}</p>
          ) : (
            <div className="space-y-3" data-testid="report-preview">
              {result.lowSample && <p className="text-xs text-gold-soft">{t("lowSample")}</p>}
              {Object.entries(result.sections).map(([name, data]) => (
                <section key={name} className="rounded-xl bg-navy p-3 text-sm">
                  <h3 className="mb-2 font-bold">{t(`sec_${name}` as Sec)}</h3>
                  {name === "overview" && (
                    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                      {Object.entries(data as Record<string, number | null>).map(([k, v]) => (
                        <div key={k} className="contents"><dt>{t(`met_${k}` as Met)}</dt><dd>{k === "gamesPlayed" || k === "storytellerCount" ? (v === null ? "—" : formatNumber(v, locale)) : pct(v)}</dd></div>
                      ))}
                    </dl>
                  )}
                  {name === "wins_by_team" && (
                    <ul className="space-y-1">
                      {Object.entries(data as Record<string, Rate>).map(([k, r]) => (
                        <li key={k} className="flex justify-between"><span>{k === "mafia" ? ta("teamMafia") : ta("teamCitizens")}</span><span>{rateText(r)}</span></li>
                      ))}
                    </ul>
                  )}
                  {(name === "wins_by_role" || name === "role_frequency") && (
                    <ul className="space-y-1">
                      {(data as (Rate & { roleKey: string; nameEn: string; nameAr: string; emoji?: string; frequency?: number })[]).map((r) => (
                        <li key={r.roleKey} className="flex justify-between gap-2">
                          <span>{r.emoji ?? ""} {locale === "ar" ? r.nameAr : r.nameEn}{r.frequency !== undefined ? ` · ${pct(r.frequency)}` : ""}</span>
                          {"wins" in r && <span>{rateText(r)}</span>}
                        </li>
                      ))}
                    </ul>
                  )}
                  {name === "survival" && <p>{t("met_survivalRate")}: {pct((data as { survivalRate: number | null }).survivalRate)} · {t("met_avgNightOfDeath")}: {(data as { avgNightOfDeath: number | null }).avgNightOfDeath ?? "—"}</p>}
                  {name === "storyteller" && <p>{t("met_storytellerCount")}: {(data as { count: number | null }).count ?? "—"}</p>}
                  {name === "trends" && (
                    <ul className="space-y-1">
                      {((data as { points: (Rate & { period: string })[] }).points).map((p) => (
                        <li key={p.period} className="flex justify-between"><bdi dir="ltr">{p.period}</bdi><span>{rateText(p)}</span></li>
                      ))}
                    </ul>
                  )}
                  {name === "game_list" && (
                    <ul className="space-y-1">
                      {(data as Record<string, unknown>[]).map((g, i) => (
                        <li key={i} className="flex justify-between gap-2">
                          <bdi dir="ltr" className="font-mono font-bold">{String(g.code ?? g.gameCode)}</bdi>
                          <span>{String(g.winner ?? (g.won ? "✓" : "✗"))}</span>
                        </li>
                      ))}
                    </ul>
                  )}
                  {name === "game_details" && (
                    <ul className="space-y-2">
                      {(data as { game: { code: string; winner: string | null; createdAt: string }; rounds: unknown[] }[]).map((r) => (
                        <li key={r.game.code}>
                          <bdi dir="ltr" className="font-mono font-bold">{r.game.code}</bdi> · {formatDateTime(r.game.createdAt, locale)} · {r.game.winner ?? "—"} · {formatNumber(r.rounds.length, locale)} {ta("round")}
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="space-y-2 border-t border-line pt-3 print:hidden">
        <h3 className="text-sm font-bold">{t("templates")}</h3>
        {templates.length === 0 && <p className="text-xs text-muted">{t("emptyTemplates")}</p>}
        <ul className="space-y-1 text-sm">
          {templates.map((tp) => (
            <li key={tp.id} className="flex items-center justify-between gap-2 rounded-xl bg-navy px-3 py-2">
              {renaming?.id === tp.id ? (
                <input className="field flex-1" aria-label={t("newName")} value={renaming.name} onChange={(e) => setRenaming({ id: tp.id, name: e.target.value })} onKeyDown={(e) => { if (e.key === "Enter") void apiFetch(`/api/owner/reports/templates/${tp.id}`, { method: "PATCH", body: { name: renaming.name } }).then(loadTemplates).then(() => setRenaming(null)).catch((err) => setError(errText(err))); }} />
              ) : (
                <bdi>{tp.name}</bdi>
              )}
              <span className="flex gap-2">
                <button type="button" className="btn btn-ghost min-h-11 px-3 text-xs" onClick={() => void run(tp.spec as Spec)}>{t("runThis")}</button>
                <button type="button" className="btn btn-ghost min-h-11 px-3 text-xs" onClick={() => setRenaming({ id: tp.id, name: tp.name })}>{t("rename")}</button>
                <button type="button" className="btn btn-danger min-h-11 px-3 text-xs" onClick={() => setConfirmDel(tp.id)}>{ta("delete")}</button>
              </span>
            </li>
          ))}
        </ul>
      </div>

      {confirmDel && (
        <ConfirmDialog
          message={t("confirmDeleteTemplate")}
          danger
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => {
            const id = confirmDel;
            setConfirmDel(null);
            void apiFetch(`/api/owner/reports/templates/${id}`, { method: "DELETE" }).then(loadTemplates).catch((e) => setError(errText(e)));
          }}
        />
      )}
    </section>
  );
}
