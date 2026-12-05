"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import { apiFetch, playerKey, profileKey, profileOptOutKey, readToken, recoveryPendingKey, writeToken, clearToken } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";
import { CodeBig } from "./QRPanel";

type Info = { exists: boolean; status?: string; playerCount?: number };

export function JoinForm({ code, onJoined }: { code: string; onJoined: () => void }) {
  const t = useTranslations("join");
  const tl = useTranslations("lobby");
  const locale = useLocale();
  const errText = useErrorText();
  const [info, setInfo] = useState<Info | null>(null);
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const tp = useTranslations("profile");
  const [save, setSave] = useState(true);
  const [profile, setProfile] = useState<{ name: string; avatar: string } | null>(null);

  useEffect(() => {
    setSave(readToken(profileOptOutKey) !== "1");
    const tk = readToken(profileKey);
    if (tk) {
      apiFetch<{ profile: { name: string; avatar: string } }>("/api/profile", { token: tk })
        .then((d) => {
          setProfile(d.profile);
          setName((n) => n || d.profile.name);
        })
        .catch(() => clearToken(profileKey));
    }
  }, []);

  useEffect(() => {
    apiFetch<Info>(`/api/games/${code}`)
      .then(setInfo)
      .catch((e) => setError(errText(e)));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [code]);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (save) clearToken(profileOptOutKey);
      else writeToken(profileOptOutKey, "1");
      let profileToken = save ? readToken(profileKey) : null;
      if (save && !profileToken) {
        try {
          const pr = await apiFetch<{ profileToken: string; recoveryCode: string }>("/api/profile", { method: "POST", body: { name } });
          writeToken(profileKey, pr.profileToken);
          writeToken(recoveryPendingKey, pr.recoveryCode);
          profileToken = pr.profileToken;
        } catch {
          /* joining must not depend on the profile */
        }
      }
      const r = await apiFetch<{ playerToken: string }>(`/api/games/${code}/join`, {
        method: "POST",
        body: { name, locale, ...(profileToken ? { profileToken } : {}) },
      });
      writeToken(playerKey(code), r.playerToken);
      onJoined();
    } catch (err) {
      setError(errText(err));
      setBusy(false);
    }
  }

  const blocked = info && (!info.exists || info.status !== "lobby");
  const blockedMsg = info && !info.exists ? errText({ code: "GAME_NOT_FOUND" }) : info?.status === "ended" ? errText({ code: "GAME_ENDED" }) : errText({ code: "GAME_IN_PROGRESS" });

  return (
    <div className="space-y-6 py-6">
      <CodeBig code={code} label={t("codeLabel")} />
      {!info && !error && <div className="skeleton h-12" aria-busy="true">&nbsp;</div>}
      {info?.exists && <p className="text-center text-muted">{tl("playerCount", { count: info.playerCount ?? 0 })}</p>}
      {blocked && (
        <p role="alert" className="panel text-center text-red-300">
          {blockedMsg}
        </p>
      )}
      {info && !blocked && (
        <form onSubmit={submit} className="space-y-4">
          <label className="block">
            <span className="mb-1 block text-sm text-muted">{t("nameLabel")}</span>
            <input className="field" dir="auto" maxLength={24} required autoComplete="off" value={name} onChange={(e) => setName(e.target.value)} placeholder={t("namePlaceholder")} />
          </label>
          <label className="flex min-h-12 items-center gap-3 text-sm">
            <input type="checkbox" className="h-5 w-5" checked={save} onChange={(e) => setSave(e.target.checked)} />
            <span>{tp("joinSave")}</span>
          </label>
          <p className="text-xs text-muted">
            {profile ? <><span className="emoji-font">{profile.avatar}</span> {tp("joinAs", { name: profile.name })}. </> : ""}
            {tp("joinNote")}{" "}
            <Link href="/profile" className="underline">
              {tp("link")}
            </Link>
          </p>
          <button type="submit" className="btn btn-gold w-full" disabled={busy || !name.trim()}>
            {busy ? t("joining") : t("submit")}
          </button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-center text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}
