"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { ApiClientError, usePolled } from "@/lib/client";
import { useResultLabel } from "@/lib/use-error";
import { roleName, type MeState } from "@/lib/types";
import { PlayerCard } from "./PlayerCard";
import { CodeBig } from "./QRPanel";
import { VoteCard } from "./Voting";
import { ConnectionStatus, PlayerList, VerifiedBadge } from "./common";

export function PlayerView({ code, token, onInvalid }: { code: string; token: string; onInvalid: () => void }) {
  const t = useTranslations("card");
  const tl = useTranslations("lobby");
  const te = useTranslations("end");
  const tc = useTranslations("common");
  const result = useResultLabel();
  const locale = useLocale();
  const { data, error, mutate, lastSuccessAt } = usePolled<MeState>(`/api/games/${code}/me`, token);
  const [awake, setAwake] = useState(false);
  const [changed, setChanged] = useState<string | null>(null);
  const lastDuty = useRef<{ key: string; duty: string | null } | null>(null);
  const lock = useRef<WakeLockSentinel | null>(null);

  // Succession: when the duty changes inside the same round, show a banner with the new card.
  useEffect(() => {
    if (!data?.role) {
      lastDuty.current = null;
      return;
    }
    const key = `${data.round}:${data.dealtAt ?? ""}`;
    const prev = lastDuty.current;
    if (prev && prev.key === key && (prev.duty ?? null) !== (data.duty ?? null) && data.duty) {
      setChanged(data.role.key);
    }
    if (!prev || prev.key !== key) setChanged(null);
    lastDuty.current = { key, duty: data.duty ?? null };
  }, [data]);

  useEffect(() => {
    if (error instanceof ApiClientError && (error.status === 401 || error.code === "GAME_NOT_FOUND")) onInvalid();
  }, [error, onInvalid]);

  async function toggleAwake() {
    if (awake) {
      await lock.current?.release().catch(() => {});
      lock.current = null;
      setAwake(false);
      return;
    }
    try {
      lock.current = await navigator.wakeLock.request("screen");
      setAwake(true);
    } catch {
      /* unsupported or denied */
    }
  }
  // The lock is dropped when the tab hides; take it again when we return.
  useEffect(() => {
    const re = async () => {
      if (awake && document.visibilityState === "visible") {
        try {
          lock.current = await navigator.wakeLock.request("screen");
        } catch {
          /* ignore */
        }
      }
    };
    document.addEventListener("visibilitychange", re);
    return () => document.removeEventListener("visibilitychange", re);
  }, [awake]);

  if (!data) {
    return (
      <div className="space-y-3 py-6" aria-busy="true" aria-label={tc("loading")}>
        <div className="skeleton h-24" />
        <div className="skeleton h-64" />
        <ConnectionStatus failed={Boolean(error)} lastSuccessAt={lastSuccessAt} />
      </div>
    );
  }

  if (data.playerStatus === "kicked") {
    return (
      <div className="fixed inset-0 z-40 grid place-items-center bg-ink p-6 text-center">
        <div>
          <div className="text-6xl" aria-hidden>🚪</div>
          <h1 className="mt-4 text-3xl font-black text-red-300">{t("removedTitle")}</h1>
          <p className="mt-2 text-muted">{t("removedBody")}</p>
          <Link href="/" className="btn btn-ghost mt-6">{tc("home")}</Link>
        </div>
      </div>
    );
  }

  if (data.status === "ended") {
    return (
      <div className="space-y-4 py-10 text-center">
        <div className="text-6xl" aria-hidden>🎭</div>
        <h1 className="text-3xl font-black text-gold-soft">{te("title")}</h1>
        {data.lastWinner && <p className="text-lg">{te("lastWinner", { result: result(data.lastWinner) })}</p>}
        <Link href="/" className="btn btn-gold">{te("backHome")}</Link>
      </div>
    );
  }

  if (data.status === "lobby" || !data.role) {
    return (
      <div className="space-y-6 py-4">
        <ConnectionStatus failed={Boolean(error)} lastSuccessAt={lastSuccessAt} />
        <CodeBig code={data.code} label={tl("codeLabel")} />
        {data.round > 0 && data.lastWinner && (
          <p className="panel text-center font-semibold text-gold-soft">{t("resultLine", { result: result(data.lastWinner) })}</p>
        )}
        <p className="text-center text-muted">{tl("storyteller", { name: data.storytellerName })}{data.storytellerVerified && <> <VerifiedBadge /></>}</p>
        <PlayerList players={data.players} meCount />
        <p className="text-center text-muted" role="status">{data.round === 0 ? tl("waiting") : t("waitingRound")}</p>
      </div>
    );
  }

  const over = data.phase === "ended" && data.winner;
  return (
    <div className="space-y-5 py-4">
      <ConnectionStatus failed={Boolean(error)} lastSuccessAt={lastSuccessAt} />
      <div className="flex items-center justify-between">
        <span className={`rounded-full px-4 py-1 text-sm font-bold ${data.alive ? "bg-green-900/60 text-green-200" : "bg-red-900/60 text-red-200"}`}>
          {data.alive ? tc("alive") : tc("dead")}
        </span>
        <span className="text-sm text-muted">{tc("round")} {data.round}</span>
      </div>
      {over && (
        <div role="status" className="rounded-2xl border border-gold bg-gold/10 p-4 text-center text-xl font-black text-gold-soft">
          {result(data.winner)}
        </div>
      )}
      {!data.alive && !over && (
        <div role="status" className="rounded-2xl bg-red-900/50 p-3 text-center font-bold text-red-100">{t("eliminated")}</div>
      )}
      {data.silenced && !over && (
        <div role="status" className="rounded-2xl bg-amber-900/50 p-3 text-center font-bold text-amber-100">🤐 {t("silenced")}</div>
      )}
      {data.role?.key === "sniper" && data.shotsLeft !== undefined && data.alive && (
        <p className="text-center text-sm text-muted">🎯 {t("shotsLeft", { count: data.shotsLeft })}</p>
      )}
      {changed && data.duty && data.alive && (
        <div role="status" className="rounded-2xl border border-red-400 bg-red-900/40 p-3 text-center font-bold text-red-100">
          {t("roleChanged", { role: roleName(data.role, locale) })}
        </div>
      )}
      {data.duty && data.alive && (
        <p className="text-center text-sm text-muted">
          {data.duty === "kill" ? t("dutyKill") : data.duty === "silence" ? t("dutySilence") : t("dutyBoth")}
        </p>
      )}
      {data.voting?.enabled && !over && <VoteCard code={code} token={token} voting={data.voting} onChange={() => void mutate()} />}
      <PlayerCard role={data.role} alive={data.alive} dealKey={`${data.round}:${data.dealtAt ?? ""}`} />
      {"wakeLock" in navigator && (
        <button type="button" className="btn btn-ghost w-full" onClick={toggleAwake} aria-pressed={awake}>
          {awake ? t("keepAwakeOn") : t("keepAwake")}
        </button>
      )}
    </div>
  );
}
