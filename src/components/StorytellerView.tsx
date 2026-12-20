"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiFetch, ApiClientError, STALE_GAME_MS, usePolled } from "@/lib/client";
import { useErrorText, useResultLabel } from "@/lib/use-error";
import { MIN_PLAYERS_HARD, MIN_PLAYERS_RECOMMENDED } from "@/lib/game-logic";
import { roleName, type AdminPlayer, type AdminState, type RoleCard } from "@/lib/types";
import { ConfirmDialog } from "./ConfirmDialog";
import { RemoveDialog } from "./RemoveDialog";
import { CodeBig, QRPanel } from "./QRPanel";
import { VotingPanel, VotingSettings } from "./Voting";
import { ConnectionStatus, PlayerList, VerifiedBadge } from "./common";
import { RoleManager } from "./RoleManager";
import { ScreenPanel } from "./ScreenPanel";
import { NightPanel, WakeOrderEditor, wakeLabel } from "./NightPanel";

type Confirm = { message: string; danger?: boolean; run: () => void } | null;

export function StorytellerView({ code, token, onInvalid }: { code: string; token: string; onInvalid: () => void }) {
  const tc = useTranslations("common");
  const errText = useErrorText();
  const { data, error, mutate, lastSuccessAt } = usePolled<AdminState>(`/api/games/${code}/admin`, token);
  const [confirm, setConfirm] = useState<Confirm>(null);
  const [removing, setRemoving] = useState<{ id: string; name: string } | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const pollHealth = useRef({ lastSuccessAt, failed: Boolean(error) });
  pollHealth.current = { lastSuccessAt, failed: Boolean(error) };
  const refreshConnection = () => { void mutate().catch(() => {}); };

  useEffect(() => {
    if (error instanceof ApiClientError && (error.status === 401 || error.code === "GAME_NOT_FOUND")) onInvalid();
  }, [error, onInvalid]);

  const act = useCallback(
    async (path: string, body?: unknown, method = "POST") => {
      setActionError(null);
      const health = pollHealth.current;
      if (path === "/night/commit" && (!navigator.onLine || health.failed || !health.lastSuccessAt || Date.now() - health.lastSuccessAt > STALE_GAME_MS)) {
        setActionError(tc("staleCommit"));
        return false;
      }
      try {
        await apiFetch(path.startsWith("/") ? `/api/games/${code}${path}` : `/api/games/${code}/admin/${path}`, { method, token, body: body ?? {} });
        await mutate();
        return true;
      } catch (e) {
        setActionError(errText(e));
        return false;
      }
    },
    [code, token, mutate, errText, tc],
  );

  if (!data) {
    return (
      <div className="space-y-3 py-6" aria-busy="true" aria-label={tc("loading")}>
        <div className="skeleton h-24" />
        <div className="skeleton h-48" />
        <ConnectionStatus failed={Boolean(error)} lastSuccessAt={lastSuccessAt} refresh={refreshConnection} />
      </div>
    );
  }

  const ask = (message: string, run: () => void, danger = true) => setConfirm({ message, run, danger });

  return (
    <div className="space-y-5 py-3">
      <ConnectionStatus failed={Boolean(error)} lastSuccessAt={lastSuccessAt} refresh={refreshConnection} />
      {actionError && (
        <p role="alert" className="rounded-xl bg-red-900/60 px-4 py-2 text-red-100">
          {actionError}
        </p>
      )}
      {data.game.status === "ended" ? (
        <EndScreen data={data} />
      ) : data.game.status === "lobby" ? (
        <Lobby data={data} act={act} ask={ask} remove={setRemoving} token={token} code={code} refresh={() => void mutate()} />
      ) : (
        <Dashboard data={data} act={act} ask={ask} remove={setRemoving} />
      )}
      {removing && (
        <RemoveDialog
          name={removing.name}
          onCancel={() => setRemoving(null)}
          onConfirm={(reason, note) => {
            const id = removing.id;
            setRemoving(null);
            void act("kick", { playerId: id, reason, note: note || undefined });
          }}
        />
      )}
      {confirm && (
        <ConfirmDialog
          message={confirm.message}
          danger={confirm.danger}
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const run = confirm.run;
            setConfirm(null);
            run();
          }}
        />
      )}
    </div>
  );
}

