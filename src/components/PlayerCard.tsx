"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { roleDesc, roleName, type RoleCard } from "@/lib/types";
import { readableOn } from "@/lib/contrast";
import { vibrate } from "@/lib/client";

const AUTO_HIDE_MS = 10_000;

export function PlayerCard({ role, alive, dealKey }: { role: RoleCard; alive: boolean; dealKey: string }) {
  const t = useTranslations("card");
  const locale = useLocale();
  const [revealed, setRevealed] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clear = () => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
  };

  // New deal (new round or restart): flip back face down.
  useEffect(() => {
    clear();
    setRevealed(false);
    vibrate(80);
  }, [dealKey]);

  useEffect(() => clear, []);

  const toggle = useCallback(() => {
    clear();
    setRevealed((r) => {
      const next = !r;
      if (next) {
        vibrate(40);
        timer.current = setTimeout(() => setRevealed(false), AUTO_HIDE_MS);
      }
      return next;
    });
  }, []);

  // Role text sits on the cream card face; darken brand colors that fail WCAG 4.5:1 there.
  const textColor = readableOn(role.color, "#fffdf6");

  return (
    <div className="mx-auto w-full max-w-[19rem]">
      <button
        type="button"
        onClick={toggle}
        aria-pressed={revealed}
        aria-label={revealed ? t("tapToHide") : t("tapToReveal")}
        className={`card-scene block aspect-[5/7] w-full text-start ${alive ? "" : "opacity-50 grayscale"}`}
      >
        <div className="card-inner" data-revealed={revealed}>
          <div className="card-face card-back" aria-hidden={revealed}>
            <span className="text-7xl text-gold" aria-hidden>
              ♠
            </span>
          </div>
          <div
            className="card-face card-front flex flex-col items-center justify-between p-5 text-center"
            style={{ background: `linear-gradient(160deg, #fffdf6, #efe6cf)`, border: `4px solid ${role.color}`, color: "#1a1a1a" }}
            aria-hidden={!revealed}
          >
            <span className="self-start text-sm font-bold uppercase tracking-wide" style={{ color: textColor }}>
              {t("yourRole")}
            </span>
            <span className="text-8xl" aria-hidden>
              {role.emoji}
            </span>
            <div>
              <h2 className="text-3xl font-black" style={{ color: textColor }}>
                {roleName(role, locale)}
              </h2>
              <p className="mt-2 text-sm leading-relaxed text-neutral-800">{roleDesc(role, locale)}</p>
            </div>
          </div>
        </div>
      </button>
      <p className="mt-3 text-center text-sm text-muted">{revealed ? t("hidesIn") : t("tapToReveal")}</p>
    </div>
  );
}
