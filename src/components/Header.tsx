"use client";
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

export function Header() {
  const t = useTranslations("app");
  return (
    <header className="mx-auto flex w-full max-w-md items-center justify-between gap-3 px-4 py-3">
      <Link href="/" className="flex min-h-12 items-center gap-2 text-lg font-extrabold text-gold-soft">
        <span aria-hidden>♠</span>
        {t("title")}
      </Link>
      <LangToggle />
    </header>
  );
}

export function Shell({ children }: { children: React.ReactNode }) {
  return (
    <>
      <Header />
      <main className="mx-auto w-full max-w-md px-4 pb-28">{children}</main>
    </>
  );
}