function RemovalLog({ data }: { data: AdminState }) {
  const t = useTranslations("removal");
  if (!data.removals?.length) return null;
  return (
    <details className="panel space-y-2" data-testid="removal-log">
      <summary className="min-h-12 cursor-pointer py-2 font-bold">{t("logTitle")}</summary>
      <ul className="space-y-1 text-sm">
        {data.removals.map((r) => (
          <li key={r.id} dir="auto">
            <span className="font-semibold">{r.playerName}</span>: {t(`reason_${r.reason}` as "reason_other")}
            {r.note ? ` (${r.note})` : ""}
            <span className="text-muted"> · {t("round", { n: r.round })} · {new Date(r.at).toLocaleTimeString()}</span>
          </li>
        ))}
      </ul>
    </details>
  );
}

type Act = (path: string, body?: unknown, method?: string) => Promise<boolean>;
type Ask = (message: string, run: () => void, danger?: boolean) => void;

function Lobby({
  data,
  act,
  ask,
  remove,
  token,
  code,
  refresh,
}: {
  data: AdminState;
  act: Act;
  ask: Ask;
  remove: (p: { id: string; name: string }) => void;
  token: string;
  code: string;
  refresh: () => void;
}) {
  const t = useTranslations("lobby");
  const tc = useTranslations("common");
  const tr = useTranslations("roles");
  const tv = useTranslations("vote");
  const result = useResultLabel();
  const locale = useLocale();
  const [rolesOpen, setRolesOpen] = useState(false);
  const [starting, setStarting] = useState(false);
  const [qrOpen, setQrOpen] = useState(() => data.players.length === 0);
  const n = data.players.length;
  const last = data.rounds.filter((r) => r.ended).at(-1);

  const start = async () => {
    setStarting(true);
    await act("start");
    setStarting(false);
  };
  const onStart = () => {
    if (n < MIN_PLAYERS_RECOMMENDED) return ask(t("warnFewPlayers", { count: n }), start, false);
    if (data.deckTotal > n) return ask(t("warnDeck", { deck: data.deckTotal, count: n }), start, false);
    void start();
  };

  return (
    <>
      <CodeBig code={data.game.code} label={t("codeLabel")} />
      {last && (
        <p className="panel text-center font-semibold text-gold-soft">
          {tc("round")} {last.number}: {result(last.winner)}
        </p>
      )}
      <details className="panel" open={qrOpen} onToggle={(e) => setQrOpen(e.currentTarget.open)}>
        <summary className="flex min-h-12 cursor-pointer items-center justify-between gap-2 py-1 font-bold">
          {t("qrTitle")}
          <span dir="ltr" className="rounded-full bg-navy px-3 py-1 text-sm font-black tracking-[0.2em] text-gold-soft">{data.game.code}</span>
        </summary>
        <QRPanel code={data.game.code} bare />
      </details>
      <PlayerList players={data.players}>
        {(p) => (
          <button
            type="button"
            className="btn btn-ghost min-h-12 px-3 text-sm"
            onClick={() => remove({ id: p.id, name: p.name })}
          >
            {tc("kick")}
          </button>
        )}
      </PlayerList>
      <RemovalLog data={data} />
      <details className="panel" data-testid="voting-settings">
        <summary className="min-h-12 cursor-pointer py-2 font-bold">{tv("title")}</summary>
        <VotingSettings voting={data.voting} act={act} />
      </details>
      <section className="panel space-y-3">
        <div className="flex items-center justify-between gap-3">
          <p className="text-sm text-muted">{tr("deckVsPlayers", { deck: data.deckTotal, players: n })}</p>
          <span className={`text-sm font-bold ${data.deckTotal <= n ? "text-green-300" : "text-amber-300"}`}>
            {data.deckTotal <= n ? "✓" : "!"}
          </span>
        </div>
        <ul className="flex flex-wrap gap-2 text-sm">
          {data.roles
            .filter((r) => r.count > 0 && r.key !== "citizen")
            .map((r) => (
              <li key={r.id} className="rounded-full bg-navy px-3 py-1">
                {r.emoji} {roleName(r, locale)} × {r.count}
              </li>
            ))}
          <li className="rounded-full bg-navy px-3 py-1">👥 {tr("citizensAuto", { count: data.citizens })}</li>
        </ul>
        <button type="button" className="btn btn-ghost w-full" onClick={() => setRolesOpen(true)}>
          {t("manageRoles")}
        </button>
      </section>
      <ScreenPanel data={data} act={act} ask={ask} />
      <WakeOrderEditor data={data} act={act} />
      <p className="text-center text-sm text-muted">{n < MIN_PLAYERS_HARD ? t("needMore") : t("hint")}</p>
      <div className="sticky bottom-4 z-20">
        <button type="button" className="btn btn-gold w-full text-lg" disabled={n < MIN_PLAYERS_HARD || starting} onClick={onStart}>
          {starting ? t("starting") : t("startRound")}
        </button>
      </div>
      <button type="button" className="btn btn-danger w-full" onClick={() => ask(t("confirmEndGame"), () => void act("end-game"))}>
        {t("endGame")}
      </button>
      {rolesOpen && <RoleManager data={data} code={code} token={token} onClose={() => setRolesOpen(false)} onSaved={refresh} />}
    </>
  );
}

