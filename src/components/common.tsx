"use client";
import { useTranslations } from "next-intl";
import { useState } from "react";

export function OfflineBanner() {
  const t = useTranslations("common");
  return (
    <div role="status" className="rounded-xl bg-amber-900/70 px-4 py-2 text-center text-sm text-amber-100">
      {t("offline")}
    </div>
  );
}

export function PlayerList({
  players,
  meCount,
  children,
}: {
  players: { id: string; name: string }[];
  meCount?: boolean;
  children?: (p: { id: string; name: string }) => React.ReactNode;
}) {
  const t = useTranslations("lobby");
  return (
    <section className="panel" aria-label={t("playerCount", { count: players.length })}>
      <h2 className="mb-2 font-bold">{meCount ? t("playerCount", { count: players.length }) : t("playerCount", { count: players.length })}</h2>
      <ul className="space-y-2" aria-live="polite">
        {players.length === 0 && <li className="text-muted">{t("emptyPlayers")}</li>}
        {players.map((p) => (
          <li key={p.id} className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-navy px-4">
            <span dir="auto" className="truncate font-semibold" style={{ unicodeBidi: "plaintext" }}>
              {p.name}
            </span>
            {children?.(p)}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function CollapsibleSection({
  id,
  title,
  summary,
  badge,
  open,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  summary?: string;
  badge?: React.ReactNode;
  open?: boolean;
  onToggle?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const [internal, setInternal] = useState(false); // collapsed by default
  const isOpen = open ?? internal;
  const toggle = () => {
    const next = !isOpen;
    setInternal(next);
    onToggle?.(next);
  };
  const headerId = `${id}-header`;
  const panelId = `${id}-panel`;
  return (
    <section className="panel" aria-labelledby={headerId}>
      <h3>
        <button
          type="button"
          id={headerId}
          aria-expanded={isOpen}
          aria-controls={panelId}
          aria-label={summary ? `${title}, ${summary}` : title}
          onClick={toggle}
          className="flex min-h-12 w-full items-center gap-2 text-start"
        >
          <span aria-hidden className={`inline-block transition-transform motion-reduce:transition-none ${isOpen ? "rotate-90" : "rtl:-scale-x-100"}`}>
            ▸
          </span>
          <span className="min-w-0 flex-1 text-start font-bold leading-snug">{title}</span>
          {badge}
          {summary ? (
            <span aria-hidden className="shrink-0 text-xs font-normal text-muted">
              {summary}
            </span>
          ) : null}
        </button>
      </h3>
      <div id={panelId} role="region" aria-labelledby={headerId} hidden={!isOpen}>
        <div className="mt-2">{children}</div>
      </div>
    </section>
  );
}
