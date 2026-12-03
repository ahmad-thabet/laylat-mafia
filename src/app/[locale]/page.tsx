import { setRequestLocale, getTranslations } from "next-intl/server";
import { GitHubLink, Shell, VersionFooter } from "@/components/Header";
import { HomeClient } from "@/components/HomeClient";

export default async function Home({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("app");
  return (
    <Shell>
      <div className="py-8 text-center">
        <div className="text-6xl text-gold" aria-hidden>
          ♠
        </div>
        <h1 className="mt-2 text-4xl font-black text-gold-soft">{t("title")}</h1>
        <p className="mt-2 text-muted">{t("tagline")}</p>
      </div>
      <HomeClient />
      <div className="mt-8 flex items-center justify-center gap-3">
        <GitHubLink />
        <VersionFooter />
      </div>
    </Shell>
  );
}