function scriptSteps(data: AdminState, phase: "night" | "day", t: ReturnType<typeof useTranslations>, locale: string, td: ReturnType<typeof useTranslations>) {
  if (phase === "day") return [t("dayAnnounce"), t("dayDiscuss"), t("dayVote"), t("dayDone")];
  const std = (k: string) => ["mafia", "detective", "doctor", "sniper"].includes(k);
  const steps = [t("everyoneClose")];
  for (const g of data.wakeGroups) {
    if (g.length === 1) {
      const k = g[0];
      const name = wakeLabel(data, k, td, locale);
      steps.push(std(k) ? t(`${k}Wake`) : t("wake", { role: name }));
      steps.push(std(k) ? t(`${k}Sleep`) : t("sleep", { role: name }));
    } else {
      const roles = g.map((k) => wakeLabel(data, k, td, locale)).join(", ");
      steps.push(t("groupWake", { roles }), t("groupSleep", { roles }));
    }
  }
  steps.push(t("everyoneOpen"));
  return steps;
}

function Dashboard({ data, act, ask, remove }: { data: AdminState; act: Act; ask: Ask; remove: (p: { id: string; name: string }) => void }) {
  const t = useTranslations("dash");
  const ts = useTranslations("script");
  const tc = useTranslations("common");
  const te = useTranslations("end");
  const tl = useTranslations("lobby");
  const result = useResultLabel();
  const locale = useLocale();
  const { phase, winner, round } = data.game;
  const [step, setStep] = useState(0);
  const [optimistic, setOptimistic] = useState<Record<string, boolean>>({});
  const [menu, setMenu] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [pick, setPick] = useState<null | { kind: "sniper" | "silence" | "bomber"; bomberId?: string }>(null);
  const [scriptOpen, setScriptOpen] = useState(true);
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"all" | "alive" | "dead">("all");

  useEffect(() => setStep(0), [phase, round]);

  const steps = useMemo(
    () => (phase === "night" || phase === "day" ? scriptSteps(data, phase, ts, locale, t) : []),
    [data, phase, ts, locale, t],
  );

  const toggleAlive = async (p: AdminPlayer, alive: boolean) => {
    if (!alive && p.role?.key === "bomber" && !winner) setPick({ kind: "bomber", bomberId: p.id });
    setOptimistic((o) => ({ ...o, [p.id]: alive }));
    await act("alive", { playerId: p.id, alive });
    setOptimistic((o) => {
      const { [p.id]: _drop, ...rest } = o;
      void _drop;
      return rest;
    });
  };

  const rows = [...data.players]
    .map((p) => ({ ...p, alive: optimistic[p.id] ?? p.alive }))
    .sort((a, b) => Number(b.alive) - Number(a.alive));
  const q = query.trim().toLowerCase();
  const filtered = rows.filter((p) => (tab === "all" || (tab === "alive") === p.alive) && (!q || p.name.toLowerCase().includes(q)));

  const copySummary = async () => {
    const lines = [`${data.game.code}`, ...data.rounds.filter((r) => r.ended).map((r) => `${tc("round")} ${r.number}: ${result(r.winner)}`)];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      /* blocked */
    }
  };

  const winText = winner === "citizens" ? t("winCitizens") : winner === "mafia" ? t("winMafia") : t("winNone");

  return (
    <>
      <div className="panel flex items-center justify-between gap-2">
        <div>
          <p className="text-lg font-black">{t("round", { n: round })}</p>
          <span
            className={`mt-1 inline-block rounded-full px-3 py-0.5 text-sm font-bold ${
              phase === "night" ? "bg-indigo-900 text-indigo-200" : phase === "day" ? "bg-amber-700/60 text-amber-100" : "bg-gold/20 text-gold-soft"
            }`}
          >
            {t(`phase.${phase}`)}
          </span>
        </div>
        <div className="flex gap-4 text-center">
          <div>
            <p className="text-2xl font-black text-red-300">{data.alive.mafia}</p>
            <p className="text-xs text-muted">{t("aliveMafia")}</p>
          </div>
          <div>
            <p className="text-2xl font-black text-green-300">{data.alive.others}</p>
            <p className="text-xs text-muted">{t("aliveOthers")}</p>
          </div>
        </div>
      </div>

      {winner && (
        <div role="status" className="rounded-2xl border-2 border-gold bg-gold/15 p-5 text-center text-2xl font-black text-gold-soft">
          {winText}
          <div className="mt-4 flex gap-3">
            <button type="button" className="btn btn-gold flex-1 text-base" onClick={() => void act("new-round")}>
              {t("newRound")}
            </button>
            <button type="button" className="btn btn-danger flex-1 text-base" onClick={() => ask(t("confirmEndGame"), () => void act("end-game"))}>
              {t("endGame")}
            </button>
          </div>
        </div>
      )}

      {!winner && (phase === "night" || phase === "day") && data.players.some((p) => p.role?.key === "sniper" || p.role?.key === "silent_mafia") && (
        <section className="panel space-y-2" aria-label={t("special")}>
          <h2 className="font-bold">{t("special")}</h2>
          <div className="flex gap-2">
            {data.players.some((p) => p.role?.key === "sniper") && (
              <button type="button" className="btn btn-ghost min-h-12 flex-1 text-sm" disabled={!data.players.some((p) => p.role?.key === "sniper" && p.alive && (p.shotsLeft ?? 0) > 0)} onClick={() => setPick({ kind: "sniper" })}>
                🎯 {t("sniperShoots")}
              </button>
            )}
            {data.players.some((p) => p.role?.key === "silent_mafia") && (
              <button type="button" className="btn btn-ghost min-h-12 flex-1 text-sm" onClick={() => setPick({ kind: "silence" })}>
                🤐 {t("silenceAction")}
              </button>
            )}
          </div>
        </section>
      )}

      {(phase === "night" || (!!winner && data.night?.state === "committed")) && <NightPanel data={data} act={act} ask={ask} />}
      {!winner && (phase === "night" || phase === "day") && <WakeOrderEditor data={data} act={act} />}
      <ScreenPanel data={data} act={act} ask={ask} />

      {!winner && steps.length > 0 && (
        <section className="panel" aria-label={t("script")}>
          <div className="mb-2 flex items-center justify-between gap-2">
            <h2 className="font-bold">
              <button type="button" aria-expanded={scriptOpen} onClick={() => setScriptOpen((o) => !o)} className="flex min-h-12 items-center gap-2 text-start font-bold">
                <span>{t("script")}</span>
                <span aria-hidden className="inline-block text-muted rtl:-scale-x-100">{scriptOpen ? "▾" : "▸"}</span>
              </button>
            </h2>
            <div className="flex items-center gap-3">
              <p className="text-sm text-muted" aria-live="polite">
                {t("stepOf", { step: Math.min(step + 1, steps.length), total: steps.length })}
              </p>
              <button type="button" className="btn btn-ghost min-h-12 px-3 text-sm" onClick={() => void act("phase", { phase: phase === "night" ? "day" : "night" })}>
                {phase === "night" ? t("toDay") : t("toNight")}
              </button>
            </div>
          </div>
          {scriptOpen && (
          <ol className="space-y-1.5">
            {steps.map((s, i) => (
              <li
                key={i}
                aria-current={i === step ? "step" : undefined}
                className={`rounded-lg px-3 py-2 text-sm leading-relaxed ${i === step ? "bg-gold/20 font-bold text-gold-soft" : i < step ? "text-muted line-through" : "text-muted"}`}
              >
                {s}
              </li>
            ))}
          </ol>
          )}
          <div className="sticky bottom-20 z-20 mt-3">
            <button type="button" className="btn btn-gold w-full" disabled={step >= steps.length} onClick={() => setStep((s) => s + 1)}>
              {step >= steps.length ? t("scriptDone") : t("nextStep")}
            </button>
          </div>
        </section>
      )}

      {pick && (
        <PickDialog
          data={data}
          pick={pick}
          onClose={() => setPick(null)}
          onDone={async (a, b) => {
            const k = pick.kind;
            setPick(null);
            if (k === "sniper" && a && b) await act("sniper", { sniperId: a, targetId: b });
            if (k === "silence") await act("silence", { playerId: a || null });
            if (k === "bomber") {
              if (a) await act("alive", { playerId: a, alive: false });
            }
          }}
        />
      )}

      {!winner && (phase === "night" || phase === "day") && (
        <VotingPanel
          voting={data.voting}
          act={act}
          onEliminate={(id) => {
            const p = rows.find((r) => r.id === id);
            if (p && p.alive) void toggleAlive(p, false);
          }}
        />
      )}
      <section className="panel" aria-label={t("players")}>
        <h2 className="mb-2 font-bold">
          {t("players")} {data.kickedCount > 0 && <span className="text-sm font-normal text-muted">({t("kickedCount", { count: data.kickedCount })})</span>}
        </h2>
        {data.players.length > 8 && (
          <div className="mb-3 space-y-2">
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={t("filterPlayers")}
              aria-label={t("filterPlayers")}
              className="field"
            />
            <div className="flex gap-2" role="group" aria-label={t("players")}>
              {(["all", "alive", "dead"] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  aria-pressed={tab === k}
                  onClick={() => setTab(k)}
                  className={`btn min-h-11 flex-1 px-2 text-sm ${tab === k ? "btn-gold" : "btn-ghost"}`}
                >
                  {k === "all" ? t("filterAll") : tc(k)}
                </button>
              ))}
            </div>
          </div>
        )}
        <ul className="space-y-2">
          {filtered.map((p) => {
            const mafia = p.role?.team === "mafia";
            return (
              <li
                key={p.id}
                className={`relative flex min-h-14 items-center gap-2 rounded-xl border px-3 ${mafia ? "border-blood/50 bg-blood/15" : "border-line bg-navy"} ${p.alive ? "" : "opacity-55"}`}
              >
                <span className="text-2xl" aria-hidden>{p.role?.emoji}</span>
                <div className="min-w-0 flex-1">
                  <p dir="auto" className={`truncate font-semibold ${p.alive ? "" : "line-through"}`} style={{ unicodeBidi: "plaintext" }}>
                    {p.name}
                    {p.verified && <> <VerifiedBadge /></>}
                  </p>
                  {p.silenced && <p className="text-xs text-amber-300">🤐 {t("silencedBadge")}</p>}
                  {p.duty && p.alive && <p className="text-xs text-red-300">{p.duty === "kill" ? "🔪" : p.duty === "silence" ? "🤐" : "🔪🤐"} {t(`duty_${p.duty}`)}</p>}
                  {p.role?.key === "sniper" && p.shotsLeft !== null && <p className="text-xs text-muted">🎯 {t("shotsLeft", { count: p.shotsLeft })}</p>}
                  {p.role && <p className={`text-xs ${p.role.team === "mafia" ? "text-team-mafia" : "text-team-citizen"}`}>{roleName(p.role as RoleCard, locale)}</p>}
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={p.alive}
                  aria-label={`${p.name}: ${p.alive ? tc("alive") : tc("dead")}`}
                  onClick={() => void toggleAlive(p, !p.alive)}
                  className={`btn min-h-12 px-3 text-sm ${p.alive ? "bg-green-800 text-green-50" : "bg-red-900 text-red-50"}`}
                >
                  {p.alive ? tc("alive") : tc("dead")}
                </button>
                <button type="button" className="btn btn-ghost min-h-12 w-12 px-0" aria-label={tc("more")} aria-expanded={menu === p.id} onClick={() => setMenu(menu === p.id ? null : p.id)}>
                  ⋯
                </button>
                {menu === p.id && (
                  <div className="absolute end-2 top-full z-20 mt-1 rounded-xl border border-line bg-panel p-1 shadow-xl">
                    <button
                      type="button"
                      className="btn min-h-12 w-full justify-start text-red-300"
                      onClick={() => {
                        setMenu(null);
                        remove({ id: p.id, name: p.name });
                      }}
                    >
                      {tc("kick")}
                    </button>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      <RemovalLog data={data} />

      {winner && (
        <button type="button" className="btn btn-ghost w-full" onClick={copySummary}>
          {copied ? t("summaryCopied") : t("summary")}
        </button>
      )}
      <p className="sr-only">{te("rounds", { n: data.rounds.length })}</p>

      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-ink/95 px-3 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] backdrop-blur" aria-label={t("players")}>
        <div className="mx-auto grid max-w-md grid-cols-4 gap-2">
          {(
            [
              ["endRound", "confirmEndRound", () => act("end-round")],
              ["newRound", "confirmNewRound", () => act("new-round")],
              ["restart", "confirmRestart", () => act("restart")],
              ["endGame", "confirmEndGame", () => act("end-game")],
            ] as const
          ).map(([label, msg, run]) => (
            <button key={label} type="button" className={`btn min-h-12 px-1 text-xs leading-tight ${label === "endGame" ? "btn-danger" : "btn-ghost"}`} onClick={() => ask(t(msg), () => void run())}>
              {t(label)}
            </button>
          ))}
        </div>
      </nav>
    </>
  );
}

function EndScreen({ data }: { data: AdminState }) {
  const te = useTranslations("end");
  const t = useTranslations("dash");
  const tc = useTranslations("common");
  const result = useResultLabel();
  const [copied, setCopied] = useState(false);
  const ended = data.rounds.filter((r) => r.ended);
  const last = ended.at(-1);
  const summary = [data.game.code, ...ended.map((r) => `${tc("round")} ${r.number}: ${result(r.winner)}`)].join("\n");
  return (
    <div className="space-y-4 py-8 text-center">
      <div className="text-6xl" aria-hidden>🎭</div>
      <h1 className="text-3xl font-black text-gold-soft">{te("title")}</h1>
      {last && <p className="text-lg">{te("lastWinner", { result: result(last.winner) })}</p>}
      <p className="text-muted">{te("rounds", { n: ended.length })}</p>
      <div className="flex flex-col gap-3">
        <button
          type="button"
          className="btn btn-ghost"
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(summary);
              setCopied(true);
            } catch {
              /* blocked */
            }
          }}
        >
          {copied ? t("summaryCopied") : t("summary")}
        </button>
        <Link href="/" className="btn btn-gold">{te("backHome")}</Link>
      </div>
    </div>
  );
}

