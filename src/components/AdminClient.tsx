"use client";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";
import { formatDate, formatDateTime, formatNumber, formatPercent } from "@/lib/format";
import { ConfirmDialog } from "./ConfirmDialog";
import { ReportBuilder } from "./ReportBuilder";
import { VerifiedBadge } from "./common";

type Role = { key: string; nameEn: string; nameAr: string; emoji: string };
type Summary = { removalsByReason?: Record<string, number>; profiles: number; logs: number; games: number; gamesByStatus: Record<string, number>; overall: { winRate: number } };
type Row = { id: string; name: string; avatar: string; verified: boolean; createdAt: string; lastSeenAt: string; games: number; wins: number };
type GameRow = { code: string; status: string; round: number; storyteller: string; players: number; lastActivityAt: string };
type Detail = {
  profile: { id: string; name: string; avatar: string; verified: boolean; createdAt: string; lastSeenAt: string };
  stats: { games: number; wins: number; winRate: number; byRole: (Role & { games: number; wins: number })[] };
  logs: { id: string; gameCode: string; round: number; role: Role; team: string; won: boolean; survived: boolean; playedAt: string }[];
};
type Rate = { games: number; wins: number; losses: number; winRate: number | null };
type PlayerReport = {
  metrics: {
    gamesPlayed: number;
    lowSample: boolean;
    overall: Rate;
    byTeam: { mafia: Rate; citizens: Rate };
    byRole: (Rate & { roleKey: string; nameEn: string; nameAr: string; emoji: string; frequency: number })[];
    survivalRate: number | null;
    avgNightOfDeath: number | null;
    storytellerCount: number | null;
    trend: { granularity: "week" | "month"; points: (Rate & { period: string })[] };
  };
};
type GameReport = {
  game: { code: string; status: string; storyteller: string; createdAt: string; round: number; winner: string | null };
  players: { name: string; emoji: string | null; status: string; verified?: boolean }[];
  rounds: {
    number: number;
    winner: string | null;
    durationMinutes: number | null;
    dealt: { name: string; emoji: string | null; role: { key: string; nameEn: string; nameAr: string; emoji: string; team: string } | null; alive: boolean }[];
    timeline: { night: number; deaths: { name: string; cause: "kill" | "shot" | "miss" }[]; silenced: string[] }[];
  }[];
  removals: { name: string; round: number; reason: string }[];
  hasNightLog: boolean;
};

