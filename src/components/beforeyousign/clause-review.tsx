"use client";

import { BookOpen, ChevronDown } from "lucide-react";
import { filters, factValue, matchesFilter, type Filter, type ReviewItem } from "@/lib/review";
import type { ReviewSelection } from "./review-source";

export type OpenSource = (selection: ReviewSelection) => void;

export const action = "inline-flex min-h-11 items-center justify-center gap-2 rounded-md px-1.5 text-sm font-semibold text-link underline-offset-4 hover:bg-evidence-surface hover:underline";

export function SourceLink({ item, onOpen, prefix }: {
  item: Pick<ReviewItem, "refs" | "id" | "title">;
  onOpen: OpenSource;
  prefix: string;
}) {
  if (!item.refs.length) return null;
  const id = prefix + "-" + item.id;
  return (
    <button type="button" className={action} id={id} aria-label={"View in lease: " + item.title}
      onClick={() => onOpen({ findingId: item.id, originLabel: item.title, refs: item.refs, returnFocusId: id, index: 0 })}>
      <BookOpen aria-hidden size={16} /> View in lease
      {item.refs.length > 1 && <span className="text-xs font-medium">({item.refs.length})</span>}
    </button>
  );
}

export function LeaseFindings({ items, filter, expanded, selectedId, onFilter, onExpand, onOpen }: {
  items: ReviewItem[];
  filter: Filter;
  expanded: Set<string>;
  selectedId?: string;
  onFilter: (filter: Filter) => void;
  onExpand: (id: string, next: boolean) => void;
  onOpen: OpenSource;
}) {
  const visible = items.filter(item => matchesFilter(item, filter));
  return (
    <>
      <h2 className="font-heading text-2xl font-extrabold tracking-tight">Lease findings</h2>
      <div role="group" aria-label="Filter findings" className="mt-3 flex flex-wrap gap-1 border-b border-border pb-4">
        {filters.map(name => {
          const count = items.filter(item => matchesFilter(item, name)).length;
          if (name !== "All" && !count) return null;
          return (
            <button key={name} type="button" aria-label={name} aria-pressed={filter === name} onClick={() => onFilter(name)}
              className="min-h-11 rounded-lg border border-transparent px-3 text-sm font-medium text-muted-foreground hover:bg-secondary aria-pressed:border-control-border aria-pressed:bg-accent aria-pressed:text-primary">
              {name} <span className="ml-1 text-xs tabular-nums">{count}</span>
            </button>
          );
        })}
      </div>
      <p role="status" className="sr-only">{visible.length} findings shown</p>
      {!visible.length && <p className="py-5">No findings to show here. Check the original lease for terms the review may have missed.</p>}
      {visible.map(item => (
        <article key={item.id} data-finding-id={item.id} aria-labelledby={"title-" + item.id}
          className={"border-b border-border py-5 " + (item.id === selectedId ? "-mx-3 bg-evidence-surface px-3 shadow-[inset_3px_0_var(--evidence)]" : "")}>
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h3 id={"title-" + item.id} className="font-heading text-lg leading-snug font-bold">{item.title}</h3>
            {item.priority > 1 && !item.unavailable && item.refs.length > 0 &&
              <span className="text-xs font-semibold text-warning">Review closely</span>}
          </div>
          {item.fact?.timing && <p className="mt-1 text-xs font-semibold text-muted-foreground">
            {item.fact.timing === "unknown" ? "Timing unclear" : item.fact.timing[0].toUpperCase() + item.fact.timing.slice(1)}
          </p>}
          {item.fact && item.origin === "AI interpretation and pattern scan" && (
            <p className="mt-1 font-medium">{item.fact.label} {factValue(item.fact)} {item.fact.condition}</p>
          )}
          <p className="mt-2 whitespace-pre-line">{item.meaning}</p>
          <p className="mt-1 text-muted-foreground"><span className="sr-only">Why it matters. </span>{item.impact}</p>
          {item.unavailable ? <p className="mt-2 font-medium text-warning">Source unavailable for part or all of this finding. Check the original wording.</p>
            : !item.refs.length && <p className="mt-2 text-sm text-muted-foreground">No verified passage linked.</p>}
          <div className="mt-2 flex flex-wrap items-start gap-x-4">
            <SourceLink item={item} onOpen={onOpen} prefix="finding" />
            <details className="group min-w-0 flex-1 basis-36" open={expanded.has(item.id)}
              onToggle={e => onExpand(item.id, e.currentTarget.open)}>
              <summary className={action + " list-none cursor-pointer [&::-webkit-details-marker]:hidden"}>
                Details <ChevronDown size={15} className="group-open:rotate-180" aria-hidden />
              </summary>
              <div className="space-y-3 border-l-2 border-border pl-3 text-sm text-muted-foreground">
                <p className="font-medium">{item.origin}{item.refs.length ? " · Exact lease text" : ""}</p>
                {item.question && <p><strong>Ask your landlord</strong><br />{item.question}</p>}
                {item.refs.map((ref, i) => (
                  <div key={i}>
                    <p className="mb-1 text-xs font-semibold">Page {ref.page}{ref.section && " · Section " + ref.section}</p>
                    <q className="whitespace-pre-wrap text-foreground">{ref.quote}</q>
                  </div>
                ))}
              </div>
            </details>
          </div>
        </article>
      ))}
    </>
  );
}
