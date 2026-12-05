"use client";
import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch, rolePresetKey } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";
import { deriveCounts, MAX_ROLES, suggestSetup, type Setup } from "@/lib/game-logic";
import { roleName, type AdminRole, type AdminState, type Team } from "@/lib/types";
import { ConfirmDialog } from "./ConfirmDialog";
import { CollapsibleSection } from "./common";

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
  const [setup, setSetup] = useState<Setup>(data.setup);
  const [editing, setEditing] = useState<string | null>(null);
  const [confirmDel, setConfirmDel] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);
  const [shots, setShots] = useState(data.sniperShots);
  const [openSec, setOpenSec] = useState<Record<string, boolean>>({});
  const secOpen = (k: string) => openSec[k] ?? false;
  const setSec = (k: string, v: boolean) => setOpenSec((o) => ({ ...o, [k]: v }));

  const counts = useMemo(() => deriveCounts(setup, draft), [setup, draft]);
  const shown = useMemo(() => draft.map((r) => (counts && r.key in counts ? { ...r, count: counts[r.key] } : r)), [draft, counts]);
  const total = shown.reduce((s2, r) => s2 + (r.key === "citizen" ? 0 : r.count), 0);
  const citizens = Math.max(0, players - total);
  const complete = draft.every((r) => r.nameEn.trim() && r.nameAr.trim() && r.descriptionEn.trim() && r.descriptionAr.trim());
  const byKey = (k: string) => shown.find((r) => r.key === k);
  const customMafia = shown.filter((r) => r.group === "mafia_special" || (r.key.startsWith("new") && r.team === "mafia"));
  const customCards = shown.filter((r) => (r.group === "special" || r.key.startsWith("new")) && !["detective", "doctor", "sniper", "bomber"].includes(r.key) && r.team === "citizens");
  const cardKeys = ["detective", "doctor", "sniper", "bomber"] as const;
  const onCards = cardKeys.filter((k) => setup.cards[k]);
  const specialCount = onCards.reduce((n, k) => n + (byKey(k)?.count ?? 0), 0) + customCards.reduce((n, r) => n + r.count, 0);
  const incompleteRole = draft.find((r) => !r.nameEn.trim() || !r.nameAr.trim() || !r.descriptionEn.trim() || !r.descriptionAr.trim());

  const changeSetup = (p: Partial<Setup>) => {
    setSaved(false);
    setSetup((s2) => ({ ...s2, ...p }));
  };
  const patch = (k: string, p: Partial<Draft>) => {
    setSaved(false);
    setDraft((d) => d.map((r) => (r._k === k ? { ...r, ...p } : r)));
  };
  const suggest = () => {
    setSaved(false);
    setSetup((s2) => ({ ...suggestSetup(players), doctorBlocksSniper: s2.doctorBlocksSniper }));
  };
  const addCustom = (team: Team) => {
    const k = `new${++tmp}`;
    setSaved(false);
    setDraft((d) => [
      ...d,
      {
        _k: k, key: k, group: team === "mafia" ? "mafia_special" : "special", nameEn: "", nameAr: "", descriptionEn: "", descriptionAr: "", team,
        emoji: team === "mafia" ? "🕶️" : "⭐", color: SWATCHES[team === "mafia" ? 0 : 4], count: 0, wakesAtNight: false, nightOrder: null,
      },
    ]);
    if (team === "mafia") setSetup((s2) => ({ ...s2, specialMafia: true }));
    setEditing(k);
  };

  const save = async () => {
    // T2: the first error auto-expands its section on save.
    if (!counts) setSec("mafia", true);
    else if (incompleteRole) setSec(incompleteRole.team === "mafia" ? "mafia" : "special", true);
    setBusy(true);
    setError(null);
    try {
      const rolesBody = shown.map((r) => ({
        id: r.id, nameEn: r.nameEn.trim(), nameAr: r.nameAr.trim(), descriptionEn: r.descriptionEn.trim(), descriptionAr: r.descriptionAr.trim(),
        team: r.team, emoji: r.emoji.trim(), color: r.color, count: r.key === "citizen" ? 0 : r.count, wakesAtNight: r.wakesAtNight, nightOrder: r.wakesAtNight ? (r.nightOrder ?? 9) : null,
      }));
      await apiFetch(`/api/games/${code}/admin/roles`, { method: "PUT", token, body: { roles: rolesBody, sniperShots: shots } });
      if (!locked) await apiFetch(`/api/games/${code}/setup`, { method: "PUT", token, body: { ...setup, sniperShots: shots } });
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
      localStorage.setItem(rolePresetKey, JSON.stringify({ v: 2, setup, shots, custom: draft.filter((r) => r.key.startsWith("custom_") || r.key.startsWith("new")).map(({ _k, id, ...r }) => (void _k, void id, r)) }));
      flash(t("presetSaved"));
    } catch {
      flash(t("presetFailed"));
    }
  };
  const loadPreset = () => {
    try {
      const raw = localStorage.getItem(rolePresetKey);
      const preset = raw ? (JSON.parse(raw) as { v?: number; setup?: Setup; shots?: number; custom?: Omit<Draft, "_k" | "id">[] }) : null;
      if (!preset || preset.v !== 2 || !preset.setup) {
        flash(t("presetNone"));
        return;
      }
      setSaved(false);
      setSetup(preset.setup);
      if (preset.shots) setShots(preset.shots);
      setDraft((d) => [
        ...d.filter((r) => !r.key.startsWith("custom_") && !r.key.startsWith("new")),
        ...(preset.custom ?? []).map((p) => ({ ...p, _k: `new${++tmp}`, key: `new${tmp}` }) as Draft),
      ].slice(0, MAX_ROLES));
      flash(t("presetLoaded"));
    } catch {
      flash(t("presetNone"));
    }
  };

  const delTarget = draft.find((r) => r._k === confirmDel);
  const nameOf = (r: Draft) => (r.nameEn || r.nameAr ? roleName(r, locale) || r.nameEn || r.nameAr : t("newRole"));

  const Stepper = ({ value, onMinus, onPlus, label }: { value: number; onMinus: () => void; onPlus: () => void; label: string }) => (
    <div className="flex items-center gap-1" role="group" aria-label={label}>
      <button type="button" className="btn btn-ghost min-h-12 w-12 px-0 text-xl" aria-label={t("minus")} onClick={onMinus}>−</button>
      <span className="w-8 text-center text-xl font-black" aria-live="polite">{value}</span>
      <button type="button" className="btn btn-ghost min-h-12 w-12 px-0 text-xl" aria-label={t("plus")} onClick={onPlus}>+</button>
    </div>
  );
  const Toggle = ({ checked, onChange, label, disabled }: { checked: boolean; onChange: (v: boolean) => void; label: string; disabled?: boolean }) => (
    <label className="flex min-h-12 items-center gap-3">
      <input type="checkbox" className="h-6 w-6" checked={checked} disabled={disabled || locked} onChange={(e) => onChange(e.target.checked)} />
      <span>{label}</span>
    </label>
  );
  const editor = (r: Draft, removable: boolean, stepper: boolean) => {
    const open = editing === r._k;
    return (
      <li key={r._k} className="panel" style={{ borderInlineStartColor: r.color, borderInlineStartWidth: 6 }}>
        <div className="flex items-center gap-3">
          <span className="text-3xl" aria-hidden>{r.emoji}</span>
          <div className="min-w-0 flex-1">
            <p className="truncate font-bold">{nameOf(r)}</p>
            <p className="text-xs text-muted">{tc(`team.${r.team}`)}</p>
          </div>
          {!locked && stepper && (
            <Stepper value={r.count} label={t("countLabel", { name: nameOf(r) })} onMinus={() => patch(r._k, { count: Math.max(0, r.count - 1) })} onPlus={() => patch(r._k, { count: Math.min(30, r.count + 1) })} />
          )}
        </div>
        <div className="mt-2 flex gap-2">
          <button type="button" className="btn btn-ghost min-h-12 flex-1 text-sm" aria-expanded={open} onClick={() => setEditing(open ? null : r._k)}>{tc("edit")}</button>
          {!locked && removable && (
            <button type="button" className="btn btn-ghost min-h-12 text-sm text-red-300" onClick={() => setConfirmDel(r._k)}>{tc("delete")}</button>
          )}
        </div>
        {open && (
          <div className="mt-3 space-y-3">
            <Text label={t("nameEn")} value={r.nameEn} max={32} onChange={(v) => patch(r._k, { nameEn: v })} dir="ltr" />
            <Text label={t("nameAr")} value={r.nameAr} max={32} onChange={(v) => patch(r._k, { nameAr: v })} dir="rtl" />
            <Text label={t("descEn")} value={r.descriptionEn} max={280} area onChange={(v) => patch(r._k, { descriptionEn: v })} dir="ltr" />
            <Text label={t("descAr")} value={r.descriptionAr} max={280} area onChange={(v) => patch(r._k, { descriptionAr: v })} dir="rtl" />
            {!locked && removable && (
              <>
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
  };

  return (
    <div className="fixed inset-0 z-40 overflow-y-auto bg-ink" role="dialog" aria-modal="true" aria-label={t("title")}>
      <div className="mx-auto max-w-md space-y-4 p-4 pb-32">
        <div className="flex items-center justify-between">
          <h2 className="text-2xl font-black">{t("title")}</h2>
          <button type="button" className="btn btn-ghost" onClick={onClose}>{tc("close")}</button>
        </div>

        <div className={`panel flex items-center justify-between ${total <= players ? "border-green-700" : "border-amber-600"}`} role="status">
          <span>{t("summaryBar", { deck: total, players })}</span>
          <span className={total <= players ? "text-green-300" : "text-amber-300"}>{total <= players ? t("match") : t("mismatch")}</span>
        </div>
        {locked && <p className="text-sm text-amber-300">{t("locked")}</p>}
        {!locked && (
          <div className="flex gap-2">
            <button type="button" className="btn btn-gold flex-1" onClick={suggest}>{t("suggest")}</button>
          </div>
        )}

        <CollapsibleSection id="roles-mafia" title={`🔪 ${t("sectionMafia")}`} summary={String(setup.mafiaCount)}
          badge={!counts ? <span className="rounded-full bg-red-900/70 px-2 py-0.5 text-xs text-red-100">{t("sectionError")}</span> : undefined}
          open={secOpen("mafia")} onToggle={(v) => setSec("mafia", v)}>
          <div className="panel space-y-1" aria-label={t("mafiaSize")}>
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">{t("mafiaCount")}</span>
              {!locked ? (
                <Stepper value={setup.mafiaCount} label={t("mafiaCount")} onMinus={() => changeSetup({ mafiaCount: Math.max(1, setup.mafiaCount - 1) })} onPlus={() => changeSetup({ mafiaCount: Math.min(30, setup.mafiaCount + 1) })} />
              ) : (
                <span className="text-xl font-black">{setup.mafiaCount}</span>
              )}
            </div>
            <p className="text-sm text-muted" role="status">
              {counts ? t("mafiaSummary", { boss: counts.boss ?? 0, silent: counts.silent_mafia ?? 0, plain: counts.mafia ?? 0 }) : <span className="text-amber-300">{t("mafiaTooLow")}</span>}
            </p>
          </div>
          <div className="space-y-1" aria-label={t("mafiaRoles")}>
          <div className="panel space-y-1">
            <Toggle checked={setup.boss} onChange={(v) => changeSetup({ boss: v })} label={t("bossToggle")} />
            <Toggle checked={setup.silent} onChange={(v) => changeSetup({ silent: v })} label={t("silentToggle")} />
            <Toggle checked={setup.specialMafia} onChange={(v) => changeSetup({ specialMafia: v })} label={t("specialMafiaToggle")} />
          </div>
          <ul className="space-y-3">
            {(["boss", "silent_mafia", "mafia"] as const).map((k) => {
              const r = byKey(k);
              return r ? editor(r, false, false) : null;
            })}
            {setup.specialMafia && customMafia.map((r) => editor(r, true, true))}
          </ul>
          {!locked && setup.specialMafia && (
            <button type="button" className="btn btn-ghost w-full" onClick={() => addCustom("mafia")} disabled={draft.length >= MAX_ROLES}>{t("addSpecialMafia")}</button>
          )}
          </div>
          <p className="text-xs text-muted" aria-label={t("succession")}>{t("plainMafiaNote")}</p>
        </CollapsibleSection>

        <CollapsibleSection id="roles-special" title={`🃏 ${t("sectionSpecial")}`} summary={t("chipsSummary", { on: onCards.length, total: cardKeys.length, cards: specialCount })}
          badge={incompleteRole && incompleteRole.team !== "mafia" ? <span className="rounded-full bg-red-900/70 px-2 py-0.5 text-xs text-red-100">{t("sectionError")}</span> : undefined}
          open={secOpen("special")} onToggle={(v) => setSec("special", v)}>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t("chipsLabel")}>
            {cardKeys.map((k) => {
              const r = byKey(k);
              if (!r) return null;
              const on = setup.cards[k];
              return (
                <button key={k} type="button" aria-pressed={on} disabled={locked}
                  onClick={() => changeSetup({ cards: { ...setup.cards, [k]: !on } })}
                  className={`min-h-12 rounded-full border-2 px-4 font-semibold ${on ? "border-gold bg-gold/15 text-gold-soft" : "border-line text-muted"}`}>
                  {r.emoji} {nameOf(r)}
                </button>
              );
            })}
          </div>
          <ul className="space-y-3">
            {cardKeys.map((k) => {
              const r = byKey(k);
              if (!r || !setup.cards[k]) return null;
              return (
                <div key={k} className="space-y-2">
                  {k === "sniper" && !locked && (
                    <div className="panel flex items-center justify-between gap-3" role="group" aria-label={t("sniperShotsLabel")}>
                      <span className="font-semibold">🎯 {t("sniperShots")}</span>
                      <Stepper value={shots} label={t("sniperShotsLabel")} onMinus={() => { setSaved(false); setShots((n) => Math.max(1, n - 1)); }} onPlus={() => { setSaved(false); setShots((n) => Math.min(5, n + 1)); }} />
                    </div>
                  )}
                  {editor(r, false, false)}
                </div>
              );
            })}
            {customCards.map((r) => editor(r, true, true))}
          </ul>
          {!locked && (
            <button type="button" className="btn btn-ghost w-full" onClick={() => addCustom("citizens")} disabled={draft.length >= MAX_ROLES}>{t("addCard")}</button>
          )}
        </CollapsibleSection>

        <CollapsibleSection id="roles-citizens" title={`🏠 ${t("sectionCitizens")}`} summary={String(citizens)}
          open={secOpen("citizens")} onToggle={(v) => setSec("citizens", v)}>
          <p className="panel text-center font-bold">👥 {t("citizensAuto", { count: citizens })}</p>
        </CollapsibleSection>

        {setup.cards.doctor && setup.cards.sniper ? (
          <div className="panel space-y-1" aria-label={t("rules")}>
            <h3 className="font-bold text-gold-soft">{t("rules")}</h3>
            {setup.cards.doctor && setup.cards.sniper && (
              <Toggle checked={setup.doctorBlocksSniper} onChange={(v) => changeSetup({ doctorBlocksSniper: v })} label={t("doctorBlocks")} />
            )}
          </div>
        ) : null}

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
        <button type="button" className="btn btn-gold mx-auto flex w-full max-w-md" disabled={busy || !complete || !counts} onClick={save}>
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
