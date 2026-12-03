"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { clearToken, playerKey, readToken, stKey } from "@/lib/client";
import { JoinForm } from "./JoinForm";
import { PlayerView } from "./PlayerView";
import { StorytellerView } from "./StorytellerView";

type Mode = { kind: "loading" } | { kind: "st"; token: string } | { kind: "player"; token: string } | { kind: "join" };

/** Smart router for /g/[code]: storyteller dashboard, player screens, or the join form. */
export function GameRouter({ code }: { code: string }) {
  const [mode, setMode] = useState<Mode>({ kind: "loading" });
  const t = useTranslations("common");

  const resolve = () => {
    const st = readToken(stKey(code));
    if (st) return setMode({ kind: "st", token: st });
    const p = readToken(playerKey(code));
    if (p) return setMode({ kind: "player", token: p });
    setMode({ kind: "join" });
  };
  useEffect(resolve, [code]); // eslint-disable-line react-hooks/exhaustive-deps

  const invalid = (key: string) => {
    clearToken(key);
    resolve();
  };

  if (mode.kind === "loading") {
    return (
      <div className="space-y-3 py-6" aria-busy="true" aria-label={t("loading")}>
        <div className="skeleton h-24" />
        <div className="skeleton h-48" />
      </div>
    );
  }
  if (mode.kind === "st") return <StorytellerView code={code} token={mode.token} onInvalid={() => invalid(stKey(code))} />;
  if (mode.kind === "player") return <PlayerView code={code} token={mode.token} onInvalid={() => invalid(playerKey(code))} />;
  return <JoinForm code={code} onJoined={resolve} />;
}
