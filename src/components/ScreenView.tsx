"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import type { ScreenState } from "@/lib/types";
import { isValidScreenCode, normalizeScreenCode, SCREEN_CODE_LENGTH } from "@/lib/game-logic";
import { pollFetch } from "@/lib/client";
import { ConnectionStatus, VerifiedBadge } from "./common";
import { QRSvg } from "./QRPanel";

const POLL_MS = 3000;
const OVERLAY_MS = 15000;
const NIGHT_MS = 6000;
const DAWN_MS = 3000;
const HEARTBEAT_MS = 3200;
type SoundName = "night" | "dawn" | "heartbeat" | "reveal" | "safe" | "win";

/** Reuse the audio element that was enabled by the tap, including after style changes. */
function useTvSounds(style: "calm" | "fun") {
  const audio = useRef<HTMLAudioElement | null>(null);
  const op = useRef(0);
  const [unlocked, setUnlocked] = useState(false);
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(0.8);
  const stateRef = useRef({ unlocked, muted, volume, style });
  stateRef.current = { unlocked, muted, volume, style };

  const unlock = useCallback(async () => {
    const gesture = ++op.current;
    const a = audio.current ?? (audio.current = new Audio());
    a.src = "/sounds/heartbeat.wav";
    a.muted = true;
    try {
      await a.play();
      if (gesture !== op.current) return;
      a.pause();
      a.currentTime = 0;
      a.muted = stateRef.current.muted;
      setUnlocked(true);
    } catch {
      if (gesture === op.current) setUnlocked(false);
    }
  }, []);

  const play = useCallback((name: SoundName) => {
    const { unlocked: enabled, muted: silent, volume: level, style: soundStyle } = stateRef.current;
    const a = audio.current;
    if (!a || !enabled || silent || document.hidden) return;
    const request = ++op.current;
    const src = name === "heartbeat" ? "/sounds/heartbeat.wav" : `/sounds/${soundStyle}/${name}.wav`;
    if (!a.src.endsWith(src)) a.src = src;
    else a.currentTime = 0;
    a.volume = level;
    void a.play().catch(() => {
      if (request === op.current) setUnlocked(false);
    });
  }, []);

  useEffect(() => {
    if (audio.current) {
      audio.current.muted = muted;
      audio.current.volume = volume;
    }
  }, [muted, volume]);
  useEffect(() => () => { op.current++; audio.current?.pause(); }, []);
  return { unlocked, unlock, play, muted, setMuted, volume, setVolume };
}

const useReducedMotion = () =>
  useMemo(
    () => () => (typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches) || false,
    [],
  );

/** Deterministic pseudo-random in [0,1) from an index, so server and client markup agree. */
const prand = (i: number, salt: number) => {
  const x = Math.sin(i * 127.1 + salt * 311.7) * 43758.5453;
  return x - Math.floor(x);
};

function Stars() {
  return (
    <>
      {Array.from({ length: 26 }, (_, i) => (
        <span
          key={i}
          className="scene-star"
          style={{
            insetInlineStart: `${prand(i, 1) * 96 + 2}%`,
            top: `${prand(i, 2) * 70 + 2}%`,
            animationDelay: `${prand(i, 3) * 1.8}s`,
            opacity: 0.4 + prand(i, 4) * 0.6,
          }}
        />
      ))}
    </>
  );
}

function Confetti() {
  const colors = ["#f5c04a", "#d4af37", "#e2e8f0", "#b91c1c", "#f59e0b"];
  return (
    <div aria-hidden className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
      {Array.from({ length: 48 }, (_, i) => (
        <span
          key={i}
          className="confetti"
          style={{
            insetInlineStart: `${prand(i, 5) * 100}%`,
            background: colors[i % colors.length],
            animationDuration: `${5 + prand(i, 6) * 5}s`,
            animationDelay: `${prand(i, 7) * 6}s`,
            width: `${0.6 + prand(i, 8) * 0.6}rem`,
          }}
        />
      ))}
    </div>
  );
}

export function ScreenEntry() {
  const t = useTranslations("screen");
  const router = useRouter();
  const [code, setCode] = useState("");
  const [legacy, setLegacy] = useState(false);
  const valid = isValidScreenCode(code) && (legacy || code.length === SCREEN_CODE_LENGTH);
  const inputModeLabel = t(legacy ? "useNumeric" : "useLegacy");
  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 p-6">
      <h1 className="text-3xl font-black text-gold-soft">{t("enterTitle")}</h1>
      <form
        className="space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (valid) router.push(`/screen/${code}`);
        }}
      >
        <label className="block space-y-1">
          <span>{t("enterLabel")}</span>
          <input
            dir="ltr"
            className="w-full rounded-xl border border-line bg-navy px-3 py-3 text-center text-3xl font-black uppercase tracking-[0.2em]"
            value={code}
            inputMode={legacy ? "text" : "numeric"}
            autoCapitalize={legacy ? "characters" : "none"}
            autoComplete="off"
            spellCheck={false}
            onChange={(e) => setCode(normalizeScreenCode(e.target.value).replace(legacy ? /[^A-Z0-9]/g : /[^0-9]/g, "").slice(0, SCREEN_CODE_LENGTH))}
          />
        </label>
        <button type="submit" className="btn btn-gold w-full" disabled={!valid}>{t("enterGo")}</button>
        <button type="button" className="btn btn-ghost w-full" aria-label={inputModeLabel} onClick={() => { setLegacy(!legacy); setCode(""); }}>
          {inputModeLabel}
        </button>
      </form>
    </main>
  );
}

