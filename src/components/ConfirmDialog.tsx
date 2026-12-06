"use client";
import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";

export function ConfirmDialog({
  message,
  danger,
  onConfirm,
  onCancel,
}: {
  message: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const t = useTranslations("common");
  const ref = useRef<HTMLButtonElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return onCancel();
      if (e.key !== "Tab") return;
      // Keep focus inside the dialog: cycle through its focusable controls.
      const root = dialogRef.current;
      if (!root) return;
      const items = Array.from(
        root.querySelectorAll<HTMLElement>('button, [href], input, select, textarea, [tabindex]:not([tabindex="-1"])')
      ).filter((el) => !el.hasAttribute("disabled"));
      if (items.length === 0) return;
      const first = items[0];
      const last = items[items.length - 1];
      const active = document.activeElement;
      if (e.shiftKey ? active === first || !root.contains(active) : active === last || !root.contains(active)) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div ref={dialogRef} className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={message}>
      <div className="panel w-full max-w-sm bg-navy">
        <p className="mb-4 text-lg leading-relaxed">{message}</p>
        <div className="flex gap-3">
          <button ref={ref} type="button" className="btn btn-ghost flex-1" onClick={onCancel}>
            {t("cancel")}
          </button>
          <button type="button" className={`btn flex-1 ${danger ? "btn-danger" : "btn-gold"}`} onClick={onConfirm}>
            {t("confirm")}
          </button>
        </div>
      </div>
    </div>
  );
}
