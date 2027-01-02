"use client";
import { useEffect, useMemo, useState } from "react";
import QRCode from "qrcode";
import { useLocale, useTranslations } from "next-intl";

/** Renders the QR matrix as SVG rects (no innerHTML). */
export function QRSvg({ text, label = "QR code" }: { text: string; label?: string }) {
  const modules = useMemo(() => {
    const qr = QRCode.create(text, { errorCorrectionLevel: "M" });
    return { size: qr.modules.size, data: qr.modules.data as unknown as ArrayLike<number> };
  }, [text]);
  const cells: string[] = [];
  for (let y = 0; y < modules.size; y++) {
    for (let x = 0; x < modules.size; x++) {
      if (modules.data[y * modules.size + x]) cells.push(`M${x + 2} ${y + 2}h1v1h-1z`);
    }
  }
  const total = modules.size + 4;
  return (
    <svg viewBox={`0 0 ${total} ${total}`} className="h-full w-full" shapeRendering="crispEdges" role="img" aria-label={label}>
      <rect width={total} height={total} fill="#fff" />
      <path d={cells.join("")} fill="#070b16" />
    </svg>
  );
}

export function QRPanel({ code, bare }: { code: string; bare?: boolean }) {
  const t = useTranslations("lobby");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [base, setBase] = useState(process.env.NEXT_PUBLIC_APP_URL ?? "");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!base) setBase(window.location.origin);
  }, [base]);
  const url = base ? `${base.replace(/\/$/, "")}/${locale}/g/${code}` : "";
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* clipboard blocked */
    }
  }

  const body = (
    <>
      {!bare && <h2 className="mb-3 text-sm font-semibold uppercase tracking-wide text-muted">{t("qrTitle")}</h2>}
      <div className="mx-auto aspect-square w-60 overflow-hidden rounded-2xl bg-white p-1">{url && <QRSvg text={url} />}</div>
      <div className="mt-4 flex gap-3">
        <button type="button" className="btn btn-ghost flex-1" onClick={copy}>
          {copied ? tc("copied") : t("copyLink")}
        </button>
        {canShare && (
          <button type="button" className="btn btn-gold flex-1" onClick={() => navigator.share({ url, title: code }).catch(() => {})}>
            {t("shareLink")}
          </button>
        )}
      </div>
    </>
  );
  if (bare) return <div className="pt-2 text-center">{body}</div>;
  return (
    <section className="panel text-center" aria-label={t("qrTitle")}>
      {body}
    </section>
  );
}

export function CodeBig({ code, label }: { code: string; label: string }) {
  return (
    <div className="text-center">
      <p className="text-sm uppercase tracking-widest text-muted">{label}</p>
      <p dir="ltr" className="text-7xl font-black tracking-[0.2em] text-gold-soft" style={{ unicodeBidi: "plaintext" }}>
        {code}
      </p>
    </div>
  );
}
