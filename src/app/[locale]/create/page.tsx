import { setRequestLocale } from "next-intl/server";
import { Shell } from "@/components/Header";
import { CreateForm } from "@/components/CreateForm";

export default async function CreatePage({ params }: { params: Promise<{ locale: string }> }) {
  const { locale } = await params;
  setRequestLocale(locale);
  return (
    <Shell>
      <div className="py-6">
        <CreateForm />
      </div>
    </Shell>
  );
}
