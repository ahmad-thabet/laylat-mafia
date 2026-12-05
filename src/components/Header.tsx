"use client";
import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useParams } from "next/navigation";
import { apiFetch, playerKey, readToken } from "@/lib/client";

export function LangToggle() {
  const locale = useLocale();
  const t = useTranslations("common");
  const pathname = usePathname();
  const router = useRouter();
  const params = useParams<{ code?: string }>();
  const next = locale === "ar" ? "en" : "ar";

  function switchTo() {
    router.replace(pathname, { locale: next });
    const code = params?.code;
    const token = code ? readToken(playerKey(code)) : null;
    if (code && token) {
      void apiFetch(`/api/games/${code}/me/locale`, { method: "POST", token, body: { locale: next } }).catch(() => {});
    }
  }

  return (
    <button type="button" onClick={switchTo} className="btn btn-ghost min-h-12 px-4 text-sm" aria-label={t("language")}>
      <span className={locale === "en" ? "text-gold-soft" : "text-muted"}>EN</span>
      <span className="text-muted">|</span>
      <span className={locale === "ar" ? "text-gold-soft" : "text-muted"}>عربي</span>
    </button>
  );
}

export const REPO_URL = "https://github.com/ahmad-thabet/laylat-mafia";
export const APP_VERSION = process.env.NEXT_PUBLIC_APP_VERSION ?? "";

export function ThemeToggle() {
  const t = useTranslations("common");
  const [theme, setTheme] = useState<"light" | "dark">("dark");
  const locale = useLocale();
  // The stored choice wins on every mount and every language switch (the language switch re-renders <html>, which can drop the attribute the inline script set).
  useEffect(() => {
    let stored: string | null = null;
    try {
      stored = localStorage.getItem("mafia:theme");
    } catch {
      /* storage unavailable */
    }
    const cur = stored === "light" || stored === "dark" ? stored : document.documentElement.dataset.theme === "light" ? "light" : "dark";
    document.documentElement.dataset.theme = cur;
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", cur === "light" ? "#f5f1e6" : "#070b16");
    setTheme(cur);
  }, [locale]);
  const toggle = () => {
    const next = theme === "light" ? "dark" : "light";
    setTheme(next);
    document.documentElement.dataset.theme = next;
    try {
      localStorage.setItem("mafia:theme", next);
    } catch {
      /* storage unavailable */
    }
    document.querySelector('meta[name="theme-color"]')?.setAttribute("content", next === "light" ? "#f5f1e6" : "#070b16");
  };
  return (
    <button
      type="button"
      onClick={toggle}
      className="btn btn-ghost btn-icon"
      aria-label={theme === "light" ? t("themeDark") : t("themeLight")}
      title={t("theme")}
    >
      <svg viewBox="0 0 24 24" width="22" height="22" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
        {theme === "light" ? (
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8z" />
        ) : (
          <>
            <circle cx="12" cy="12" r="4" />
            <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
          </>
        )}
      </svg>
    </button>
  );
}

export function GitHubLink() {
  const t = useTranslations("common");
  return (
    <a href={REPO_URL} target="_blank" rel="noopener noreferrer" className="btn btn-ghost btn-icon" aria-label={t("github")} title="GitHub">
      <svg viewBox="0 0 24 24" width="22" height="22" fill="currentColor" aria-hidden>
        <path d="M12 .5a11.5 11.5 0 0 0-3.64 22.41c.58.1.79-.25.79-.56v-2c-3.2.7-3.88-1.37-3.88-1.37-.52-1.33-1.28-1.69-1.28-1.69-1.04-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.69 0-1.26.45-2.28 1.19-3.09-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.17 1.18a11 11 0 0 1 5.77 0c2.2-1.49 3.17-1.18 3.17-1.18.63 1.59.23 2.76.11 3.05.74.81 1.19 1.83 1.19 3.09 0 4.42-2.69 5.39-5.25 5.68.41.36.78 1.06.78 2.14v3.17c0 .31.21.67.8.56A11.5 11.5 0 0 0 12 .5z" />
      </svg>
    </a>
  );
}

export function VersionFooter() {
  const t = useTranslations("common");
  if (!APP_VERSION) return null;
  return (
    <footer className="text-sm text-muted">
      <a href={`${REPO_URL}/releases/tag/v${APP_VERSION}`} target="_blank" rel="noopener noreferrer" dir="ltr" className="inline-flex min-h-12 items-center underline-offset-4 hover:underline" aria-label={`${t("version")} ${APP_VERSION}`}>
        v{APP_VERSION}
      </a>
    </footer>
  );
}

export function Header({ wide = false }: { wide?: boolean }) {
  const t = useTranslations("app");
  return (
    <header className={`mx-auto flex w-full ${wide ? "max-w-[1280px]" : "max-w-md"} items-center justify-between gap-3 px-4 py-3`}>
      <Link href="/" className="flex min-h-12 items-center gap-2 text-lg font-extrabold text-gold-soft">
        <span aria-hidden>♠</span>
        {t("title")}
      </Link>
      <div className="flex items-center gap-2">
        <ThemeToggle />
        <LangToggle />
      </div>
    </header>
  );
}

export function Shell({ children, wide = false }: { children: React.ReactNode; wide?: boolean }) {
  return (
    <>
      <Header wide={wide} />
      <main className={`mx-auto w-full ${wide ? "max-w-[1280px]" : "max-w-md"} px-4 pb-28`}>{children}</main>
    </>
  );
}
