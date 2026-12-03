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
  useEffect(() => {
    ref.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onCancel();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onCancel]);
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={message}>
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
