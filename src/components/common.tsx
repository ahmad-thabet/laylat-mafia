"use client";
import { useTranslations } from "next-intl";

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
