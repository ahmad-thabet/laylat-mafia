"use client";

import { CollapsibleSection } from "./common";

export type ReleaseItem = { version: string; date: string; title: string; summary: string; points: string[] };

/** Release notes: each release is a collapsible section. The latest (first) is open by default. */
export function ReleaseList({ items }: { items: ReleaseItem[] }) {
  return (
    <>
      {items.map((r, i) => (
        <CollapsibleSection key={r.version} id={`release-${r.version.replace(/\./g, "-")}`} title={`v${r.version} · ${r.title}`} summary={r.date} defaultOpen={i === 0}>
          <div className="space-y-2">
            <p className="leading-relaxed">{r.summary}</p>
            {r.points.length > 0 && (
              <ul className="list-disc space-y-1.5 ps-5 text-muted" role="list">
                {r.points.map((p, j) => (
                  <li key={j} className="leading-relaxed">{p}</li>
                ))}
              </ul>
            )}
          </div>
        </CollapsibleSection>
      ))}
    </>
  );
}
