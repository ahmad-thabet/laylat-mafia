"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { apiFetch } from "@/lib/client";
import { isValidCode, normalizeCode } from "@/lib/game-logic";
import { IdentityChip } from "./IdentityChip";

interface Saved {
  code: string;
  role: "st" | "player";
}

export function HomeClient() {
  const t = useTranslations("home");
  const tc = useTranslations("common");
  const tp = useTranslations("profile");
  const router = useRouter();
  const [code, setCode] = useState("");
  const [saved, setSaved] = useState<Saved[]>([]);
  const [open, setOpen] = useState(true);

  useEffect(() => {
    try {
      if (localStorage.getItem("mafia:seen-howto")) setOpen(false);
      else localStorage.setItem("mafia:seen-howto", "1");
      const found: Saved[] = [];
      for (let i = 0; i < localStorage.length; i++) {
        const m = /^mafia:([A-Z0-9]{4}):(st|player)$/.exec(localStorage.key(i) ?? "");
        if (m) found.push({ code: m[1], role: m[2] as "st" | "player" });
      }
      // Keep only games that still exist and have not ended.
      void Promise.all(
        found.map(async (s) => {
          const info = await apiFetch<{ exists: boolean; status?: string }>(`/api/games/${s.code}`).catch(() => null);
          if (info?.exists && info.status !== "ended") return s;
          if (info && (!info.exists || info.status === "ended")) {
            localStorage.removeItem(`mafia:${s.code}:${s.role}`);
          }
          return null;
        }),
      ).then((r) => setSaved(r.filter((x): x is Saved => x !== null)));
    } catch {
      /* storage unavailable */
    }
  }, []);

  const go = (e: React.FormEvent) => {
    e.preventDefault();
    const c = normalizeCode(code);
    if (isValidCode(c)) router.push(`/g/${c}`);
  };

  const sections: [string, string][] = [
    ["howGoalTitle", "howGoal"],
    ["howRolesTitle", "howRoles"],
    ["howFlowTitle", "howFlow"],
    ["howWinTitle", "howWin"],
    ["howStoryTitle", "howStory"],
  ];

  return (
    <div className="space-y-6">
      {saved.map((s) => (
        <section key={s.code + s.role} className="panel border-gold/60" aria-label={t("resumeTitle")}>
          <h2 className="font-bold text-gold-soft">{t("resumeTitle")}</h2>
          <p className="mt-1 text-muted">
            {s.role === "st" ? t("resumeAsStoryteller", { code: s.code }) : t("resumeAsPlayer", { code: s.code })}
          </p>
          <Link href={`/g/${s.code}`} className="btn btn-gold mt-3 w-full">
            {t("resume")}
          </Link>
        </section>
      ))}

      <div className="space-y-3 pt-2">
        <Link href="/create" className="btn btn-gold w-full text-lg">
          {tc("createGame")}
        </Link>
        <p className="text-center text-sm text-muted">{t("or")}</p>
        <form onSubmit={go} className="flex gap-3">
          <input
            className="field text-center text-xl font-bold uppercase tracking-[0.3em]"
            dir="ltr"
            inputMode="text"
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            maxLength={4}
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder={t("codePlaceholder")}
            aria-label={t("codePlaceholder")}
          />
          <button type="submit" className="btn btn-ghost whitespace-nowrap" disabled={!isValidCode(normalizeCode(code))}>
            {tc("joinGame")}
          </button>
        </form>
        <IdentityChip />
        <Link href="/screen" className="btn btn-ghost w-full">
          {t("tvScreen")}
        </Link>
        <Link href="/help" className="btn btn-ghost w-full">
          {t("help")}
        </Link>
        <Link href="/releases" className="btn btn-ghost w-full">
          {t("whatsNew")}
        </Link>
      </div>

      <details className="panel" open={open} onToggle={(e) => setOpen((e.target as HTMLDetailsElement).open)}>
        <summary className="flex min-h-12 cursor-pointer items-center font-bold text-gold-soft">{t("howTitle")}</summary>
        <div className="mt-2 space-y-4">
          {sections.map(([h, b]) => (
            <div key={h}>
              <h3 className="font-semibold">{t(h)}</h3>
              <p className="mt-1 leading-relaxed text-muted">{t(b)}</p>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
