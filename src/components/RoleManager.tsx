"use client";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch, rolePresetKey } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";
import { MAX_ROLES, suggestDeck } from "@/lib/game-logic";
import { roleName, type AdminRole, type AdminState, type Team } from "@/lib/types";
import { ConfirmDialog } from "./ConfirmDialog";

type Draft = Omit<AdminRole, "id"> & { id?: string; _k: string };

const SWATCHES = ["#c0392b", "#d4a017", "#27ae60", "#2980b9", "#8e44ad", "#e67e22", "#16a085", "#7f8c8d", "#e84393", "#ffffff"];
let tmp = 0;

function PresetIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
      <path d={d} />
    </svg>
  );
}

export function RoleManager({
  data,
  code,
  token,
  onClose,
  onSaved,
}: {
  data: AdminState;
  code: string;
  token: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("roles");
  const tc = useTranslations("common");
  const locale = useLocale();
  const errText = useErrorText();
  const locked = data.game.status !== "lobby";
  const players = data.players.length;
  const [draft, setDraft] = useState<Draft[]>(() => data.roles.map((r) => ({ ...r, _k: r.id })));
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const total = useMemo(() => draft.reduce((s, r) => s + (r.key === "citizen" ? 0 : r.count), 0), [draft]);
  const citizens = Math.max(0, players - total);
  const [shots, setShots] = useState(data.sniperShots);
  const hasSniper = draft.some((r) => r.key === "sniper" && r.count > 0);
  const complete = draft.every((r) => r.nameEn.trim() && r.nameAr.trim() && r.descriptionEn.trim() && r.descriptionAr.trim());

  const patch = (k: string, p: Partial<Draft>) => {
    setSaved(false);
    setDraft((d) => d.map((r) => (r._k === k ? { ...r, ...p } : r)));
  };

  const suggest = () => {
    const deck = suggestDeck(players);
    setSaved(false);
    setDraft((d) => d.map((r) => ({ ...r, count: r.key !== "citizen" && r.key in deck ? deck[r.key as keyof typeof deck] : 0 })));
  };

  const addCustom = () => {
    const k = `new${++tmp}`;
    setSaved(false);
    setDraft((d) => [
      ...d,
      {
        _k: k, key: k, nameEn: "", nameAr: "", descriptionEn: "", descriptionAr: "", team: "citizens" as Team,
        emoji: "⭐", color: SWATCHES[4], count: 0, wakesAtNight: false, nightOrder: null,
      },
    ]);
    setEditing(k);
  };

  const save = async () => {
    setBusy(true);
    setError(null);
    try {
      const roles = draft.map((r) => ({
        id: r.id, nameEn: r.nameEn.trim(), nameAr: r.nameAr.trim(), descriptionEn: r.descriptionEn.trim(), descriptionAr: r.descriptionAr.trim(),
        team: r.team, emoji: r.emoji.trim(), color: r.color, count: r.key === "citizen" ? 0 : r.count, wakesAtNight: r.wakesAtNight, nightOrder: r.wakesAtNight ? (r.nightOrder ?? 9) : null,
      }));
      await apiFetch(`/api/games/${code}/admin/roles`, { method: "PUT", token, body: { roles, sniperShots: shots } });
      setSaved(true);
      onSaved();
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  };

  const flash = (m: string) => {
    setNote(m);
    setTimeout(() => setNote(null), 2500);
  };
  const savePreset = () => {
    try {
      localStorage.setItem(rolePresetKey, JSON.stringify(draft.map(({ _k, id, ...r }) => (void _k, void id, r))));
      flash(t("presetSaved"));
    } catch {
      flash(t("presetFailed"));
    }
  };
  const loadPreset = () => {
    try {
      const raw = localStorage.getItem(rolePresetKey);
      if (!raw) {
        flash(t("presetNone"));
        return;
      }
      const preset = JSON.parse(raw) as Omit<Draft, "_k" | "id">[];
      setSaved(false);
      setDraft((d) => {
        const base = d.map((r) => {
          const m = preset.find((p) => p.key === r.key && !r.key.startsWith("new"));
          return m ? { ...r, count: m.count } : r;
        });
        const extra = preset
          .filter((p) => p.key.startsWith("custom_") || p.key.startsWith("new"))
          .map((p) => ({ ...p, _k: `new${++tmp}`, key: `new${tmp}` }) as Draft);
        return [...base, ...extra].slice(0, MAX_ROLES);
      });
      flash(t("presetLoaded"));
    } catch {
      flash(t("presetNone"));
    }
  };

  const delTarget = draft.find((r) => r._k === confirmDel);

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-ink" role="dialog" aria-modal="true" aria-label={t("title")}>
      <div className="mx-auto max-w-md space-y-4 p-4 pb-32">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-black">{t("title")}</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{tc("close")}</button>
        </div>

        <div className={`panel flex items-center justify-between ${total <= players ? "border-green-700" : "border-amber-600"}`} role="status">
          <span>{t("deckVsPlayers", { deck: total, players })}</span>
          <span className={total <= players ? "text-green-300" : "text-amber-300"}>{total <= players ? t("match") : t("mismatch")}</span>
        </div>
        {locked && <p className="text-sm text-amber-300">{t("locked")}</p>}

        {!locked && (
          <div className="flex gap-2">
            <button type="button" className="btn btn-gold flex-1" onClick={suggest}>{t("suggest")}</button>
            <button type="button" className="btn btn-ghost flex-1" onClick={addCustom} disabled={draft.length >= MAX_ROLES}>{t("addCustom")}</button>
          </div>
        )}

        <p className="panel text-center font-bold" aria-label={t("sectionCitizens")}>👥 {t("citizensAuto", { count: citizens })}</p>
        {!locked && hasSniper && (
          <div className="panel flex items-center justify-between gap-3" role="group" aria-label={t("sniperShotsLabel")}>
            <span className="font-semibold">🎯 {t("sniperShots")}</span>
            <div className="flex items-center gap-1">
              <button type="button" className="btn btn-ghost min-h-12 w-12 px-0 text-xl" aria-label={t("minus")} onClick={() => { setSaved(false); setShots((n) => Math.max(1, n - 1)); }}>−</button>
              <span className="w-8 text-center text-xl font-black" aria-live="polite">{shots}</span>
              <button type="button" className="btn btn-ghost min-h-12 w-12 px-0 text-xl" aria-label={t("plus")} onClick={() => { setSaved(false); setShots((n) => Math.min(5, n + 1)); }}>+</button>
            </div>
          </div>
        )}
        <ul className="space-y-3">
          {draft.filter((r) => r.key !== "citizen").map((r) => {
            const name = r.nameEn || r.nameAr ? roleName(r, locale) || r.nameEn || r.nameAr : t("newRole");
            const open = editing === r._k;
            return (
              <li key={r._k} className="panel" style={{ borderInlineStartColor: r.color, borderInlineStartWidth: 6 }}>
                <div className="flex items-center gap-3">
                  <span className="text-3xl" aria-hidden>{r.emoji}</span>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-bold">{name}</p>
                    <p className="text-xs text-muted">{tc(`team.${r.team}`)}</p>
                  </div>
                  {!locked && (
                    <div className="flex items-center gap-1" role="group" aria-label={t("countLabel", { name })}>
                      <button type="button" className="btn btn-ghost min-h-12 w-12 px-0 text-xl" aria-label={t("minus")} onClick={() => patch(r._k, { count: Math.max(0, r.count - 1) })}>−</button>
                      <span className="w-8 text-center text-xl font-black" aria-live="polite">{r.count}</span>
                      <button type="button" className="btn btn-ghost min-h-12 w-12 px-0 text-xl" aria-label={t("plus")} onClick={() => patch(r._k, { count: Math.min(30, r.count + 1) })}>+</button>
                    </div>
                  )}
                </div>
                <div className="mt-2 flex gap-2">
                  <button type="button" className="btn btn-ghost min-h-12 flex-1 text-sm" aria-expanded={open} onClick={() => setEditing(open ? null : r._k)}>{tc("edit")}</button>
                  {!locked && r.key !== "citizen" && (
                    <button type="button" className="btn btn-ghost min-h-12 text-sm text-red-300" onClick={() => setConfirmDel(r._k)}>{tc("delete")}</button>
                  )}
                </div>
                {open && (
                  <div className="mt-3 space-y-3">
                    <Text label={t("nameEn")} value={r.nameEn} max={32} onChange={(v) => patch(r._k, { nameEn: v })} dir="ltr" />
                    <Text label={t("nameAr")} value={r.nameAr} max={32} onChange={(v) => patch(r._k, { nameAr: v })} dir="rtl" />
                    <Text label={t("descEn")} value={r.descriptionEn} max={280} area onChange={(v) => patch(r._k, { descriptionEn: v })} dir="ltr" />
                    <Text label={t("descAr")} value={r.descriptionAr} max={280} area onChange={(v) => patch(r._k, { descriptionAr: v })} dir="rtl" />
                    {!locked && (
                      <>
                        <label className="block">
                          <span className="mb-1 block text-sm text-muted">{t("team")}</span>
                          <select className="field" value={r.team} onChange={(e) => patch(r._k, { team: e.target.value as Team })}>
                            <option value="citizens">{tc("team.citizens")}</option>
                            <option value="mafia">{tc("team.mafia")}</option>
                          </select>
                        </label>
                        <Text label={t("emoji")} value={r.emoji} max={8} onChange={(v) => patch(r._k, { emoji: v })} dir="ltr" />
                        <fieldset>
                          <legend className="mb-1 text-sm text-muted">{t("color")}</legend>
                          <div className="flex flex-wrap gap-2">
                            {SWATCHES.map((c) => (
                              <button key={c} type="button" aria-label={c} aria-pressed={r.color === c} onClick={() => patch(r._k, { color: c })}
                                className={`h-12 w-12 rounded-full border-4 ${r.color === c ? "border-white" : "border-transparent"}`} style={{ background: c }} />
                            ))}
                          </div>
                        </fieldset>
                        <label className="flex min-h-12 items-center gap-3">
                          <input type="checkbox" className="h-6 w-6" checked={r.wakesAtNight} onChange={(e) => patch(r._k, { wakesAtNight: e.target.checked, nightOrder: e.target.checked ? (r.nightOrder ?? 9) : null })} />
                          <span>{t("wakes")}</span>
                        </label>
                        {r.wakesAtNight && (
                          <label className="block">
                            <span className="mb-1 block text-sm text-muted">{t("order")}</span>
                            <input className="field" dir="ltr" type="number" min={0} max={99} value={r.nightOrder ?? 9} onChange={(e) => patch(r._k, { nightOrder: Number(e.target.value) })} />
                          </label>
                        )}
                      </>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>

        {!locked && (
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost flex-1 text-sm" onClick={savePreset}><PresetIcon d="M19 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11l5 5v11a2 2 0 0 1-2 2zM17 21v-8H7v8M7 3v5h8" /> {t("savePreset")}</button>
            <button type="button" className="btn btn-ghost flex-1 text-sm" onClick={loadPreset}><PresetIcon d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z" /> {t("loadPreset")}</button>
          </div>
        )}
        {note && <p role="status" className="text-center text-sm text-gold-soft">{note}</p>}
        {!complete && <p className="text-sm text-amber-300">{t("bothLanguages")}</p>}
        {error && <p role="alert" className="text-red-400">{error}</p>}
      </div>
      <div className="fixed inset-x-0 bottom-0 border-t border-line bg-ink/95 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <button type="button" className="btn btn-gold mx-auto flex w-full max-w-md" disabled={busy || !complete} onClick={save}>
          {saved ? t("saved") : t("save")}
        </button>
      </div>
      {delTarget && (
        <ConfirmDialog
          danger
          message={t("confirmDelete")}
          onCancel={() => setConfirmDel(null)}
          onConfirm={() => {
            setDraft((d) => d.filter((r) => r._k !== delTarget._k));
            setConfirmDel(null);
            setSaved(false);
          }}
        />
      )}
    </div>
  );
}

function Text({ label, value, onChange, max, area, dir }: { label: string; value: string; onChange: (v: string) => void; max: number; area?: boolean; dir: "ltr" | "rtl" }) {
  return (
    <label className="block">
      <span className="mb-1 block text-sm text-muted">{label}</span>
      {area ? (
        <textarea className="field min-h-24 py-2" dir={dir} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
      ) : (
        <input className="field" dir={dir} maxLength={max} value={value} onChange={(e) => onChange(e.target.value)} />
      )}
    </label>
  );
}
