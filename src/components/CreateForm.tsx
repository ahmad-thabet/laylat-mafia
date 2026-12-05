"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { apiFetch, clearToken, profileKey, readToken, stKey, writeToken } from "@/lib/client";
import { VerifiedBadge } from "./common";
import { useErrorText } from "@/lib/use-error";

export function CreateForm() {
  const t = useTranslations("create");
  const locale = useLocale();
  const router = useRouter();
  const errText = useErrorText();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  // Signed in: the storyteller name comes from the profile and is not typed.
  const [me, setMe] = useState<{ name: string; avatar: string; verified?: boolean; token: string } | null>(null);
  useEffect(() => {
    const tk = readToken(profileKey);
    if (!tk) return;
    apiFetch<{ profile: { name: string; avatar: string; verified?: boolean } }>("/api/profile", { token: tk })
      .then((d) => setMe({ ...d.profile, token: tk }))
      .catch(() => clearToken(profileKey));
  }, []);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ code: string; storytellerToken: string }>("/api/games", {
        method: "POST",
        body: me ? { profileToken: me.token, locale } : { storytellerName: name, locale },
      });
      writeToken(stKey(r.code), r.storytellerToken);
      router.push(`/g/${r.code}`);
    } catch (err) {
      setError(errText(err));
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-4">
      <h1 className="text-2xl font-black">{t("title")}</h1>
      {me ? (
        <p className="panel flex items-center gap-2" data-testid="create-signed-in">
          <span aria-hidden className="emoji-font text-xl">{me.avatar}</span>
          <span className="min-w-0 flex-1">
            <bdi className="block truncate font-bold">{me.name}</bdi>
            <span className="block text-xs text-muted">{t("signedInAs", { name: me.name })}</span>
          </span>
          {me.verified && <VerifiedBadge className="h-5 w-5" />}
        </p>
      ) : (
      <label className="block">
        <span className="mb-1 block text-sm text-muted">{t("nameLabel")}</span>
        <input
          className="field"
          dir="auto"
          value={name}
          onChange={(e) => setName(e.target.value)}
          maxLength={24}
          required
          autoComplete="off"
          placeholder={t("namePlaceholder")}
        />
      </label>
      )}
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-gold w-full" disabled={busy || (!me && !name.trim())}>
        {busy ? t("creating") : t("submit")}
      </button>
    </form>
  );
}
