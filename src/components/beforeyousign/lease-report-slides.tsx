"use client";

import { BookOpen } from "lucide-react";
import { topicsFor, everyday, moveInSubtotal, type LeaseBrief } from "@/lib/lease-brief";
import { factValue, type buildReview, type ReviewItem } from "@/lib/review";
import type { OpenSource } from "./review-source";

type Model = ReturnType<typeof buildReview>;
const title = "font-heading text-2xl font-extrabold tracking-tight text-primary";
const action = "inline-flex min-h-11 items-center gap-1 whitespace-nowrap text-sm font-semibold text-link hover:underline";

export function SourceLink({ item, onOpen, prefix, index = 0 }: {
  item: Pick<ReviewItem, "title" | "id" | "refs">;
  onOpen: OpenSource;
  prefix: string;
  index?: number;
}) {
  const id = prefix + "-" + item.id + "-" + index;
  return (
    <button id={id} className={action} aria-label={"View in lease: " + item.title + ", page " + item.refs[index].page}
      onClick={() => onOpen({ findingId: item.id, returnFocusId: id, index, refs: item.refs, originLabel: item.title })}>
      <BookOpen size={15} aria-hidden /> Page {item.refs[index].page}
    </button>
  );
}

function Evidence({ item, onOpen, items = [item] }: { item: ReviewItem; onOpen: OpenSource; items?: ReviewItem[] }) {
  if (!item.refs.length) return null;
  return (
    <details className="text-sm">
      <summary className="w-fit cursor-pointer py-3 font-semibold text-link hover:underline">
        {item.law ? "Lease wording and sources" : "Show me where"}
      </summary>
      <div className="space-y-2 rounded-xl bg-secondary px-4 py-3">
        {item.refs.map((ref, index) => (
          <blockquote key={index} className="leading-relaxed">
            <q>{ref.quote}</q>{" "}
            <SourceLink item={item} index={index} prefix="proof" onOpen={onOpen} />
          </blockquote>
        ))}
        {items.map(item => item.law && <div key={item.id} className="border-t border-border pt-2">
          {item.meaning !== item.law.summary && <p className="mb-2">{item.law.summary}</p>}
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

export function Overview({ model, onOpen, limited, brief, ask }: {
  model: Model; onOpen: OpenSource; limited: boolean; brief?: LeaseBrief; ask?: (topic: string) => void;
}) {
  const { costs, deadlines, responsibilities, overview } = model;
  const groups = topicsFor(model, brief);
  const bits = everyday(model);
  const subtotal = moveInSubtotal(costs);
  const hasRent = costs.some(item => item.title === "Monthly rent");
  const intro = brief?.intro || (!model.priority.length && !limited && hasRent && !model.questions.length
    ? "Nothing major stood out" : groups.length ? groups[0].items[0].law
      ? "Some terms may conflict with Texas rules. Start with “" + groups[0].title + "” below." : "Here’s what could affect your money or your stay." : "");
  return (
    <>
      <section aria-labelledby="main-takeaway">
        <h2 id="main-takeaway" className="font-heading text-3xl leading-tight font-extrabold tracking-tight text-primary sm:text-4xl">Your lease, explained</h2>
        {intro && <p className="mt-3 text-lg leading-relaxed">{intro}</p>}
        {ask && <a className={action} href="#ask">Ask about your lease ↓</a>}
      </section>
      <section id="costs" className="mt-4 border-t border-border py-5">
        <h2 className={title}>What you’re paying</h2>
        {!hasRent && <p className="mt-2 text-warning">We couldn’t verify the monthly rent in this text.</p>}
        {deadlines.some(i => /^Lease (start|end)$/.test(i.title)) && <p className="mt-1 text-sm text-muted-foreground">
          {deadlines.filter(i => /^Lease (start|end)$/.test(i.title)).map(i => i.title + " · " + i.fact?.value).join("  /  ")}
        </p>}
        <FactList heading="" items={costs.filter(r => r.fact?.timing === "recurring" && !(r.title === "Monthly rent discount" && overview?.meaning.includes(r.fact.value)))} onOpen={onOpen} />
        <FactList heading="One-time costs" items={costs.filter(r => r.fact?.timing === "one-time")} onOpen={onOpen} />
        <FactList heading="Other charges" items={costs.filter(r => !["recurring", "one-time"].includes(r.fact?.timing ?? ""))} onOpen={onOpen} />
        {subtotal && <p className="mt-3 font-bold">Due by move-in for {subtotal.due.map(i => i.title.toLowerCase()).join(" and ")} · {subtotal.amount}</p>}
        {overview && <div className="mt-4 rounded-xl bg-warning-surface px-4 pt-3 text-warning">
          <p>{model.summary}</p>
          <Evidence item={overview} onOpen={onOpen} />
        </div>}
      </section>
      {!!groups.length && <section id="concerns" className="border-t border-border py-5">
        <h2 className={title}>What could hurt you</h2>
        <ul className="mt-1 divide-y divide-border">
          {groups.map(({ title, text, items }) => {
            const law = items.find(item => item.law)?.law;
            const refs = [...new Map(items.flatMap(i => i.refs).map(r => [r.evidenceId, r])).values()];
            const item = { ...items[0], title, meaning: text, refs, law };
            return <li key={item.id} className="py-4" data-finding={item.id}>
              <h3 className="font-heading text-lg font-extrabold">{title}</h3>
              {law && <p className="text-sm font-semibold text-destructive">May conflict with law</p>}
              <p className="mt-1 leading-relaxed">{text}</p>
              <div className="flex flex-wrap items-start justify-between gap-x-4">
                <Evidence item={item} items={items} onOpen={onOpen} />
                {ask && <button type="button" className={action} aria-label={"Ask about this: " + title} onClick={() => ask(title)}>Ask</button>}
              </div>
            </li>;
          })}
        </ul>
      </section>}
      {bits.length > 0 && <section className="border-t border-border py-5">
        <h2 className={title}>Other things to know</h2>
        <ul className="mt-2 list-disc pl-5">{bits.map(i => <li key={i.id}>{i.meaning} <SourceLink item={i} prefix="bit" onOpen={onOpen} /></li>)}</ul>
      </section>}
      {responsibilities.length > 0 && <details className="border-t border-border py-2">
        <summary className="cursor-pointer py-3 font-bold text-primary">Who pays for what</summary>
        {responsibilities.map(item => <p key={item.id} className="text-sm">{item.meaning} <SourceLink prefix="duty" item={item} onOpen={onOpen} /></p>)}
      </details>}
      <details id="dates" className="scroll-mt-5 border-t border-border py-2">
        <summary className="cursor-pointer py-3 font-bold text-primary">Dates to remember</summary>
        {deadlines.length ? <FactList heading="" items={deadlines} onOpen={onOpen} /> :
          <p>We couldn’t find any deadlines in the text we read.</p>}
      </details>
    </>
  );
}

export function OtherFindings({ model, onOpen }: { model: Model; onOpen: OpenSource }) {
  if (!model.other.length) return null;
  return <details className="border-t border-border py-2">
    <summary className="cursor-pointer py-3 font-bold text-primary">Other lease details</summary>
    <ul className="divide-y divide-border">{model.other.map(item => item.category === "Missing or unclear"
      ? <li key={item.id} className="py-3 text-sm">{item.meaning}</li>
      : <Finding key={item.id} item={item} onOpen={onOpen} />)}</ul>
  </details>;
}
