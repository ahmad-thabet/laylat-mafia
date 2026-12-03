import { getTranslations, setRequestLocale } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { Shell } from "@/components/Header";

// Locales that have annotated screenshots in public/help/<locale>/.
const HELP_IMAGES = ["ar", "en"];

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
        {steps.map((s, i) => (
          <section key={i} className="panel space-y-3" aria-labelledby={`step-${i + 1}`}>
            <h2 id={`step-${i + 1}`} className="text-lg font-bold text-gold-soft">{s.title}</h2>
            <p className="leading-relaxed">{s.text}</p>
            {HELP_IMAGES.includes(locale) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/help/${locale}/${i + 1}.png`} alt={s.title} loading="lazy" className="mx-auto h-auto w-full max-w-[320px] rounded-2xl border border-line" />
            )}
            <ol className="space-y-1.5">
              {s.points.map((p, j) => (
                <li key={j} className="flex gap-2 leading-relaxed text-muted">
                  <span className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gold text-xs font-black text-ink">{j + 1}</span>
                  <span>{p}</span>
                </li>
              ))}
            </ol>
          </section>
        ))}
      </div>
    </Shell>
  );
}
