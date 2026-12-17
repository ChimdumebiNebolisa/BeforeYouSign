"use client";

import { ArrowRight, BookOpen, ChevronDown } from "lucide-react";
import type { EvidenceNavigationTarget } from "@/lib/analysis/api-schema";
import { isClickableGroundedEvidence } from "@/lib/analysis/evidence-click";
import { rankedClauses, type ClauseReview } from "@/lib/analysis/schema";

export function ClauseReviewPanel({ review, onOpenEvidence, source, showAll }: {
  review: ClauseReview;
  onOpenEvidence: (target: EvidenceNavigationTarget) => void;
  source?: string;
  showAll?: () => void;
}) {
  const overview = Boolean(showAll);
  const items = overview ? rankedClauses(review).slice(0, 3) : review.clauses;
  return (
    <section className="min-w-0 space-y-4 [overflow-wrap:anywhere]">
      <div>
        <p className="text-xs font-semibold uppercase tracking-widest text-muted-foreground">AI lease review</p>
        <h2 className="mt-1 font-[family-name:var(--font-headline)] text-2xl font-bold text-foreground">
          {overview ? "Your lease at a glance" : "Clause walkthrough"}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-muted-foreground">
          {overview ? "Start with the terms that could affect you most." : "Open any term to read its meaning and check the original wording."}
          {" "}{review.reviewed} of {review.total} text passages reviewed. AI can make mistakes.
        </p>
        {review.incompletePages.length > 0 && (
          <p className="mt-2 rounded-lg bg-warning-surface p-3 text-sm text-warning">
            Check the original {source ?? "lease"} for gaps in this review{source ? "." : " on pages " + review.incompletePages.join(", ") + "."}
          </p>
        )}
      </div>
      {items.map((clause, i) => {
        const id = (overview ? "priority-" : "clause-") + i;
        const heading = (
          <div className="min-w-0 flex-1">
            <span className={`inline-block rounded px-2 py-1 text-xs font-semibold ${
              clause.priority === "high" ? "bg-destructive-surface text-destructive" :
              clause.priority === "medium" ? "bg-warning-surface text-warning" : "bg-secondary text-foreground"
            }`}>
              {clause.priority === "high" ? "High priority" : clause.priority === "medium" ? "Review closely" : "Routine"}
            </span>
            <span className="mt-2 block text-base font-bold leading-snug">{clause.title}</span>
          </div>
        );
        const body = (
          <div className="mt-3 space-y-3 text-sm leading-relaxed">
            <p>{clause.meaning}</p>
            <p><strong>Why it matters</strong><br />{clause.impact}</p>
            {clause.question && <p className="rounded-lg bg-secondary/60 p-3"><strong>What to ask</strong><br />{clause.question}</p>}
            <div className="border-t border-border pt-2">
              {clause.evidence.filter(isClickableGroundedEvidence).map((ev, j) => {
                const returnFocusId = id + "-source-" + j;
                return (
                  <button key={returnFocusId} id={returnFocusId} type="button"
                    className="flex min-h-11 w-full items-center gap-2 rounded text-left text-sm font-semibold text-link underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => onOpenEvidence({ ...ev, exact: true, originLabel: clause.title, returnFocusId, findingId: id })}>
                    <BookOpen className="size-4 shrink-0" aria-hidden />
                    View clause{clause.evidence.length > 1 ? " " + (j + 1) : ""} · {source ?? "Page " + ev.page}
                    {ev.section && " · Section " + ev.section}
                  </button>
                );
              })}
            </div>
          </div>
        );
        const surface = "rounded-xl border border-border bg-card p-4 text-foreground sm:p-5";
        return overview ? (
          <article key={id} className={surface}>{heading}{body}</article>
        ) : (
          <details key={id} className={surface + " group"}>
            <summary className="flex min-h-11 cursor-pointer list-none items-center gap-3 rounded focus-visible:ring-2 focus-visible:ring-ring">
              {heading}
              {!source && <span className="text-xs text-muted-foreground">p. {clause.evidence[0]?.page}</span>}
              <ChevronDown className="size-4 shrink-0 group-open:rotate-180" aria-hidden />
            </summary>
            {body}
          </details>
        );
      })}
      {showAll && (
        <button type="button" onClick={showAll} className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg bg-primary px-4 py-3 text-sm font-bold text-primary-foreground focus-visible:ring-2 focus-visible:ring-ring">
          Explore all {review.clauses.length} interpretations <ArrowRight className="size-4" aria-hidden />
        </button>
      )}
    </section>
  );
}
