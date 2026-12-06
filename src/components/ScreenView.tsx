"use client";
import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { ScreenState } from "@/lib/types";
import { VerifiedBadge } from "./common";

const POLL_MS = 3000;
const OVERLAY_MS = 15000;

export function ScreenEntry() {
  const t = useTranslations("screen");
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-black text-gold-soft">{t("enterTitle")}</h1>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (code.length === 6) router.push(`/screen/${code}`);
        }}
      >
        <label className="block space-y-1">
          <span>{t("enterLabel")}</span>
          <input
            dir="ltr"
            className="w-full rounded-xl border border-line bg-navy px-3 py-3 text-center text-3xl font-black uppercase tracking-[0.2em]"
            value={code}
            maxLength={6}
            autoCapitalize="characters"
            onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ""))}
          />
        </label>
        <button type="submit" className="btn btn-gold w-full" disabled={code.length !== 6}>{t("enterGo")}</button>
      </form>
    </main>
  );
}

/** Public TV screen: polls every ~3s with ETag/304. No controls. */
export function ScreenView({ code }: { code: string }) {
  const t = useTranslations("screen");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [state, setState] = useState<ScreenState | null>(null);
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);
  const etag = useRef<string | null>(null);
  const [overlayKey, setOverlayKey] = useState<string | null>(null);
  const seen = useRef<string | null>(null);

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await fetch(`/api/screen/${code}`, {
          cache: "no-store",
          headers: etag.current ? { "If-None-Match": etag.current } : {},
        });
        if (stop) return;
        if (res.status === 404) setMissing(true);
        else if (res.status === 200) {
          etag.current = res.headers.get("etag");
          setState((await res.json()) as ScreenState);
          setMissing(false);
        }
        setOffline(res.status >= 500);
      } catch {
        if (!stop) setOffline(true);
      }
      if (!stop) timer = setTimeout(tick, POLL_MS);
    };
    void tick();
    return () => {
      stop = true;
      clearTimeout(timer);
    };
  }, [code]);

  useEffect(() => {
    if (!state?.result) return;
    const key = `${state.round}:${state.result.deaths.join(",")}:${state.result.silenced.join(",")}`;
    if (seen.current === key) return;
    seen.current = key;
    setOverlayKey(key);
    const id = setTimeout(() => setOverlayKey((k) => (k === key ? null : k)), OVERLAY_MS);
    return () => clearTimeout(id);
  }, [state]);

  if (missing) {
    return (
      <main className="grid min-h-dvh place-items-center p-10 text-center">
        <p className="text-4xl font-bold" role="alert">{t("notFound")}</p>
      </main>
    );
  }
  if (!state) return <main className="grid min-h-dvh place-items-center text-3xl text-muted">{tc("loading")}</main>;

  const winText = state.end?.winner === "mafia" ? t("winMafia") : state.end?.winner === "citizens" ? t("winCitizens") : t("winNone");
  const tile = "grid place-items-center rounded-2xl border border-line bg-panel px-6 py-5 text-center text-4xl font-bold leading-snug break-words";

  return (
    <main className="min-h-dvh p-10" data-testid="tv">
      {offline && <p className="fixed end-6 top-4 rounded-full bg-red-900/80 px-4 py-1 text-lg">{t("offline")}</p>}
      {state.end ? (
        <div data-testid="tv-end" className="space-y-8">
          <h1 className="text-center text-8xl font-black text-gold-soft">{winText}</h1>
          <h2 className="text-center text-4xl font-bold text-muted">{t("rolesTitle")}</h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(22rem,1fr))] gap-5">
            {state.end.roles.map((r) => (
              <li key={r.name} className={`${tile} ${r.team === "mafia" ? "border-blood/60 bg-blood/20" : ""} ${r.alive ? "" : "opacity-60"}`}>
                <span className="block text-6xl" aria-hidden>{r.emoji}</span>
                <span dir="auto" className="block">{r.name}</span>
                <span className="block text-2xl text-muted">{locale === "ar" ? r.nameAr : r.nameEn}</span>
                {!r.alive && (
                  <span className="block text-2xl font-bold">
                    <span aria-hidden>✝ </span>
                    {tc("dead")}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </div>
      ) : state.status === "lobby" ? (
        <div className="space-y-8">
          <h1 className="text-center text-6xl font-black text-gold-soft">{t("waiting")}</h1>
          <h2 className="text-center text-3xl text-muted">{t("lobbyPlayers")}: {state.alive.length}</h2>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-5" data-testid="tv-alive">
            {state.alive.map((p) => (<li key={p.name} dir="auto" className={tile}>{p.name}{p.verified && <> <VerifiedBadge className="h-[0.8em] w-[0.8em]" /></>}</li>))}
          </ul>
        </div>
      ) : (
        <div className="space-y-8">
          <header className="flex items-end justify-between">
            <h1 className="text-7xl font-black text-gold-soft">{t("round", { n: state.round })}</h1>
            <p className="text-5xl font-bold text-muted">{t("aliveCount", { n: state.alive.length })}</p>
          </header>
          <ul className="grid grid-cols-[repeat(auto-fill,minmax(18rem,1fr))] gap-5" data-testid="tv-alive">
            {state.alive.map((p) => (<li key={p.name} dir="auto" className={tile}>{p.name}{p.verified && <> <VerifiedBadge className="h-[0.8em] w-[0.8em]" /></>}</li>))}
          </ul>
        </div>
      )}
      {overlayKey && state.result && !state.end && (
        <div data-testid="tv-result" className="fixed inset-0 z-50 grid place-items-center bg-ink/95 p-16 text-center">
          <div className="space-y-10">
            <h2 className="text-6xl font-black text-gold-soft">{t("resultTitle")}</h2>
            <div className="space-y-4">
              <p className="text-4xl text-muted">{t("outTonight")}</p>
              {state.result.deaths.length === 0 ? (
                <p className="text-7xl font-black">{t("nobodyOut")}</p>
              ) : (
                state.result.deaths.map((n) => (<p key={n} dir="auto" className="text-8xl font-black">☠️ {n}</p>))
              )}
            </div>
            {state.result.silenced.length > 0 && (
              <div className="space-y-3">
                <p className="text-4xl text-muted">{t("silencedToday")}</p>
                {state.result.silenced.map((n) => (<p key={n} dir="auto" className="text-6xl font-bold">🤐 {n}</p>))}
              </div>
            )}
          </div>
        </div>
      )}
    </main>
  );
}
