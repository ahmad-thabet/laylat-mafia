"use client";

import { CollapsibleSection } from "./common";

type Step = { title: string; text: string; points: string[] };

/** Help steps: each step is a collapsible section, collapsed by default. The step number is part of the title. */
export function HelpSteps({ steps, locale, imageAlt }: { steps: Step[]; locale: string; imageAlt: string }) {
  return (
    <>
      {steps.map((s, i) => (
        <CollapsibleSection key={i} id={`step-${i + 1}`} title={s.title}>
          <div className="space-y-3">
            <p className="leading-relaxed">{s.text}</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/help/${locale}/${i + 1}.png`} alt={`${imageAlt}: ${s.title}`} loading="lazy" className={`mx-auto h-auto w-full max-w-[320px] rounded-2xl border border-line ${[4, 5, 11].includes(i) ? "help-shot-dark" : ""}`} />
            {[4, 5, 11].includes(i) && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={`/help/${locale}/light/${i + 1}.png`} alt={`${imageAlt}: ${s.title}`} loading="lazy" className="help-shot-light mx-auto h-auto w-full max-w-[320px] rounded-2xl border border-line" />
            )}
            <ul className="space-y-1.5" role="list">
              {s.points.map((p, j) => (
                <li key={j} className="flex gap-2 leading-relaxed text-muted">
                  <span aria-hidden className="mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full bg-gold text-xs font-black text-ink">{j + 1}</span>
                  <span>{p}</span>
                </li>
              ))}
            </ul>
          </div>
        </CollapsibleSection>
      ))}
    </>
  );
}
