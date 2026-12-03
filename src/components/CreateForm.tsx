"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { apiFetch, stKey, writeToken } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";

export function CreateForm() {
  const t = useTranslations("create");
  const locale = useLocale();
  const router = useRouter();
  const errText = useErrorText();
  const [name, setName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await apiFetch<{ code: string; storytellerToken: string }>("/api/games", {
        method: "POST",
        body: { storytellerName: name, locale },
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
      {error && (
        <p role="alert" className="text-red-400">
          {error}
        </p>
      )}
      <button type="submit" className="btn btn-gold w-full" disabled={busy || !name.trim()}>
        {busy ? t("creating") : t("submit")}
      </button>
    </form>
  );
}
