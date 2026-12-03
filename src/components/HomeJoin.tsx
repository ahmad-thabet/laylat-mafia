"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "@/i18n/navigation";
import { isValidCode, normalizeCode } from "@/lib/game-logic";

export function HomeJoin() {
  const t = useTranslations("join");
  const router = useRouter();
  const [code, setCode] = useState("");
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const c = normalizeCode(code);
        if (isValidCode(c)) router.push(`/g/${c}`);
      }}
    >
      <h1 className="text-2xl font-black">{t("title")}</h1>
      <label className="block">
        <span className="mb-1 block text-sm text-muted">{t("codeLabel")}</span>
        <input
          className="field text-center text-2xl font-bold uppercase tracking-[0.3em]"
          dir="ltr"
          maxLength={4}
          autoCapitalize="characters"
          autoComplete="off"
          spellCheck={false}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
        />
      </label>
      <button type="submit" className="btn btn-gold w-full" disabled={!isValidCode(normalizeCode(code))}>
        {t("submit")}
      </button>
    </form>
  );
}
