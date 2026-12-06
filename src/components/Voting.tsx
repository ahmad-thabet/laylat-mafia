"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { apiFetch, ApiClientError } from "@/lib/client";
import { useErrorText } from "@/lib/use-error";
import type { AdminState, MeState } from "@/lib/types";

type Act = (path: string, body?: unknown, method?: string) => Promise<boolean>;

/** Player side: pick who to eliminate. Live counts only, never names. Votes can change until the storyteller closes voting. */
export function VoteCard({ code, token, voting, onChange }: { code: string; token: string; voting: NonNullable<MeState["voting"]>; onChange: () => void }) {
  const t = useTranslations("vote");
  const errText = useErrorText();
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  if (!voting.active) return null;
  const cast = async (targetId: string | null) => {
    setBusy(true);
    setErr(null);
    try {
      await apiFetch(`/api/games/${code}/vote`, { method: "POST", token, body: { targetId } });
      onChange();
    } catch (e) {
      setErr(errText(e instanceof ApiClientError ? e : e));
      onChange();
    } finally {
      setBusy(false);
    }
  };
  const candidates = [...voting.tally].sort((a, b) => a.name.localeCompare(b.name));
  const status = voting.myVote === undefined ? t("notVoted") : voting.myVote === null ? t("youAbstained") : t("youVoted");
  return (
    <section className="panel space-y-3" aria-label={t("title")} data-testid="vote-card">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">{t("title")}</h2>
        <span className={`rounded-full px-3 py-0.5 text-sm font-bold ${voting.open ? "bg-gold/20 text-gold-soft" : "bg-navy text-muted"}`}>
          {voting.open ? t("open") : t("closed")}
        </span>
      </div>
      <p className="text-sm text-muted" aria-live="polite">
        {t("progress", { voted: voting.voted, total: voting.eligible })} · {voting.canVote ? status : ""}
      </p>
      <ul className="space-y-2">
        {candidates.map((c) => {
          const mine = voting.myVote === c.id;
          return (
            <li key={c.id}>
              <button
                type="button"
                aria-pressed={mine}
                disabled={!voting.canVote || busy}
                onClick={() => void cast(c.id)}
                className={`btn w-full justify-between ${mine ? "btn-gold" : "btn-ghost"}`}
              >
                <span dir="auto" className="truncate">{mine ? "✓ " : ""}{c.name}</span>
                <span className="text-sm" aria-label={t("votesCount", { count: c.count })}>{c.count}</span>
              </button>
            </li>
          );
        })}
      </ul>
      {voting.abstain && voting.canVote && (
        <button type="button" aria-pressed={voting.myVote === null} disabled={busy} onClick={() => void cast(null)} className={`btn w-full ${voting.myVote === null ? "btn-gold" : "btn-ghost"}`}>
          {voting.myVote === null ? "✓ " : ""}{t("abstain")}
        </button>
      )}
      {err && <p role="alert" className="text-sm text-red-300">{err}</p>}
    </section>
  );
}

/** Storyteller side: switches for the add-on. Used in the lobby and, collapsed, on the dashboard. */
export function VotingSettings({ voting, act }: { voting: AdminState["voting"]; act: Act }) {
  const t = useTranslations("vote");
  const row = (label: string, checked: boolean, onClick: () => void, id: string) => (
    <div className="flex items-center justify-between gap-3">
      <span className="text-sm">{label}</span>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        data-testid={id}
        onClick={onClick}
        className={`btn min-h-12 px-4 text-sm ${checked ? "bg-green-800 text-green-50" : "btn-ghost"}`}
      >
        {checked ? t("on") : t("off")}
      </button>
    </div>
  );
  return (
    <div className="space-y-2">
      {row(t("enable"), voting.enabled, () => void act("voting", { enabled: !voting.enabled }, "PUT"), "voting-enable")}
      {voting.enabled && row(t("allowAbstain"), voting.abstain, () => void act("voting", { abstain: !voting.abstain }, "PUT"), "voting-abstain")}
      <p className="text-xs text-muted">{t("hint")}</p>
    </div>
  );
}

/** Storyteller side during a round: open and close voting, see names, eliminate the leader. */
export function VotingPanel({ voting, act, onEliminate }: { voting: AdminState["voting"]; act: Act; onEliminate: (id: string) => void }) {
  const t = useTranslations("vote");
  if (!voting.enabled) {
    return (
      <details className="panel" data-testid="voting-panel">
        <summary className="min-h-12 cursor-pointer py-2 font-bold">{t("title")}</summary>
        <VotingSettings voting={voting} act={act} />
      </details>
    );
  }
  const leader = voting.leaders.length === 1 ? voting.tally.find((x) => x.id === voting.leaders[0]) : undefined;
  return (
    <section className="panel space-y-3" aria-label={t("title")} data-testid="voting-panel">
      <div className="flex items-center justify-between gap-2">
        <h2 className="font-bold">{t("title")}</h2>
        {voting.active && (
          <span className={`rounded-full px-3 py-0.5 text-sm font-bold ${voting.open ? "bg-gold/20 text-gold-soft" : "bg-navy text-muted"}`}>
            {voting.open ? t("open") : t("closed")}
          </span>
        )}
      </div>
      {voting.open ? (
        <button type="button" className="btn btn-danger w-full" onClick={() => void act("voting/close")}>{t("close")}</button>
      ) : (
        <button type="button" className="btn btn-gold w-full" onClick={() => void act("voting/open")}>{voting.active ? t("reopen") : t("start")}</button>
      )}
      {voting.active && (
        <>
          <p className="text-sm text-muted" aria-live="polite">
            {t("progress", { voted: voting.voted, total: voting.eligible })}
            {voting.abstained > 0 ? ` · ${t("abstainedCount", { count: voting.abstained })}` : ""}
          </p>
          <ul className="space-y-1.5">
            {voting.tally.map((x) => (
              <li key={x.id} className={`rounded-lg border px-3 py-2 text-sm ${voting.leaders.includes(x.id) ? "border-gold bg-gold/10" : "border-line bg-navy"}`}>
                <div className="flex items-center justify-between gap-2">
                  <span dir="auto" className="truncate font-semibold">{x.name}</span>
                  <span className="font-black">{x.count}</span>
                </div>
                {x.voters && x.voters.length > 0 && <p dir="auto" className="mt-0.5 text-xs text-muted">{x.voters.join(", ")}</p>}
              </li>
            ))}
          </ul>
          {voting.missing && voting.missing.length > 0 && (
            <p dir="auto" className="text-xs text-muted">{t("missing")}: {voting.missing.join(", ")}</p>
          )}
          {!voting.open && voting.tie && <p role="status" className="text-sm font-bold text-amber-300">{t("tie")}</p>}
          {!voting.open && leader && (
            <button type="button" className="btn btn-danger w-full" onClick={() => onEliminate(leader.id)}>
              {t("eliminate", { name: leader.name })}
            </button>
          )}
        </>
      )}
      <details>
        <summary className="min-h-12 cursor-pointer py-2 text-sm font-bold text-muted">{t("settings")}</summary>
        <VotingSettings voting={voting} act={act} />
      </details>
    </section>
  );
}
