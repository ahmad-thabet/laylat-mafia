import { setRequestLocale } from "next-intl/server";
import { Shell } from "@/components/Header";
import { ProfileClient } from "@/components/ProfileClient";

export default async function ProfilePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Shell>
      <ProfileClient />
    </Shell>
  );
}