export function AdminClient() {
  const t = useTranslations("admin");
  const tr = useTranslations("removal");
  const tr2 = useTranslations("reports");
  const fmt = (iso: string, l: string) => formatDateTime(iso, l);
  const locale = useLocale();
  const errText = useErrorText();
  const [state, setState] = useState<"loading" | "disabled" | "out" | "in">("loading");
  const [password, setPassword] = useState("");
  const [summary, setSummary] = useState<Summary | null>(null);
  const [rows, setRows] = useState<Row[]>([]);
  const [gamesList, setGamesList] = useState<GameRow[]>([]);
  const [detail, setDetail] = useState<Detail | null>(null);
  const [report, setReport] = useState<PlayerReport | null>(null);
  const [gameRep, setGameRep] = useState<GameReport | null>(null);
  const [newCode, setNewCode] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [section, setSection] = useState<"overview" | "players" | "games" | "reports">("overview");
  const [menuOpen, setMenuOpen] = useState(false);
  const [q, setQ] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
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
  const open = async (id: string) => {
    const [d, r] = await Promise.all([apiFetch<Detail>(`/api/owner/profiles/${id}`), apiFetch<PlayerReport>(`/api/owner/profiles/${id}/report`)]);
    setReport(r);
    setDetail(d);
  };
  const openGame = async (code: string) => {
    try {
      setGameRep(await apiFetch<GameReport>(`/api/owner/games/${code}/report`));
    } catch (e) {
      setError(errText(e));
    }
  };
  const pct = (r: number | null) => (r === null ? "—" : formatPercent(Math.round(r * 100), locale));
  const rateText = (r: Rate) => (r.games ? `${formatNumber(r.wins, locale)}/${formatNumber(r.games, locale)} (${pct(r.winRate)})` : "—");
  const delProfile = (id: string) =>
    setConfirm({
      message: t("confirmDeleteProfile"),
      run: async () => {
        await apiFetch(`/api/owner/profiles/${id}`, { method: "DELETE" });
        setDetail(null);
        await load();
      },
    });
  const setVerified = (id: string, verified: boolean) =>
    setConfirm({
      message: verified ? t("confirmVerify") : t("confirmUnverify"),
      run: async () => {
        try {
          await apiFetch(`/api/owner/profiles/${id}/verify`, { method: "POST", body: { verified } });
          await Promise.all([load(), detail?.profile.id === id ? open(id) : Promise.resolve()]);
        } catch (e) {
          setError(errText(e));
        }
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
  const statusLabel = (k: string) => (["lobby", "playing", "ended"].includes(k) ? t(`status_${k}` as "status_lobby") : k);
  const Code = ({ c }: { c: string }) => (
    <bdi dir="ltr" className="inline-block font-mono font-bold" style={{ unicodeBidi: "isolate" }}>
      {c}
    </bdi>
  );
  const needle = q.trim().toLowerCase();
  const shownRows = rows.filter((r) => !needle || r.name.toLowerCase().includes(needle));
  const shownGames = gamesList.filter(
    (g) => (statusFilter === "all" || g.status === statusFilter) && (!needle || g.code.toLowerCase().includes(needle) || g.storyteller.toLowerCase().includes(needle)),
  );
  const pick = (sec: typeof section) => {
    setSection(sec);
    setQ("");
    setStatusFilter("all");
    setMenuOpen(false);
  };

  if (state === "loading") return <div className="skeleton h-40" aria-busy="true" />;
  if (state === "disabled") return <p className="panel py-4 text-muted">{t("disabled")}</p>;

  const navItems: [typeof section, string, string][] = [
    ["overview", "▦", t("summary")],
    ["players", "☺", t("profiles")],
    ["games", "♠", t("games")],
    ["reports", "≣", tr2("title")],
  ];
  const filterBar = (withStatus: boolean) => (
    <div className="mb-3 flex flex-wrap items-center gap-2" role="search">
      <input className="field min-w-0 flex-1 md:max-w-xs" dir="auto" aria-label={t("search")} placeholder={t("search")} value={q} onChange={(e) => setQ(e.target.value)} />
      {withStatus && (
        <select className="field w-auto" aria-label={t("status")} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="all">{t("allStatuses")}</option>
          {["lobby", "playing", "ended"].map((k) => (
            <option key={k} value={k}>
              {statusLabel(k)}
            </option>
          ))}
        </select>
      )}
    </div>
  );
  const th = "sticky top-0 z-10 bg-ink px-3 py-2 text-start text-xs font-semibold text-muted";
  const td = "px-3 py-2 text-start align-middle";

  return (
    <div className="py-4">
      <div className="mb-4 flex items-center justify-between gap-2">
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
        <p role="alert" className="mb-3 text-red-400">
          {error}
        </p>
      )}

      {state === "out" && (
        <form onSubmit={login} className="panel mx-auto max-w-md space-y-3">
          <label className="block">
            <span className="mb-1 block text-sm text-muted">{t("passwordLabel")}</span>
            <input className="field" type="password" dir="ltr" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
          </label>
          <button type="submit" className="btn btn-gold w-full" disabled={!password}>
            {t("signIn")}
          </button>
        </form>
      )}

      {state === "in" && summary && (
        <div className="gap-6 md:grid md:grid-cols-[3.5rem_minmax(0,1fr)] lg:grid-cols-[15rem_minmax(0,1fr)]" data-testid="admin-shell">
          <nav aria-label={t("title")} className="mb-4 md:mb-0">
            <div className="md:hidden">
              <button type="button" className="btn btn-ghost w-full justify-between" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>
                <span>{navItems.find((n) => n[0] === section)?.[2]}</span>
                <span aria-hidden>☰</span>
              </button>
            </div>
            <ul className={`${menuOpen ? "mt-2 flex" : "hidden"} flex-col gap-1 md:sticky md:top-4 md:mt-0 md:flex`}>
              {navItems.map(([key, icon, label]) => (
                <li key={key}>
                  <button
                    type="button"
                    aria-current={section === key ? "page" : undefined}
                    title={label}
                    onClick={() => pick(key)}
                    className={`flex min-h-12 w-full items-center gap-3 rounded-xl px-3 text-start font-semibold md:justify-center lg:justify-start ${section === key ? "bg-gold/20 text-gold-soft" : "text-muted hover:bg-navy"}`}
                  >
                    <span aria-hidden className="w-5 text-center">{icon}</span>
                    <span className="md:sr-only lg:not-sr-only">{label}</span>
                  </button>
                </li>
              ))}
            </ul>
          </nav>

          <div className="min-w-0 space-y-4">
            {section === "overview" && (
              <>
                <section className="panel">
                  <div className="grid grid-cols-2 gap-3 text-center md:grid-cols-4">
                    {[
                      [t("profiles"), formatNumber(summary.profiles, locale)],
                      [t("games"), formatNumber(summary.games, locale)],
                      [t("logs"), formatNumber(summary.logs, locale)],
                      [t("overallWin"), formatPercent(summary.overall.winRate, locale)],
                    ].map(([l, v]) => (
                      <div key={String(l)}>
                        <p className="text-2xl font-black text-gold-soft">{v}</p>
                        <p className="text-xs leading-tight text-muted">{l}</p>
                      </div>
                    ))}
                  </div>
                  <p className="mt-3 text-xs text-muted">
                    {t("byStatus")}: {Object.entries(summary.gamesByStatus).map(([k, v]) => `${statusLabel(k)} ${formatNumber(v, locale)}`).join("، ") || "-"}
                  </p>
                </section>
                {summary.removalsByReason && Object.keys(summary.removalsByReason).length > 0 && (
                  <section className="panel space-y-1">
                    <h2 className="font-bold">{tr("reportTitle")}</h2>
                    <ul className="text-sm">
                      {Object.entries(summary.removalsByReason).map(([k, v]) => (
                        <li key={k}>
                          {tr(`reason_${k}` as "reason_other")}: {formatNumber(v, locale)}
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </>
            )}

            {section === "players" && (
              <section className="panel">
                <h2 className="mb-3 font-bold">{t("profiles")}</h2>
                {filterBar(false)}
                {shownRows.length === 0 && <p className="text-sm text-muted">{t("none")}</p>}
                <div className="hidden max-h-[70vh] overflow-auto md:block">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className={th}>{t("name")}</th>
                        <th className={th}>{t("wins")}</th>
                        <th className={th}>{t("lastSeen")}</th>
                        <th className={th}><span className="sr-only">{t("open")}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownRows.map((r) => (
                        <tr key={r.id} className="border-t border-line">
                          <td className={td}>
                            <span className="emoji-font">{r.avatar}</span> <bdi>{r.name}</bdi>{r.verified && <> <VerifiedBadge /></>}
                          </td>
                          <td className={td}>{formatNumber(r.wins, locale)}/{formatNumber(r.games, locale)}</td>
                          <td className={td}>{fmt(r.lastSeenAt, locale)}</td>
                          <td className={`${td} whitespace-nowrap`}>
                            <button type="button" className="btn btn-ghost min-h-10 px-3 text-xs" onClick={() => void open(r.id)}>{t("open")}</button>{" "}
                            <button type="button" className="btn btn-danger min-h-10 px-3 text-xs" onClick={() => delProfile(r.id)}>{t("delete")}</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-2 text-sm md:hidden">
                  {shownRows.map((r) => (
                    <li key={r.id} className="flex items-center justify-between gap-2 rounded-xl bg-navy px-3 py-2">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">
                          <span className="emoji-font">{r.avatar}</span> <bdi>{r.name}</bdi>{r.verified && <> <VerifiedBadge /></>}
                        </span>
                        <span className="block text-xs text-muted">
                          {formatNumber(r.wins, locale)}/{formatNumber(r.games, locale)} · {fmt(r.lastSeenAt, locale)}
                        </span>
                      </span>
                      <span className="flex gap-2">
                        <button type="button" className="btn btn-ghost min-h-10 px-3 text-xs" onClick={() => void open(r.id)}>{t("open")}</button>
                        <button type="button" className="btn btn-danger min-h-10 px-3 text-xs" onClick={() => delProfile(r.id)}>{t("delete")}</button>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}

            {section === "reports" && <ReportBuilder />}

            {section === "games" && (
              <section className="panel">
                <h2 className="mb-3 font-bold">{t("games")}</h2>
                {filterBar(true)}
                {shownGames.length === 0 && <p className="text-sm text-muted">{t("none")}</p>}
                <div className="hidden max-h-[70vh] overflow-auto md:block">
                  <table className="w-full border-collapse text-sm">
                    <thead>
                      <tr>
                        <th className={th}>{t("code")}</th>
                        <th className={th}>{t("status")}</th>
                        <th className={th}>{t("round")}</th>
                        <th className={th}>{t("players")}</th>
                        <th className={th}>{t("storyteller")}</th>
                        <th className={th}>{t("activity")}</th>
                        <th className={th}><span className="sr-only">{t("delete")}</span></th>
                      </tr>
                    </thead>
                    <tbody>
                      {shownGames.map((g) => (
                        <tr key={g.code} className="border-t border-line">
                          <td className={td}><Code c={g.code} /></td>
                          <td className={td}>{statusLabel(g.status)}</td>
                          <td className={td}>{formatNumber(g.round, locale)}</td>
                          <td className={td}>{formatNumber(g.players, locale)}</td>
                          <td className={td}><bdi>{g.storyteller}</bdi></td>
                          <td className={td}>{fmt(g.lastActivityAt, locale)}</td>
                          <td className={`${td} whitespace-nowrap`}>
                            <button type="button" className="btn btn-ghost min-h-10 px-3 text-xs" onClick={() => void openGame(g.code)}>{t("report")}</button>{" "}
                            <button type="button" className="btn btn-danger min-h-10 px-3 text-xs" onClick={() => delGame(g.code)}>{t("delete")}</button>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <ul className="space-y-2 text-sm md:hidden">
                  {shownGames.map((g) => (
                    <li key={g.code} className="flex items-center justify-between gap-2 rounded-xl bg-navy px-3 py-2">
                      <span>
                        <span className="block">
                          {t("gameWord")} <Code c={g.code} /> · {formatDate(g.lastActivityAt, locale)} · {t("storyteller")}: <bdi>{g.storyteller}</bdi>
                        </span>
                        <span className="block text-xs text-muted">
                          {statusLabel(g.status)} · {t("round")} {formatNumber(g.round, locale)} · {formatNumber(g.players, locale)} {t("players")}
                        </span>
                      </span>
                      <span className="flex gap-2">
                        <button type="button" className="btn btn-ghost min-h-10 px-3 text-xs" onClick={() => void openGame(g.code)}>{t("report")}</button>
                        <button type="button" className="btn btn-danger min-h-10 px-3 text-xs" onClick={() => delGame(g.code)}>{t("delete")}</button>
                      </span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        </div>
      )}

      {state === "in" && detail && (
        <aside
          role="dialog"
          aria-label={detail.profile.name}
          className="fixed inset-y-0 end-0 z-40 w-full overflow-y-auto border-s border-line bg-ink p-4 shadow-2xl lg:w-[30rem]"
          data-testid="admin-panel"
        >
          <button type="button" className="btn btn-ghost mb-3" onClick={() => { setDetail(null); setReport(null); setNewCode(null); }}>
            {t("back")}
          </button>
          <section className="panel space-y-2">
            <h2 className="text-lg font-bold">
              <span className="emoji-font">{detail.profile.avatar}</span> <bdi>{detail.profile.name}</bdi>{detail.profile.verified && <> <VerifiedBadge className="h-5 w-5" /></>}
            </h2>
            <p className="text-xs text-muted">
              {t("created")}: {fmt(detail.profile.createdAt, locale)} · {t("lastSeen")}: {fmt(detail.profile.lastSeenAt, locale)}
            </p>
            <p>
              {formatNumber(detail.stats.wins, locale)}/{formatNumber(detail.stats.games, locale)} ({formatPercent(detail.stats.winRate, locale)})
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
            {report && (
              <div className="space-y-2 rounded-xl bg-navy p-3 text-sm" data-testid="player-report">
                <h3 className="font-bold">{t("report")}</h3>
                {report.metrics.gamesPlayed === 0 ? (
                  <p className="text-muted">{t("noGames")}. {t("widen")}</p>
                ) : (
                  <>
                    {report.metrics.lowSample && <p className="text-xs text-gold-soft">{t("lowSample")}</p>}
                    <dl className="grid grid-cols-[1fr_auto] gap-x-3 gap-y-1">
                      <dt>{t("gamesPlayed")}</dt><dd>{formatNumber(report.metrics.gamesPlayed, locale)}</dd>
                      <dt>{t("wins")}</dt><dd>{rateText(report.metrics.overall)}</dd>
                      <dt>{t("teamMafia")}</dt><dd>{rateText(report.metrics.byTeam.mafia)}</dd>
                      <dt>{t("teamCitizens")}</dt><dd>{rateText(report.metrics.byTeam.citizens)}</dd>
                      <dt>{t("survival")}</dt><dd>{pct(report.metrics.survivalRate)}</dd>
                      <dt>{t("avgNightDeath")}</dt><dd>{report.metrics.avgNightOfDeath === null ? "—" : formatNumber(report.metrics.avgNightOfDeath, locale)}</dd>
                      <dt>{t("storytellerCount")}</dt><dd>{report.metrics.storytellerCount === null ? "—" : formatNumber(report.metrics.storytellerCount, locale)}</dd>
                    </dl>
                    <ul className="space-y-1">
                      {report.metrics.byRole.map((r) => (
                        <li key={r.roleKey} className="flex justify-between gap-2">
                          <span>{r.emoji} {locale === "ar" ? r.nameAr : r.nameEn} · {pct(r.frequency)}</span>
                          <span>{rateText(r)}</span>
                        </li>
                      ))}
                    </ul>
                    <p className="text-xs text-muted">{t("trendTitle")} ({report.metrics.trend.granularity === "week" ? t("perWeek") : t("perMonth")})</p>
                    <ul className="space-y-1 text-xs">
                      {report.metrics.trend.points.map((pt) => (
                        <li key={pt.period} className="flex justify-between gap-2">
                          <bdi dir="ltr">{pt.period}</bdi>
                          <span>{rateText(pt)}</span>
                        </li>
                      ))}
                    </ul>
                  </>
                )}
              </div>
            )}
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
            <p className="text-xs text-muted">{t("verifiedHelp")}</p>
            <button
              type="button"
              className="btn btn-ghost w-full"
              data-testid="verify-toggle"
              onClick={() => setVerified(detail.profile.id, !detail.profile.verified)}
            >
              {detail.profile.verified ? t("unverify") : t("verify")}
            </button>
            <button type="button" className="btn btn-danger w-full" onClick={() => delProfile(detail.profile.id)}>
              {t("delete")}
            </button>
          </section>
          <section className="panel mt-4 space-y-2">
            <h2 className="font-bold">{t("logs")}</h2>
            <ul className="space-y-2 text-sm">
              {detail.logs.map((l) => (
                <li key={l.id} className="flex justify-between gap-2 rounded-xl bg-navy px-3 py-2">
                  <span>
                    {l.role.emoji} {roleName(l.role)}
                    <span className="block text-xs text-muted">
                      <Code c={l.gameCode} /> #{formatNumber(l.round, locale)} · {fmt(l.playedAt, locale)}
                    </span>
                  </span>
                  <span className={l.won ? "text-green-300" : "text-red-300"}>{l.won ? "✓" : "✗"}</span>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      )}

      {state === "in" && gameRep && (
        <aside
          role="dialog"
          aria-label={t("gameReportTitle")}
          className="fixed inset-y-0 end-0 z-40 w-full overflow-y-auto border-s border-line bg-ink p-4 shadow-2xl lg:w-[34rem]"
          data-testid="admin-game-report"
        >
          <button type="button" className="btn btn-ghost mb-3" onClick={() => setGameRep(null)}>
            {t("closeReport")}
          </button>
          <section className="panel space-y-2 text-sm">
            <h2 className="text-lg font-bold">
              {t("gameWord")} <Code c={gameRep.game.code} />
            </h2>
            <p className="text-xs text-muted">
              {t("created")}: {fmt(gameRep.game.createdAt, locale)} · {t("storyteller")}: <bdi>{gameRep.game.storyteller}</bdi>
            </p>
            <p>
              {t("outcome")}: {gameRep.game.winner ? t(`winner_${gameRep.game.winner}` as "winner_none") : t("noOutcome")}
            </p>
            <p>
              {t("players")}:{" "}
              {gameRep.players.length === 0
                ? "—"
                : gameRep.players.map((p, i) => (
                    <span key={i}>
                      {i > 0 && "، "}
                      {`${p.emoji ?? ""} ${p.name || t("deletedPlayer")}`.trim()}
                      {p.verified && <> <VerifiedBadge /></>}
                    </span>
                  ))}
            </p>
          </section>
          {gameRep.rounds.map((r) => (
            <section key={r.number} className="panel mt-4 space-y-2 text-sm">
              <h3 className="font-bold">
                {t("round")} {formatNumber(r.number, locale)} · {r.winner ? t(`winner_${r.winner}` as "winner_none") : t("noOutcome")} · {t("duration")}: {r.durationMinutes === null ? "—" : `${formatNumber(r.durationMinutes, locale)} ${t("minutesShort")}`}
              </h3>
              <p className="text-xs text-muted">{t("dealt")}</p>
              <ul className="space-y-1">
                {r.dealt.map((d, i) => (
                  <li key={i} className="flex justify-between gap-2">
                    <span><span className="emoji-font">{d.emoji}</span> <bdi>{d.name || t("deletedPlayer")}</bdi></span>
                    <span>{d.role ? `${d.role.emoji} ${locale === "ar" ? d.role.nameAr : d.role.nameEn}` : "—"} · {d.alive ? t("alive") : t("dead")}</span>
                  </li>
                ))}
              </ul>
              <p className="text-xs text-muted">{t("timeline")}</p>
              {r.timeline.length === 0 ? (
                <p className="text-muted">{t("noNightLog")}</p>
              ) : (
                <ol className="space-y-1 border-s border-line ps-3">
                  {r.timeline.map((n) => (
                    <li key={n.night}>
                      <span className="font-semibold">{t("night")} {formatNumber(n.night, locale)}</span>
                      {n.deaths.map((d, i) => (
                        <span key={i} className="block"><bdi>{d.name || t("deletedPlayer")}</bdi>: {t(`cause_${d.cause}` as "cause_kill")}</span>
                      ))}
                      {n.silenced.length > 0 && <span className="block">{t("silenced")}: {n.silenced.map((x) => x || t("deletedPlayer")).join("، ")}</span>}
                    </li>
                  ))}
                </ol>
              )}
            </section>
          ))}
          {gameRep.removals.length > 0 && (
            <section className="panel mt-4 space-y-1 text-sm">
              <h3 className="font-bold">{t("removedList")}</h3>
              <ul>
                {gameRep.removals.map((x, i) => (
                  <li key={i}><bdi>{x.name}</bdi> · {tr(`reason_${x.reason}` as "reason_other")}</li>
                ))}
              </ul>
            </section>
          )}
        </aside>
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
