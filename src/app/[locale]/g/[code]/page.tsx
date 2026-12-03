import { setRequestLocale } from "next-intl/server";
import { Shell } from "@/components/Header";
import { GameRouter } from "@/components/GameRouter";

export default async function GamePage({ params }: { params: Promise<{ locale: string; code: string }> }) {
  const { locale, code } = await params;
  setRequestLocale(locale);
  return (
    <Shell>
      <GameRouter code={code.toUpperCase()} />
    </Shell>
  );
}
