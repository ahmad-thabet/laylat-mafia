"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { QRSvg } from "./QRPanel";
import type { AdminState } from "@/lib/types";

type Act = (path: string, body?: unknown, method?: string) => Promise<boolean>;
type Ask = (message: string, run: () => void, danger?: boolean) => void;

/** Storyteller: screen code, QR and link for the TV, plus regenerate. */
export function ScreenPanel({ data, act, ask }: { data: AdminState; act: Act; ask: Ask }) {
  const t = useTranslations("screen");
  const locale = useLocale();
  const [base, setBase] = useState(process.env.NEXT_PUBLIC_APP_URL ?? "");
  useEffect(() => {
    if (!base) setBase(window.location.origin);
  }, [base]);
  const code = data.screenCode;
  if (!code) {
    return (
      <section className="panel space-y-2" aria-label={t("panel")}>
        <h2 className="font-bold">📺 {t("panel")}</h2>
        <button type="button" className="btn btn-ghost w-full" onClick={() => void act("/screen/regenerate")}>{t("regenerate")}</button>
      </section>
    );
  }
  const url = base ? `${base.replace(/\/$/, "")}/${locale}/screen/${code}` : "";
  return (
    <details className="panel" data-testid="screen-panel">
      <summary className="min-h-12 cursor-pointer py-2 font-bold">📺 {t("panel")}</summary>
      <div className="space-y-3 text-center">
        <p className="text-sm text-muted">{t("panelHint")}</p>
        <p className="text-sm text-muted">{t("codeLabel")}</p>
        <p dir="ltr" data-testid="screen-code" className="text-4xl font-black tracking-[0.2em] text-gold-soft">{code}</p>
        <div className="mx-auto aspect-square w-44 overflow-hidden rounded-2xl bg-white p-1">{url && <QRSvg text={url} />}</div>
        {url && <a href={url} target="_blank" rel="noreferrer" className="btn btn-ghost w-full">{t("openLink")}</a>}
        <button type="button" className="btn btn-ghost w-full" onClick={() => ask(t("regenConfirm"), () => void act("/screen/regenerate"), false)}>
          {t("regenerate")}
        </button>
      </div>
    </details>
  );
}
