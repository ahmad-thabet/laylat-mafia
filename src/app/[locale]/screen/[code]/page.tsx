import { setRequestLocale } from "next-intl/server";
import { ScreenView } from "@/components/ScreenView";

export default async function ScreenPage({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  return <ScreenView code={code.toUpperCase()} />;
}
