"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { EMOJI_GROUPS } from "@/lib/avatars";
import { mayNotRenderOnOldPhones, validateEmoji } from "@/lib/emoji";

/** Curated emoji grid plus a custom one-emoji field with live preview (v0.14). */
export function EmojiPicker(props: { value: string; onPick: (emoji: string) => void }) {
  const t = useTranslations("profile");
  const [custom, setCustom] = useState(false);
  const [text, setText] = useState("");
  const check = text ? validateEmoji(text) : null;
  const preview = check?.ok ? check.emoji : null;
  const curated = EMOJI_GROUPS.some((g) => g.emoji.includes(props.value));
  return (
    <div className="space-y-3">
      {!curated && (
        <p className="text-sm text-muted">
          {t("currentEmoji")}: <span className="emoji-font text-2xl align-middle">{props.value}</span>
        </p>
      )}
      {EMOJI_GROUPS.map((g) => (
        <div key={g.key}>
          <p className="mb-1 text-xs text-muted">{t(`emojiGroup_${g.key}`)}</p>
          <div className="grid grid-cols-8 gap-1" role="group" aria-label={t(`emojiGroup_${g.key}`)}>
            {g.emoji.map((a) => (
              <button
                key={a}
                type="button"
                aria-label={a}
                aria-pressed={props.value === a}
                onClick={() => props.onPick(a)}
                className={`emoji-font flex min-h-11 min-w-11 items-center justify-center rounded-lg text-2xl ${
                  props.value === a ? "bg-gold/30 ring-2 ring-gold" : ""
                }`}
              >
                {a}
              </button>
            ))}
          </div>
        </div>
      ))}
      {!custom ? (
        <button type="button" className="btn btn-ghost w-full" onClick={() => setCustom(true)}>
          {t("otherEmoji")}
        </button>
      ) : (
        <div className="space-y-2">
          <div className="flex items-center gap-3">
            <input
              className="field emoji-font flex-1 text-center text-2xl"
              dir="auto"
              aria-label={t("otherEmoji")}
              value={text}
              maxLength={48}
              onChange={(e) => setText(e.target.value)}
              placeholder="🙂"
            />
            <span role="status" aria-label={t("emojiPreview")} className="emoji-font w-10 text-center text-3xl">
              {preview ?? "❔"}
            </span>
          </div>
          {check && !check.ok && text.trim() !== "" && (
            <p role="alert" className="text-sm text-red-400">
              {check.error === "not_emoji" ? t("emojiNotEmoji") : t("emojiOneOnly")}
            </p>
          )}
          {preview && mayNotRenderOnOldPhones(preview) && <p className="text-sm text-amber-300">{t("emojiOldPhones")}</p>}
          <button
            type="button"
            className="btn btn-gold w-full"
            disabled={!preview}
            onClick={() => {
              if (!preview) return;
              props.onPick(preview);
              setText("");
              setCustom(false);
            }}
          >
            {t("useEmoji")}
          </button>
        </div>
      )}
    </div>
  );
}
