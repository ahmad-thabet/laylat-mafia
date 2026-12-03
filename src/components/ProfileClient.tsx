"use client";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch, clearToken, profileKey, readToken, recoveryPendingKey, writeToken } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";
import { AVATARS } from "@/lib/avatars";
import { ConfirmDialog } from "./ConfirmDialog";

type Role = { key: string; nameEn: string; nameAr: string; emoji: string };
type Data = {
  profile: { id: string; name: string; avatar: string };
  stats: {
    games: number;
    wins: number;
    winRate: number;
    byRole: (Role & { games: number; wins: number })[];
    byTeam: { mafia: { games: number; wins: number }; citizens: { games: number; wins: number } };
  };
  history: { id: string; gameCode: string; round: number; role: Role; team: string; won: boolean; survived: boolean; playedAt: string }[];
};

export function ProfileClient() {
  const t = useTranslations("profile");
  const tc = useTranslations("common");
  const locale = useLocale();
  const errText = useErrorText();
  const [token, setToken] = useState<string | null | undefined>(undefined);
  const [data, setData] = useState<Data | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [pending, setPending] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [confirm, setConfirm] = useState(false);

  const load = useCallback(async (tk: string) => {
    try {
      const d = await apiFetch<Data>("/api/profile", { token: tk });
      setData(d);
      setName(d.profile.name);
    } catch {
      clearToken(profileKey);
      setToken(null);
    }
  }, []);

  useEffect(() => {
    const tk = readToken(profileKey);
    setToken(tk);
    setPending(readToken(recoveryPendingKey));
    if (tk) void load(tk);
  }, [load]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      await fn();
    } catch (e) {
      setError(errText(e));
    }
    setBusy(false);
  };

  const create = () =>
    run(async () => {
      const r = await apiFetch<{ profileToken: string; recoveryCode: string }>("/api/profile", { method: "POST", body: { name } });
      writeToken(profileKey, r.profileToken);
      writeToken(recoveryPendingKey, r.recoveryCode);
      setPending(r.recoveryCode);
      setToken(r.profileToken);
      await load(r.profileToken);
    });
  const restore = () =>
    run(async () => {
      const r = await apiFetch<{ profileToken: string }>("/api/profile/restore", { method: "POST", body: { code } });
      writeToken(profileKey, r.profileToken);
      clearToken(recoveryPendingKey);
      setPending(null);
      setToken(r.profileToken);
      await load(r.profileToken);
    });
  const patch = (body: { name?: string; avatar?: string }) =>
    run(async () => {
      await apiFetch("/api/profile", { method: "PATCH", token, body });
      await load(token!);
      setMsg(t("saved"));
    });
  const regen = () =>
    run(async () => {
      const r = await apiFetch<{ recoveryCode: string }>("/api/profile/recovery", { method: "POST", token });
      writeToken(recoveryPendingKey, r.recoveryCode);
      setPending(r.recoveryCode);
    });
  const remove = () =>
    run(async () => {
      await apiFetch("/api/profile", { method: "DELETE", token });
      clearToken(profileKey);
      clearToken(recoveryPendingKey);
      setToken(null);
      setData(null);
      setPending(null);
    });

  const roleName = (r: Role) => (locale === "ar" ? r.nameAr : r.nameEn);
  const pct = (g: number, w: number) => (g ? `${Math.round((w / g) * 100)}%` : "-");

  if (token === undefined) return <div className="skeleton h-40" aria-busy="true" />;

  return (
    <div className="space-y-5 py-4">
      <h1 className="text-2xl font-black text-gold-soft">{t("title")}</h1>
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      {msg && (
        <p role="status" className="text-green-300">
          {msg}
        </p>
      )}

      {!token && (
        <>
          <p className="text-muted">{t("intro")}</p>
          <section className="panel space-y-3">
            <label className="block">
              <span className="mb-1 block text-sm text-muted">{t("nameLabel")}</span>
              <input className="field" dir="auto" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} />
            </label>
            <button type="button" className="btn btn-gold w-full" disabled={busy || !name.trim()} onClick={() => void create()}>
              {busy ? t("creating") : t("create")}
            </button>
          </section>
          <section className="panel space-y-3">
            <h2 className="font-bold">{t("restoreTitle")}</h2>
            <label className="block">
              <span className="mb-1 block text-sm text-muted">{t("restoreLabel")}</span>
              <input className="field" dir="ltr" autoCapitalize="characters" autoComplete="off" placeholder="XXXX-XXXX-XXXX" value={code} onChange={(e) => setCode(e.target.value)} />
            </label>
            <button type="button" className="btn btn-ghost w-full" disabled={busy || code.trim().length < 8} onClick={() => void restore()}>
              {busy ? t("restoring") : t("restore")}
            </button>
          </section>
        </>
      )}

      {token && data && (
        <>
          {pending && (
            <section className="panel space-y-3 border-gold/60" aria-label={t("recoveryTitle")}>
              <h2 className="font-bold text-gold-soft">{t("recoveryTitle")}</h2>
              <p className="text-sm text-muted">{t("recoveryNew")}</p>
              <p dir="ltr" className="select-all rounded-xl bg-navy px-4 py-3 text-center font-mono text-2xl font-black tracking-widest">
                {pending}
              </p>
              <div className="flex gap-3">
                <button type="button" className="btn btn-ghost flex-1" onClick={() => void navigator.clipboard?.writeText(pending)}>
                  {t("recoveryCopy")}
                </button>
                <button
                  type="button"
                  className="btn btn-gold flex-1"
                  onClick={() => {
                    clearToken(recoveryPendingKey);
                    setPending(null);
                  }}
                >
                  {t("recoverySaved")}
                </button>
              </div>
            </section>
          )}

          <section className="panel space-y-3">
            <p className="text-sm text-muted">{t("avatar")}</p>
            <div className="grid grid-cols-8 gap-1">
              {AVATARS.map((a) => (
                <button
                  key={a}
                  type="button"
                  aria-label={a}
                  aria-pressed={data.profile.avatar === a}
                  onClick={() => void patch({ avatar: a })}
                  className={`min-h-10 rounded-lg text-2xl ${data.profile.avatar === a ? "bg-gold/30 ring-2 ring-gold" : ""}`}
                >
                  {a}
                </button>
              ))}
            </div>
            <label className="block">
              <span className="mb-1 block text-sm text-muted">{t("nameLabel")}</span>
              <div className="flex gap-3">
                <input className="field" dir="auto" maxLength={24} value={name} onChange={(e) => setName(e.target.value)} />
                <button type="button" className="btn btn-ghost" disabled={busy || !name.trim() || name === data.profile.name} onClick={() => void patch({ name })}>
                  {t("saveName")}
                </button>
              </div>
            </label>
          </section>

          <section className="panel">
            <div className="grid grid-cols-3 text-center">
              {[
                [t("games"), data.stats.games],
                [t("wins"), data.stats.wins],
                [t("winRate"), `${data.stats.winRate}%`],
              ].map(([label, v]) => (
                <div key={String(label)}>
                  <p className="text-2xl font-black text-gold-soft">{v}</p>
                  <p className="text-xs text-muted">{label}</p>
                </div>
              ))}
            </div>
          </section>

          {data.stats.games > 0 && (
            <section className="panel space-y-2">
              <h2 className="font-bold">{t("byTeam")}</h2>
              <ul className="space-y-1 text-sm">
                {(["mafia", "citizens"] as const).map((k) => (
                  <li key={k} className="flex justify-between">
                    <span>{tc(`team.${k}`)}</span>
                    <span dir="ltr">
                      {data.stats.byTeam[k].wins}/{data.stats.byTeam[k].games} ({pct(data.stats.byTeam[k].games, data.stats.byTeam[k].wins)})
                    </span>
                  </li>
                ))}
              </ul>
              <h2 className="pt-2 font-bold">{t("byRole")}</h2>
              <ul className="space-y-1 text-sm">
                {data.stats.byRole.map((r) => (
                  <li key={r.key} className="flex justify-between">
                    <span>
                      {r.emoji} {roleName(r)}
                    </span>
                    <span dir="ltr">
                      {r.wins}/{r.games} ({pct(r.games, r.wins)})
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="panel space-y-2">
            <h2 className="font-bold">{t("history")}</h2>
            {data.history.length === 0 ? (
              <p className="text-sm text-muted">{t("noHistory")}</p>
            ) : (
              <ul className="space-y-2 text-sm">
                {data.history.map((h) => (
                  <li key={h.id} className="flex items-center justify-between gap-2 rounded-xl bg-navy px-3 py-2">
                    <span>
                      {h.role.emoji} {roleName(h.role)}
                      <span className="block text-xs text-muted">{t("round", { n: h.round, code: h.gameCode })}</span>
                    </span>
                    <span className={h.won ? "font-bold text-green-300" : "font-bold text-red-300"}>
                      {h.won ? t("won") : t("lost")}
                      <span className="block text-xs font-normal text-muted">{h.survived ? t("survived") : t("died")}</span>
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          {!pending && (
            <section className="panel space-y-3">
              <h2 className="font-bold">{t("recoveryTitle")}</h2>
              <p className="text-sm text-muted">{t("recoveryHave")}</p>
              <button type="button" className="btn btn-ghost w-full" disabled={busy} onClick={() => void regen()}>
                {t("recoveryRegen")}
              </button>
            </section>
          )}

          <section className="panel space-y-2">
            <h2 className="font-bold">{t("privacyTitle")}</h2>
            <p className="text-sm text-muted">{t("privacy")}</p>
            <button type="button" className="btn btn-danger w-full" disabled={busy} onClick={() => setConfirm(true)}>
              {t("delete")}
            </button>
          </section>
        </>
      )}
      {confirm && (
        <ConfirmDialog
          message={t("confirmDelete")}
          danger
          onCancel={() => setConfirm(false)}
          onConfirm={() => {
            setConfirm(false);
            void remove();
          }}
        />
      )}
    </div>
  );
}
