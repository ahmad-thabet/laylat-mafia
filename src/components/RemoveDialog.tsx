"use client";
import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { REMOVAL_REASONS, type RemovalReason } from "@/lib/removal";

/** Storyteller removes a player for a rule violation: pick a reason, then confirm (v0.14). */
export function RemoveDialog({
  name,
  onConfirm,
  onCancel,
}: {
  name: string;
  onConfirm: (reason: RemovalReason, note: string) => void;
  onCancel: () => void;
}) {
  const t = useTranslations("removal");
  const tc = useTranslations("common");
  const [reason, setReason] = useState<RemovalReason | null>(null);
  const [note, setNote] = useState("");
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => {
    first.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  const needNote = reason === "other";
  const ready = reason !== null && (!needNote || note.trim().length > 0);
  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={t("title", { name })}>
      <div className="panel mx-auto my-6 w-full max-w-sm space-y-3 bg-navy">
        <p className="text-lg font-bold leading-relaxed" dir="auto">{t("title", { name })}</p>
        <fieldset className="space-y-1">
          <legend className="mb-1 text-sm text-muted">{t("reasonLabel")}</legend>
          {REMOVAL_REASONS.map((r, i) => (
            <label key={r} className="flex min-h-11 items-center gap-3 rounded-lg px-2">
              <input ref={i === 0 ? first : undefined} type="radio" name="removal-reason" checked={reason === r} onChange={() => setReason(r)} />
              <span>{t(`reason_${r}`)}</span>
            </label>
          ))}
        </fieldset>
        {reason && (
          <label className="block">
            <span className="mb-1 block text-sm text-muted">{needNote ? t("noteRequired") : t("noteOptional")}</span>
            <textarea className="field" dir="auto" rows={2} maxLength={200} value={note} onChange={(e) => setNote(e.target.value)} />
          </label>
        )}
        <div className="flex gap-3">
          <button type="button" className="btn btn-ghost flex-1" onClick={onCancel}>{tc("cancel")}</button>
          <button type="button" className="btn btn-danger flex-1" disabled={!ready} onClick={() => reason && onConfirm(reason, note.trim())}>
            {t("confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
