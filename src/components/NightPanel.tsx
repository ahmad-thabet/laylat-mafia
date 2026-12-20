"use client";
import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { roleName, type AdminState, type NightSlotName } from "@/lib/types";

type Act = (path: string, body?: unknown, method?: string) => Promise<boolean>;
type Ask = (message: string, run: () => void, danger?: boolean) => void;

const sel = "w-full rounded-xl border border-line bg-navy px-3 py-3 text-base";

export function wakeLabel(data: AdminState, key: string, t: ReturnType<typeof useTranslations>, locale: string) {
  if (key === "mafia") return t("groupMafia");
  const r = data.roles.find((x) => x.key === key);
  return r ? roleName(r, locale) : key;
}

/** Wake-order editor: groups wake together, arrows reorder (no drag on phones). */
export function WakeOrderEditor({ data, act }: { data: AdminState; act: Act }) {
  const t = useTranslations("dash");
  const locale = useLocale();
  const groups = data.wakeOrder;
  const save = (g: string[][]) => void act("/wake-order", { groups: g }, "PUT");
  const move = (i: number, d: -1 | 1) => {
    const g = groups.map((x) => [...x]);
    [g[i], g[i + d]] = [g[i + d], g[i]];
    save(g);
  };
  const merge = (i: number) => {
    const g = groups.map((x) => [...x]);
    g.splice(i, 2, [...g[i], ...g[i + 1]]);
    save(g);
  };
  const split = (i: number) => {
    const g = groups.map((x) => [...x]);
    g.splice(i, 1, ...groups[i].map((k) => [k]));
    save(g);
  };
  return (
    <details className="panel" data-testid="wake-order">
      <summary className="min-h-12 cursor-pointer py-2 font-bold">{t("wakeOrder")}</summary>
      <p className="mb-2 text-sm text-muted">{t("wakeOrderHint")}</p>
      <ol className="space-y-2">
        {groups.map((g, i) => (
          <li key={g.join("+")} className="rounded-xl border border-line bg-navy p-2">
            <p className="mb-2 font-semibold">
              {i + 1}. {g.map((k) => wakeLabel(data, k, t, locale)).join(" + ")}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" className="btn btn-ghost min-h-12 px-3 text-sm" disabled={i === 0} aria-label={t("moveUp")} onClick={() => move(i, -1)}>▲</button>
              <button type="button" className="btn btn-ghost min-h-12 px-3 text-sm" disabled={i === groups.length - 1} aria-label={t("moveDown")} onClick={() => move(i, 1)}>▼</button>
              {i < groups.length - 1 && (
                <button type="button" className="btn btn-ghost min-h-12 px-3 text-sm" onClick={() => merge(i)}>{t("mergeNext")}</button>
              )}
              {g.length > 1 && (
                <button type="button" className="btn btn-ghost min-h-12 px-3 text-sm" onClick={() => split(i)}>{t("split")}</button>
              )}
            </div>
          </li>
        ))}
      </ol>
    </details>
  );
}

