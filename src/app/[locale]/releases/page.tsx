import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Shell } from "@/components/Header";
import { ReleaseList, type ReleaseItem } from "@/components/ReleaseList";

const RELEASES_URL = "https://github.com/ahmad-thabet/laylat-mafia/releases";

export default async function ReleasesPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("releases");
  const items = t.raw("items") as ReleaseItem[];
  return (
    <Shell>
      <div className="space-y-5 py-4">
        <Link href="/" className="btn btn-ghost">{t("back")}</Link>
        <h1 className="text-2xl font-black text-gold-soft">{t("title")}</h1>
        <p className="leading-relaxed text-muted">{t("intro")}</p>
        <ReleaseList items={items} />
        <a href={RELEASES_URL} target="_blank" rel="noopener noreferrer" className="btn btn-ghost w-full">{t("githubNote")}</a>
      </div>
    </Shell>
  );
}