function PickDialog({
  data,
  pick,
  onClose,
  onDone,
}: {
  data: AdminState;
  pick: { kind: "sniper" | "silence" | "bomber"; bomberId?: string };
  onClose: () => void;
  onDone: (a: string, b?: string) => void | Promise<void>;
}) {
  const t = useTranslations("dash");
  const alive = data.players.filter((p) => p.alive && p.id !== pick.bomberId);
  const snipers = data.players.filter((p) => p.role?.key === "sniper" && p.alive && (p.shotsLeft ?? 0) > 0);
  const [a, setA] = useState(pick.kind === "sniper" ? (snipers[0]?.id ?? "") : "");
  const [b, setB] = useState("");
  const title = pick.kind === "sniper" ? t("sniperShoots") : pick.kind === "silence" ? t("silenceAction") : t("bomberTitle");
  const targets = pick.kind === "sniper" ? alive.filter((p) => p.id !== a) : alive;
  const sel = "w-full rounded-xl border border-line bg-navy px-3 py-3 text-base";
  const canGo = pick.kind === "sniper" ? !!a && !!b : true;
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" role="dialog" aria-modal="true" aria-label={title}>
      <div className="panel w-full max-w-sm space-y-3 bg-navy">
        <h3 className="text-lg font-black">{title}</h3>
        {pick.kind === "sniper" && (
          <label className="block space-y-1 text-sm">
            <span>{t("pickSniper")}</span>
            <select className={sel} value={a} onChange={(e) => setA(e.target.value)}>
              {snipers.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
            </select>
          </label>
        )}
        <label className="block space-y-1 text-sm">
          <span>{pick.kind === "silence" ? t("pickSilenced") : t("pickTarget")}</span>
          <select
            className={sel}
            value={pick.kind === "sniper" ? b : a}
            onChange={(e) => (pick.kind === "sniper" ? setB(e.target.value) : setA(e.target.value))}
          >
            <option value="">{pick.kind === "sniper" ? "-" : t("nobody")}</option>
            {targets.map((p) => (<option key={p.id} value={p.id}>{p.name}</option>))}
          </select>
        </label>
        <div className="flex gap-3">
          <button type="button" className="btn btn-ghost flex-1" onClick={onClose}>{t("cancel")}</button>
          <button type="button" className="btn btn-gold flex-1" disabled={!canGo} onClick={() => void onDone(a, pick.kind === "sniper" ? b : undefined)}>
            {pick.kind === "sniper" ? t("shoot") : t("apply")}
          </button>
        </div>
      </div>
    </div>
  );
}
