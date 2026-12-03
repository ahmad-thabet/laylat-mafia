"use client";
import { useTranslations } from "next-intl";
import { ApiClientError } from "./client";

export function useErrorText() {
  const t = useTranslations("errors");
  return (e: unknown) => {
    const code = e instanceof ApiClientError ? e.code : "INTERNAL";
    return t.has(code) ? t(code) : t("INTERNAL");
  };
}

export function useResultLabel() {
  const t = useTranslations("card");
  return (w: "mafia" | "citizens" | "none" | null | undefined) =>
    w === "mafia" ? t("resultMafia") : w === "citizens" ? t("resultCitizens") : t("resultNone");
}
