"use client";

import { BookOpen, TriangleAlert } from "lucide-react";
import { topicsFor, quickCosts, rentConflict, moveInSubtotal, type LeaseBrief } from "@/lib/lease-brief";
import { factValue, type buildReview, type ReviewItem } from "@/lib/review";
import type { OpenSource } from "./review-source";

type Model = ReturnType<typeof buildReview>;
const title = "font-heading text-2xl font-extrabold tracking-tight text-primary";
const action = "inline-flex min-h-11 min-w-11 justify-center items-center gap-1 whitespace-nowrap text-sm font-semibold text-link hover:underline";

export function SourceLink({ item, onOpen, prefix, index = 0 }: {
  item: Pick<ReviewItem, "title" | "id" | "refs">;
  onOpen: OpenSource;
  prefix: string;
  index?: number;
}) {
  const id = prefix + "-" + item.id + "-" + index;
  return (
    <button id={id} className={action} title={"View in lease · Page " + item.refs[index].page} aria-label={"View in lease: " + item.title + ", page " + item.refs[index].page}
      onClick={() => onOpen({ findingId: item.id, returnFocusId: id, index, refs: item.refs, originLabel: item.title })}>
      <BookOpen size={17} aria-hidden />
    </button>
  );
}

function Evidence({ item, onOpen, items = [item], compact = false }: { compact?: boolean; item: ReviewItem; onOpen: OpenSource; items?: ReviewItem[] }) {
  if (!item.refs.length) return null;
  return (
    <details className="text-sm">
      {compact ? <summary aria-label={"Lease wording and sources for " + item.title} title="View lease wording and sources"
        className="absolute top-2 right-0 flex size-11 cursor-pointer list-none items-center justify-center text-link hover:bg-secondary">
        <BookOpen size={17} aria-hidden />
      </summary> : <summary className="w-fit cursor-pointer py-3 font-semibold text-link hover:underline">
        {item.law ? "Lease wording and sources" : "Show me where"}
      </summary>}
      <div className="space-y-2 rounded-xl bg-secondary px-4 py-3">
        {item.refs.map((ref, index) => (
          <blockquote key={index} className="leading-relaxed">
            <q>{ref.quote}</q>{" "}
            <SourceLink item={item} index={index} prefix={compact ? "topic" : "proof"} onOpen={onOpen} />
          </blockquote>
        ))}
        {items.map(item => item.law && <div key={item.id} className="border-t border-border pt-2">
          {(compact || item.meaning !== item.law.summary) && <p className="mb-2">{item.law.summary}</p>}
          {item.law.sources.map(source => (
            <a key={source.citation} className="block py-1 text-link underline" href={source.url} target="_blank" rel="noopener noreferrer">{source.citation}</a>
          ))}
          <p className="mt-1 text-xs text-muted-foreground">Sources checked {item.law.verifiedOn}</p>
        </div>)}
      </div>
    </details>
  );
}

function Finding({ item, onOpen, serious = false }: { item: ReviewItem; onOpen: OpenSource; serious?: boolean }) {
  return (
    <li className="py-3" data-finding={item.id}>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h3 className="font-heading text-lg font-extrabold text-foreground">{item.title}</h3>
        {item.law && <span className="text-sm font-semibold text-destructive">May conflict with law</span>}
      </div>
      <p className={serious ? "mt-1 text-base leading-relaxed" : "mt-1 text-sm leading-relaxed"}>{item.meaning} {item.impact}</p>
      <Evidence item={item} onOpen={onOpen} />
    </li>
  );
}

