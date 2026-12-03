import { setRequestLocale } from "next-intl/server";
import { Shell } from "@/components/Header";
import { HomeJoin } from "@/components/HomeJoin";

export default async function JoinPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Shell>
      <div className="py-6">
        <HomeJoin />
      </div>
    </Shell>
  );
}
