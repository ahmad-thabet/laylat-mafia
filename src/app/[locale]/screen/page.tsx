import { setRequestLocale } from "next-intl/server";
import { ScreenEntry } from "@/components/ScreenView";

export default async function ScreenEntryPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return <ScreenEntry />;
}