function FactList({ heading, items, onOpen }: { heading: string; items: ReviewItem[]; onOpen: OpenSource }) {
  if (!items.length) return null;
  return (
    <div className="mt-5">
      {heading && <h3 className="font-bold text-muted-foreground">{heading}</h3>}
      <dl className="mt-1 divide-y divide-border border-t border-border">
        {items.map(item => {
          const fact = item.fact!;
          const petConflict = fact.condition?.startsWith("Another part says some pets");
          const note = petConflict ? item.meaning : (item.priority >= 3 || item.title === "Returned payment fee" ? "" : fact.condition) ||
            (item.category === "Deadlines" && item.priority < 3 ? item.impact : "");
          return (
            <div key={item.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-2 py-1 sm:gap-x-4">
              <dt>{petConflict ? "Pet charges" : item.title}</dt>
              <dd className="contents">
                <span className="max-w-[35vw] text-right font-bold tabular-nums text-primary sm:max-w-80">
                  {petConflict ? "Terms disagree" : factValue(fact) + (item.title === "Daily late charge" ? " per day" : "")}
                </span>
                <SourceLink item={item} prefix="fact" onOpen={onOpen} />
                {note && <span className="col-span-3 pb-2 text-sm leading-snug text-muted-foreground">{note}</span>}
              </dd>
            </div>
          );
        })}
      </dl>
    </div>
  );
}

export function Overview({ model, onOpen, limited, brief }: {
  model: Model; onOpen: OpenSource; limited: boolean; brief?: LeaseBrief;
}) {
  const groups = topicsFor(model, brief);
  const conflict = rentConflict(model);
  const rows = quickCosts(model);
  const subtotal = moveInSubtotal(model.costs);
  const hasRent = model.costs.some(item => item.title === "Monthly rent");
  return (
    <>
      <h2 id="main-takeaway" className="font-heading text-3xl font-extrabold tracking-tight text-primary">Your lease, explained</h2>
      {!model.priority.length && !limited && hasRent && !model.questions.length &&
        <p className="mt-3 text-lg">Nothing major stood out</p>}
      <section id="costs" className="mt-4">
        {!hasRent && <p className="mb-2 text-warning">We couldn’t verify the monthly rent in this text.</p>}
        <dl className="divide-y divide-border border-y border-border">
          {rows.map(row => <div key={row.id} className="grid grid-cols-[minmax(0,1fr)_minmax(0,1.25fr)_44px] items-center gap-x-1 text-sm sm:text-base">
            <dt>{row.label}</dt>
            <dd className="contents">
              <span className="py-2 text-right font-bold tabular-nums text-primary">{row.value}</span>
              <SourceLink item={row} prefix="cost" onOpen={onOpen} />
              {row.note && <span className="col-span-3 pb-2 text-sm text-muted-foreground">{row.note}</span>}
            </dd>
          </div>)}
        </dl>
        {subtotal && <p className="mt-3 font-bold">Due by move-in for {subtotal.due.map(i => i.title.toLowerCase()).join(" and ")} · {subtotal.amount}</p>}
        {model.overview && conflict && <div className="mt-3 flex items-center gap-1 rounded-xl bg-warning-surface py-3 pl-4 text-warning">
          <p>{conflict}</p>
          <SourceLink item={model.overview} prefix="conflict" onOpen={onOpen} />
        </div>}
      </section>
      {!!groups.length && <section id="concerns" className="pt-6">
        <h2 className={title}>What the lease says</h2>
        {groups.some(g => g.items.some(i => i.law)) &&
          <p className="mt-1 flex items-center gap-2 text-sm font-semibold text-destructive">
            <TriangleAlert size={16} aria-hidden /> May conflict with law
          </p>}
        <ul className="mt-1 divide-y divide-border">
          {groups.map(({ title, text, items }) => {
            const law = items.find(item => item.law)?.law;
            const refs = [...new Map(items.flatMap(i => i.refs).map(r => [r.evidenceId, r])).values()];
            const item = { ...items[0], title, meaning: text, refs, law };
            return <li key={item.id} className="relative py-4" data-finding={item.id} aria-description={law ? "May conflict with law" : undefined}>
              <h3 className="flex min-h-7 items-center gap-2 pr-12 font-heading text-lg font-extrabold">
                {law && <TriangleAlert size={16} className="shrink-0 text-destructive" aria-hidden />}
                {title}
              </h3>
              <p className="mt-1 leading-relaxed">{text}</p>
              <Evidence item={item} items={items} onOpen={onOpen} compact />
            </li>;
          })}
        </ul>
      </section>}
    </>
  );
}

export function OtherFindings({ model, onOpen }: { model: Model; onOpen: OpenSource }) {
  return <>
    <div id="dates">
      {model.deadlines.length ? <FactList heading="Dates to remember" items={model.deadlines} onOpen={onOpen} /> :
        <p>We couldn’t find any deadlines in the text we read.</p>}
    </div>
    {model.responsibilities.length > 0 && <>
      <h3 className="mt-4 font-bold text-primary">Who pays for what</h3>
      {model.responsibilities.map(item => <p key={item.id} className="text-sm">{item.meaning} <SourceLink prefix="duty" item={item} onOpen={onOpen} /></p>)}
    </>}
    <ul className="divide-y divide-border">{[...model.priority, ...model.other].map(item => item.category === "Missing or unclear"
      ? <li key={item.id} className="py-3 text-sm">{item.meaning}</li>
      : <Finding key={item.id} item={item} onOpen={onOpen} />)}</ul>
  </>;
}
