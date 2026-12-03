"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { apiFetch, playerKey, writeToken } from "@/lib/client";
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
      const r = await apiFetch<{ playerToken: string }>(`/api/games/${code}/join`, { method: "POST", body: { name, locale } });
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
