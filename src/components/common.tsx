"use client";
import { useFormatter, useTranslations } from "next-intl";
import { useState, useSyncExternalStore } from "react";

function subscribeOnline(onChange: () => void) {
  window.addEventListener("online", onChange);
  window.addEventListener("offline", onChange);
  return () => {
    window.removeEventListener("online", onChange);
    window.removeEventListener("offline", onChange);
  };
}
const readOnline = () => navigator.onLine;
const readServerOnline = () => true;

export function useBrowserOnline() {
  return useSyncExternalStore(subscribeOnline, readOnline, readServerOnline);
}

export function ConnectionStatus({ failed, lastSuccessAt, refresh }: {
  failed: boolean;
  lastSuccessAt: number | null;
  refresh?: () => void;
}) {
  const t = useTranslations("common");
  const format = useFormatter();
  const online = useBrowserOnline();
  const state = !online ? "offline" : failed || !lastSuccessAt ? "reconnecting" : "live";
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-muted">
      <span role="status" data-testid="connection-status" data-status={state}
        className={`rounded-full border border-line px-3 py-1 font-semibold ${state === "live" ? "bg-panel" : "bg-amber-900/70 text-amber-100"}`}>
        {t(state === "offline" ? "offline" : state)}
      </span>
      {refresh && lastSuccessAt && (
        <span>{t("lastUpdated", { time: format.dateTime(lastSuccessAt, { hour: "numeric", minute: "2-digit", second: "2-digit" }) })}</span>
      )}
      {refresh && <button type="button" className="btn btn-ghost ms-auto px-3 text-sm" onClick={refresh} disabled={!online}>{t("refresh")}</button>}
    </div>
  );
}

/** Small verified sign shown after a name. One look for every screen; the label is read by screen readers. */
export function VerifiedBadge({ className = "h-4 w-4" }: { className?: string }) {
  const t = useTranslations("common");
  return (
    <svg
      role="img"
      aria-label={t("verified")}
      data-testid="verified-badge"
      viewBox="0 0 20 20"
      className={`inline-block shrink-0 align-[-0.15em] text-sky-400 ${className}`}
    >
      <title>{t("verified")}</title>
      <circle cx="10" cy="10" r="10" fill="currentColor" />
      <path d="M5.5 10.5l3 3 6-6.5" fill="none" stroke="#fff" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export function PlayerList({
  players,
  meCount,
  children,
}: {
  players: { id: string; name: string; verified?: boolean }[];
  meCount?: boolean;
  children?: (p: { id: string; name: string; verified?: boolean }) => React.ReactNode;
}) {
  const t = useTranslations("lobby");
  return (
    <section className="panel" aria-label={t("playerCount", { count: players.length })}>
      <h2 className="mb-2 font-bold">{meCount ? t("playerCount", { count: players.length }) : t("playerCount", { count: players.length })}</h2>
      <ul className="space-y-2" aria-live="polite">
        {players.length === 0 && <li className="text-muted">{t("emptyPlayers")}</li>}
        {players.map((p) => (
          <li key={p.id} className="flex min-h-12 items-center justify-between gap-2 rounded-xl bg-navy px-4">
            <span className="flex min-w-0 items-center gap-1.5">
              <span dir="auto" className="truncate font-semibold" style={{ unicodeBidi: "plaintext" }}>
                {p.name}
              </span>
              {p.verified && <VerifiedBadge />}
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
  defaultOpen = false,
  onToggle,
  children,
}: {
  id: string;
  title: string;
  summary?: string;
  badge?: React.ReactNode;
  open?: boolean;
  defaultOpen?: boolean;
  onToggle?: (open: boolean) => void;
  children: React.ReactNode;
}) {
  const [internal, setInternal] = useState(defaultOpen); // collapsed by default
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