/** Public TV screen: polls every ~3s with ETag/304. No game controls. */
export function ScreenView({ code }: { code: string }) {
  const t = useTranslations("screen");
  const tc = useTranslations("common");
  const locale = useLocale();
  const [state, setState] = useState<ScreenState | null>(null);
  const [missing, setMissing] = useState(false);
  const [offline, setOffline] = useState(false);
  const [lastSuccessAt, setLastSuccessAt] = useState<number | null>(null);
  const etag = useRef<string | null>(null);
  const [overlayKey, setOverlayKey] = useState<string | null>(null);
  const seen = useRef<string | null>(null);
  const sawSnapshot = useRef(false);
  const style = state?.style ?? "calm";
  const sounds = useTvSounds(style);
  const isReduced = useReducedMotion();
  // v0.27: the join link for the QR. Built after mount so the origin is the real one.
  const [joinUrl, setJoinUrl] = useState("");
  useEffect(() => {
    if (!state?.joinCode) return;
    setJoinUrl(`${window.location.origin}/${locale}/g/${state.joinCode}`);
  }, [locale, state?.joinCode]);

  // Scene state: "night" overlay, or the dawn -> heartbeat sequence before a result.
  const [nightKey, setNightKey] = useState<string | null>(null);
  const [seqStep, setSeqStep] = useState<0 | 1 | 2>(0);
  const prevPhase = useRef<string | null>(null);
  const winPlayed = useRef<number | null>(null);
  const timers = useRef<ReturnType<typeof setTimeout>[]>([]);
  useEffect(() => () => timers.current.forEach(clearTimeout), []);
  const later = (ms: number, fn: () => void) => timers.current.push(setTimeout(fn, ms));

  useEffect(() => {
    let stop = false;
    let timer: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        const res = await pollFetch(`/api/screen/${encodeURIComponent(code)}`, {
          cache: "no-store",
          headers: etag.current ? { "If-None-Match": etag.current } : {},
        });
        if (stop) return;
        if (res.status === 404) setMissing(true);
        else if (res.status === 200) {
          const view = (await res.json()) as ScreenState;
          if (stop) return;
          etag.current = res.headers.get("etag");
          setState(view);
          setMissing(false);
        }
        const received = res.status === 200 || res.status === 304;
        setOffline(!received);
        if (received) setLastSuccessAt(Date.now());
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

  // Night falls: only on a phase change while watching, not when opening mid-night.
  useEffect(() => {
    if (!state) return;
    const ph = state.phase;
    const prev = prevPhase.current;
    prevPhase.current = ph;
    if (prev === null || prev === "night" || ph !== "night" || state.status !== "playing") return;
    const key = `${state.round}:night`;
    sounds.play("night");
    if (isReduced()) return;
    setNightKey(key);
    later(NIGHT_MS, () => setNightKey((k) => (k === key ? null : k)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.phase]);

  // Dawn -> heartbeat -> result sequence.
  useEffect(() => {
    if (!state) return;
    const initial = !sawSnapshot.current;
    sawSnapshot.current = true;
    if (!state.result) {
      seen.current = null;
      return;
    }
    const key = `${state.round}:${state.result.deaths.join(",")}:${state.result.silenced.join(",")}`;
    if (seen.current === key) return;
    seen.current = key;
    const hit: SoundName = state.result.deaths.length > 0 ? "reveal" : "safe";
    if (initial || isReduced()) {
      showResult(key, initial ? null : hit);
      return;
    }
    setSeqStep(1);
    sounds.play("dawn");
    later(DAWN_MS, () => {
      setSeqStep(2);
      sounds.play("heartbeat");
    });
    later(DAWN_MS + HEARTBEAT_MS, () => {
      setSeqStep(0);
      showResult(key, hit);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state]);

  const showResult = (key: string, hit: SoundName | null) => {
    if (hit) sounds.play(hit);
    setOverlayKey(key);
    later(OVERLAY_MS, () => setOverlayKey((k) => (k === key ? null : k)));
  };

  // Win fanfare, once per game.
  useEffect(() => {
    if (!state?.end || winPlayed.current === state.round) return;
    winPlayed.current = state.round;
    sounds.play("win");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state?.end]);

  if (missing) {
    return (
      <main className="grid min-h-dvh place-items-center p-10 text-center">
        <p className="text-4xl font-bold" role="alert">{t("notFound")}</p>
      </main>
    );
  }
  if (!state) return (
    <main className="grid min-h-dvh content-center justify-items-center gap-3 text-3xl text-muted">
      {tc("loading")}
      <ConnectionStatus failed={offline} lastSuccessAt={lastSuccessAt} />
    </main>
  );

  const winText = state.end?.winner === "mafia" ? t("winMafia") : state.end?.winner === "citizens" ? t("winCitizens") : t("winNone");
  const tile = "grid place-items-center rounded-2xl border border-line bg-panel px-6 py-5 text-center text-4xl font-bold leading-snug break-words";

  return (
    <main className={`relative min-h-dvh overflow-x-hidden p-4 sm:p-10 ${state.phase === "night" && !state.result && !state.end ? "tv-night-resting" : ""}`} data-testid="tv" data-public-phase={state.phase}>
      <div className="mb-4 flex justify-end"><ConnectionStatus failed={offline} lastSuccessAt={lastSuccessAt} /></div>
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
          {/* v0.27: QR and join code stay up until the game starts, so people can scan from across the room. */}
          <section
            data-testid="tv-join"
            aria-label={t("joinTitle")}
            className="mx-auto flex w-full max-w-6xl flex-col items-center justify-center gap-8 rounded-3xl border border-gold/40 bg-panel/80 p-6 sm:flex-row sm:gap-16 sm:p-10"
          >
            <div className="aspect-square w-56 shrink-0 overflow-hidden rounded-2xl bg-white p-2 sm:w-80 lg:w-96">
              {joinUrl ? <QRSvg text={joinUrl} label={t("joinQrLabel")} /> : null}
            </div>
            <div className="text-center sm:text-start">
              <p className="text-3xl font-bold text-gold-soft">{t("joinTitle")}</p>
              <p className="mt-4 text-2xl uppercase tracking-widest text-muted">{t("joinCodeLabel")}</p>
              <p dir="ltr" className="text-8xl font-black tracking-[0.2em] text-gold-soft" style={{ unicodeBidi: "plaintext" }}>
                {state.joinCode}
              </p>
              <p className="mt-4 max-w-md text-2xl text-muted">{t("joinHint")}</p>
            </div>
          </section>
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

      {/* v0.24 scenes */}
      {nightKey && (
        <div data-testid="tv-scene-night" className="scene-night fixed inset-0 z-40 grid place-items-center overflow-hidden">
          <Stars />
          <div className="scene-moon" aria-hidden />
          <h2 className="scene-caption">{t("sceneNight")}</h2>
        </div>
      )}
      {seqStep === 1 && (
        <div data-testid="tv-scene-dawn" className="scene-dawn fixed inset-0 z-40 grid place-items-center overflow-hidden">
          <div className="scene-sun" aria-hidden />
          <h2 className="scene-caption">{t("sceneDawn")}</h2>
        </div>
      )}
      {seqStep === 2 && (
        <div data-testid="tv-scene-heartbeat" className="fixed inset-0 z-40 grid place-items-center bg-black">
          <span className="scene-heart text-9xl" aria-hidden>❤️</span>
        </div>
      )}
      {state.end && <Confetti />}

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

      {/* Sound: browsers need one tap before audio can play. */}
      {!sounds.unlocked ? (
        <button
          type="button"
          data-testid="tv-sound-gate"
          onClick={sounds.unlock}
          className="fixed bottom-6 start-1/2 z-[60] -translate-x-1/2 rtl:translate-x-1/2 rounded-full border border-gold/60 bg-panel/95 px-6 py-3 text-2xl font-bold text-gold-soft shadow-lg"
        >
          🔊 {t("enableSound")}
        </button>
      ) : (
        <div className="fixed bottom-6 end-6 z-[60] flex items-center gap-3 rounded-full border border-line bg-panel/95 px-4 py-2 shadow-lg">
          <button
            type="button"
            data-testid="tv-mute"
            aria-label={sounds.muted ? t("soundOn") : t("soundOff")}
            aria-pressed={sounds.muted}
            onClick={() => sounds.setMuted(!sounds.muted)}
            className="text-2xl"
          >
            {sounds.muted ? "🔇" : "🔊"}
          </button>
          <input
            type="range"
            data-testid="tv-volume"
            aria-label={t("volume")}
            min={0}
            max={1}
            step={0.05}
            value={sounds.volume}
            onChange={(e) => sounds.setVolume(Number(e.target.value))}
            className="w-28 accent-gold"
            dir="ltr"
          />
        </div>
      )}
    </main>
  );
}
