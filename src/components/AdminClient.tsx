"use client";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";
import { ConfirmDialog } from "./ConfirmDialog";

type Role = { key: string; nameEn: string; nameAr: string; emoji: string };
type Summary = { removalsByReason?: Record<string, number>; profiles: number; logs: number; games: number; gamesByStatus: Record<string, number>; overall: { winRate: number } };
type Row = { id: string; name: string; avatar: string; createdAt: string; lastSeenAt: string; games: number; wins: number };
type GameRow = { code: string; status: string; round: number; storyteller: string; players: number; lastActivityAt: string };
type Detail = {
  profile: { id: string; name: string; avatar: string; createdAt: string; lastSeenAt: string };
  stats: { games: number; wins: number; winRate: number; byRole: (Role & { games: number; wins: number })[] };
  logs: { id: string; gameCode: string; round: number; role: Role; team: string; won: boolean; survived: boolean; playedAt: string }[];
};

const fmt = (iso: string, locale: string) => new Date(iso).toLocaleString(locale === "ar" ? "ar" : "en-GB", { dateStyle: "medium", timeStyle: "short" });

export function AdminClient() {
  const t = useTranslations("admin");
  const tr = useTranslations("removal");
  const locale = useLocale();
  const errText = useErrorText();
  const [state, setState] = useState<"loading" | "disabled" | "out" | "in">("loading");
  const [password, setPassword] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [gamesList, setGamesList] = useState<GameRow[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirm, setConfirm] = useState<{ message: string; run: () => void } | null>(null);

  const load = useCallback(async () => {
    try {
      const [s, p, g] = await Promise.all([
        apiFetch<Summary>("/api/owner/summary"),
        apiFetch<{ profiles: Row[] }>("/api/owner/profiles"),
        apiFetch<{ games: GameRow[] }>("/api/owner/games"),
      ]);
      setSummary(s);
      setRows(p.profiles);
      setGamesList(g.games);
      setState("in");
    } catch (e) {
      setError(errText(e));
      setState("out");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    apiFetch<{ enabled: boolean; signedIn: boolean }>("/api/owner/login")
      .then((r) => (!r.enabled ? setState("disabled") : r.signedIn ? void load() : setState("out")))
      .catch(() => setState("out"));
  }, [load]);

  const login = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    try {
      await apiFetch("/api/owner/login", { method: "POST", body: { password } });
      setPassword("");
      await load();
    } catch (err) {
      setError(errText(err));
    }
  };
  const logout = async () => {
    await apiFetch("/api/owner/login", { method: "DELETE" }).catch(() => {});
    setState("out");
    setDetail(null);
  };
  const open = async (id: string) => setDetail(await apiFetch<Detail>(`/api/owner/profiles/${id}`));
  const delProfile = (id: string) =>
    setConfirm({
      message: t("confirmDeleteProfile"),
      run: async () => {
        await apiFetch(`/api/owner/profiles/${id}`, { method: "DELETE" });
        setDetail(null);
        await load();
      },
    });
  const issueCode = (id: string) =>
    setConfirm({
      message: t("confirmIssueCode"),
      run: async () => {
        try {
          const r = await apiFetch<{ recoveryCode: string }>(`/api/owner/profiles/${id}/recovery`, { method: "POST" });
          setNewCode(r.recoveryCode);
        } catch (e) {
          setError(errText(e));
        }
      },
    });
  const delGame = (code: string) =>
    setConfirm({
      message: t("confirmDeleteGame"),
      run: async () => {
        await apiFetch(`/api/owner/games/${code}`, { method: "DELETE" });
        await load();
      },
    });
  const roleName = (r: Role) => (locale === "ar" ? r.nameAr : r.nameEn);

  if (state === "loading") return <div className="skeleton h-40" aria-busy="true" />;
  if (state === "disabled") return <p className="panel py-4 text-muted">{t("disabled")}</p>;

  return (
    <div className="space-y-5 py-4">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-black text-gold-soft">{t("title")}</h1>
        {state === "in" && (
          <div className="flex gap-2">
            <button type="button" className="btn btn-ghost px-3 text-sm" onClick={() => void load()}>
              {t("refresh")}
            </button>
            <button type="button" className="btn btn-ghost px-3 text-sm" onClick={() => void logout()}>
              {t("signOut")}
            </button>
          </div>
        )}
      </div>
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}

      {state === "out" && (
        <form onSubmit={login} className="panel space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm text-muted">{t("passwordLabel")}</span>
            <input className="field" type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-gold w-full" disabled={!password}>
            {t("signIn")}
          </button>
        </form>
      )}

      {state === "in" && summary && !detail && (
        <>
          <section className="panel">
            <div className="grid grid-cols-4 text-center">
              {[
                [t("profiles"), summary.profiles],
                [t("games"), summary.games],
                [t("logs"), summary.logs],
                [t("overallWin"), `${summary.overall.winRate}%`],
              ].map(([l, v]) => (
                <div key={String(l)}>
                  <p className="text-xl font-black text-gold-soft">{v}</p>
                  <p className="text-[11px] leading-tight text-muted">{l}</p>
                </div>
              ))}
            </div>
            <p className="mt-3 text-xs text-muted" dir="ltr">
              {t("byStatus")}: {Object.entries(summary.gamesByStatus).map(([k, v]) => `${k} ${v}`).join(", ") || "-"}
            </p>
          </section>

          {summary.removalsByReason && Object.keys(summary.removalsByReason).length > 0 && (
            <section className="panel space-y-1">
              <h2 className="font-bold">{tr("reportTitle")}</h2>
              <ul className="text-sm">
                {Object.entries(summary.removalsByReason).map(([k, v]) => (
                  <li key={k}>{tr(`reason_${k}` as "reason_other")}: {v}</li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel space-y-2">
            <h2 className="font-bold">{t("profiles")}</h2>
            {rows.length === 0 && <p className="text-sm text-muted">{t("none")}</p>}
            <ul className="space-y-2 text-sm">
              {rows.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-navy px-3 py-2">
                  <span className="min-w-0">
                    <span className="block truncate font-semibold">
                      <span className="emoji-font">{r.avatar}</span> {r.name}
                    </span>
                    <span className="block text-xs text-muted">
                      {r.wins}/{r.games} · {fmt(r.lastSeenAt, locale)}
                    </span>
                  </span>
                  <span className="flex gap-2">
                    <button type="button" className="btn btn-ghost min-h-10 px-3 text-xs" onClick={() => void open(r.id)}>
                      {t("open")}
                    </button>
                    <button type="button" className="btn btn-danger min-h-10 px-3 text-xs" onClick={() => delProfile(r.id)}>
                      {t("delete")}
                    </button>
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <section className="panel space-y-2">
            <h2 className="font-bold">{t("games")}</h2>
            {gamesList.length === 0 && <p className="text-sm text-muted">{t("none")}</p>}
            <ul className="space-y-2 text-sm">
              {gamesList.map((g) => (
                <li key={g.code} className="flex items-center justify-between gap-2 rounded-xl bg-navy px-3 py-2">
                  <span>
                    <span dir="ltr" className="font-mono font-bold">
                      {g.code}
                    </span>{" "}
                    <span className="text-xs text-muted">
                      {g.status} · {t("round")} {g.round} · {g.players} {t("players")}
                    </span>
                    <span className="block text-xs text-muted">
                      {g.storyteller} · {fmt(g.lastActivityAt, locale)}
                    </span>
                  </span>
                  <button type="button" className="btn btn-danger min-h-10 px-3 text-xs" onClick={() => delGame(g.code)}>
                    {t("delete")}
                  </button>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {state === "in" && detail && (
        <>
          <button type="button" className="btn btn-ghost" onClick={() => { setDetail(null); setNewCode(null); }}>
            {t("back")}
          </button>
          <section className="panel space-y-2">
            <h2 className="text-lg font-bold">
              <span className="emoji-font">{detail.profile.avatar}</span> {detail.profile.name}
            </h2>
            <p className="text-xs text-muted">
              {t("created")}: {fmt(detail.profile.createdAt, locale)} · {t("lastSeen")}: {fmt(detail.profile.lastSeenAt, locale)}
            </p>
            <p>
              {detail.stats.wins}/{detail.stats.games} ({detail.stats.winRate}%)
            </p>
            <ul className="space-y-1 text-sm">
              {detail.stats.byRole.map((r) => (
                <li key={r.key} className="flex justify-between">
                  <span>
                    {r.emoji} {roleName(r)}
                  </span>
                  <span dir="ltr">
                    {r.wins}/{r.games}
                  </span>
                </li>
              ))}
            </ul>
            <button type="button" className="btn btn-gold w-full" onClick={() => issueCode(detail.profile.id)}>
              {t("issueCode")}
            </button>
            {newCode && (
              <div role="status" className="rounded-xl border border-gold bg-gold/10 p-3 text-center">
                <p className="mb-1 text-sm">{t("newCodeTitle")}</p>
                <p dir="ltr" className="font-mono text-2xl font-black tracking-wider text-gold-soft" data-testid="new-recovery-code">{newCode}</p>
                <button type="button" className="btn btn-ghost mt-2 w-full" onClick={() => setNewCode(null)}>{t("dismissCode")}</button>
              </div>
            )}
            <button type="button" className="btn btn-danger w-full" onClick={() => delProfile(detail.profile.id)}>
              {t("delete")}
            </button>
          </section>
          <section className="panel space-y-2">
            <h2 className="font-bold">{t("logs")}</h2>
            <ul className="space-y-2 text-sm">
              {detail.logs.map((l) => (
                <li key={l.id} className="flex justify-between gap-2 rounded-xl bg-navy px-3 py-2">
                  <span>
                    {l.role.emoji} {roleName(l.role)}
                    <span className="block text-xs text-muted" dir="ltr">
                      {l.gameCode} #{l.round} · {fmt(l.playedAt, locale)}
                    </span>
                  </span>
                  <span className={l.won ? "text-green-300" : "text-red-300"}>{l.won ? "✓" : "✗"}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}

      {confirm && (
        <ConfirmDialog
          message={confirm.message}
          danger
          onCancel={() => setConfirm(null)}
          onConfirm={() => {
            const run = confirm.run;
            setConfirm(null);
            void run();
          }}
        />
      )}
    </div>
  );
}
