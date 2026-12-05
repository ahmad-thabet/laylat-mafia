import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Shell } from "@/components/Header";
import { HelpSteps } from "@/components/HelpSteps";

type Step = { title: string; text: string; points: string[] };

export default async function HelpPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  const t = await getTranslations("help");
  const steps = t.raw("steps") as Step[];
  return (
    <Shell>
      <div className="space-y-5 py-4">
        <Link href="/" className="btn btn-ghost">{t("back")}</Link>
        <h1 className="text-2xl font-black text-gold-soft">{t("title")}</h1>
        <p className="leading-relaxed text-muted">{t("intro")}</p>
        <HelpSteps steps={steps} locale={locale} imageAlt={t("imageAlt")} />
      </div>
    </Shell>
  );
}