/** Night log: one card per wake group, then commit. Storyteller only. */
export function NightPanel({ data, act, ask }: { data: AdminState; act: Act; ask: Ask }) {
  const t = useTranslations("dash");
  const locale = useLocale();
  const night = data.night;
  const [open, setOpen] = useState(true);
  if (!night) return null;
  const alive = data.players.filter((p) => p.alive);
  const inGroup = (g: string[]) => night.slots.filter((s) => g.includes(s.roleKey) || (g.includes("mafia") && (s.slot === "kill" || s.slot === "silence")));

  const set = (slot: NightSlotName, actorId: string, value: string) => {
    if (value === "") return void act("/night/actions", { slot, actorId }, "DELETE");
    const targetId = value === "skip" ? null : value;
    const repeat = slot === "protect" && targetId && night.lastProtect.some((x) => x.actorId === actorId && x.targetId === targetId);
    const run = (override: boolean) => void act("/night/actions", { slot, actorId, targetId, override }, "POST");
    if (repeat) ask(t("repeatWarn") + " " + t("repeatOverride") + "?", () => run(true), false);
    else run(false);
  };

  const r = night.result;
  const cause = (c: "kill" | "shot" | "miss", name: string) => (c === "kill" ? t("diedKill", { name }) : c === "shot" ? t("diedShot", { name }) : t("diedMiss", { name }));

  return (
    <section className="panel space-y-3" aria-label={t("night")} data-testid="night-log">
      <h2 className="font-bold">
        <button type="button" aria-expanded={open} onClick={() => setOpen((o) => !o)} className="flex min-h-12 w-full items-center justify-between gap-2 text-start font-bold">
          <span>{t("night")} {night.number}</span>
          <span aria-hidden className="inline-block text-muted rtl:-scale-x-100">{open ? "▾" : "▸"}</span>
        </button>
      </h2>
      {open && (
        <>
      {night.state === "open" &&
        data.wakeGroups.map((g) => {
          const slots = inGroup(g);
          if (!slots.length) return null;
          return (
            <div key={g.join("+")} className="space-y-2 rounded-xl border border-line bg-navy p-3">
              <p className="text-sm font-semibold text-gold-soft">{g.map((k) => wakeLabel(data, k, t, locale)).join(" + ")}</p>
              {slots.map((s) => (
                <label key={s.slot + s.actorId} className="block space-y-1 text-sm">
                  <span>
                    {t(`slot_${s.slot}`)}: <b dir="auto">{s.actorName}</b>
                  </span>
                  <select
                    className={sel}
                    aria-label={`${t(`slot_${s.slot}`)} ${s.actorName}`}
                    value={s.skipped ? "skip" : (s.targetId ?? "")}
                    onChange={(e) => set(s.slot, s.actorId, e.target.value)}
                  >
                    <option value="">{t("pickTargetFor")}</option>
                    <option value="skip">{t("skip")}</option>
                    {alive.filter((p) => !((s.slot === "check" || s.slot === "shoot") && p.id === s.actorId)).map((p) => (
                      <option key={p.id} value={p.id}>{p.name}</option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          );
        })}
      {night.state === "open" && (
        <div className="sticky bottom-20 z-20">
          <button type="button" className="btn btn-gold w-full text-lg" disabled={!night.complete} onClick={() => ask(t("commitHint"), () => void act("/night/commit"), false)}>
            {t("commit")}
          </button>
          {!night.complete && <p className="mt-1 text-center text-xs text-muted">{t("commitMissing")}</p>}
        </div>
      )}
      {night.state !== "open" && r && (
        <div className="space-y-2" data-testid="night-result">
          <p className="text-sm font-bold text-amber-200">{t("nightResult")}</p>
          <ul className="space-y-1 text-sm">
            {r.deaths.length === 0 && <li>{t("deathsNone")}</li>}
            {r.deaths.map((d) => (<li key={d.id}>☠️ {cause(d.cause, d.name)}</li>))}
            {r.silenced.map((x) => (<li key={x.id}>🤐 {t("silencedTonight", { name: x.name })}</li>))}
            {r.saved.map((x) => (<li key={x.id}>🩺 {t("savedBy", { name: x.name })}</li>))}
            {r.shots.filter((x) => x.outcome === "blocked").map((x) => (<li key={x.targetId}>🎯 {t("blocked", { name: x.sniperName })}</li>))}
            {r.detective.map((x) => (
              <li key={x.actorId}>🕵️ {t("detectiveSays", { name: x.actorName, target: x.targetName, answer: x.isMafia ? t("isMafia") : t("notMafia") })}</li>
            ))}
          </ul>
          {night.canUndo ? (
            <div className="space-y-2">
              <button type="button" className="btn btn-gold w-full" onClick={() => ask(t("revealHint"), () => void act("/night/reveal"), false)}>
                {t("reveal")}
              </button>
              <button type="button" className="btn btn-ghost w-full" onClick={() => ask(t("undoHint"), () => void act("/night/undo"), false)}>
                {t("undo")}
              </button>
            </div>
          ) : (
            <p className="text-xs text-muted">{t("revealed")}</p>
          )}
        </div>
      )}
        </>
      )}
    </section>
  );
}
