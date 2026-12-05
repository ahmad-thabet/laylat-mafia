import type { Metadata } from "next";
import { setRequestLocale } from "next-intl/server";
import { Shell } from "@/components/Header";
import { AdminClient } from "@/components/AdminClient";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminPage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Shell wide>
      <AdminClient />
    </Shell>
  );
}
