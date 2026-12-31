"use client";

import { BookOpen, TriangleAlert } from "lucide-react";
import { topicsFor, quickCosts, rentConflict, moveInSubtotal, type LeaseBrief } from "@/lib/lease-brief";
import { samePassage, type buildReview, type ReviewItem } from "@/lib/review";
import { FLOOD_NOTICE_MISSING, OWNER_INFO_MISSING } from "@/lib/public-copy";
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
      {prefix === "answer" && <span>Page {item.refs[index].page}</span>}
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
        {items.filter(i => i.id.startsWith("reading-") && compact).map(i => <p key={i.id}>{i.meaning}</p>)}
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

export function Overview({ model, onOpen, limited, brief, sample }: {
  sample?: boolean;
  model: Model; onOpen: OpenSource; limited: boolean; brief?: LeaseBrief;
}) {
  const groups = topicsFor(model, brief);
  // Keep a fallback explanation with the source it explains, once per passage.
  const other = model.other.filter(item => {
    if (!item.id.startsWith("reading-")) return true;
    const topic = groups.find(g => g.items.some(i => i.refs.some(r => samePassage(r, item.refs[0]))));
    if (!topic) return true;
    topic.items.push(item);
    return false;
  });
  const conflict = rentConflict(model);
  const rows = quickCosts(model);
  const subtotal = moveInSubtotal(model.costs);
  const hasRent = model.costs.some(item => item.title === "Monthly rent");
  return (
    <>
      <h2 id="main-takeaway" className="font-heading text-3xl font-extrabold tracking-tight text-primary">{sample ? "Sample lease review" : "Your lease, explained"}</h2>
      {!model.priority.length && !limited && hasRent && !model.questions.length && !rows.some(row => row.label === "Renewal notice") &&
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
        <h2 className={title}>What to watch for</h2>
        {groups.some(g => g.items.some(i => i.law)) &&
          <p id="law-warning" className="mt-1 flex items-center gap-2 text-sm font-semibold text-destructive">
            <TriangleAlert size={16} aria-hidden /> May conflict with law
          </p>}
        <ul className="mt-1 divide-y divide-border">
          {groups.map(({ title, text, items }) => {
            const law = items.find(item => item.law)?.law;
            const refs = [...new Map(items.flatMap(i => i.refs).map(r => [r.evidenceId, r])).values()];
            const item = { ...items[0], title, meaning: text, refs, law };
            return <li key={item.id} className="relative py-4" data-finding={item.id}>
              <h3 aria-describedby={law ? "law-warning" : undefined} className="flex min-h-7 items-center gap-2 pr-12 font-heading text-lg font-extrabold">
                {law && <TriangleAlert size={16} className="shrink-0 text-destructive" aria-hidden />}
                {title}
              </h3>
              <p className="mt-1 leading-relaxed">{text}</p>
              <Evidence item={item} items={items} onOpen={onOpen} compact />
            </li>;
          })}
        </ul>
      </section>}
      <OtherFindings model={{ ...model, other }} rows={rows} onOpen={onOpen} />
    </>
  );
}

function OtherFindings({ model, rows, onOpen }: { model: Model; rows: ReviewItem[]; onOpen: OpenSource }) {
  const shown = new Set([...rows, ...model.priority].map(item => item.id));
  const duties = model.responsibilities.filter(item => !shown.has(item.id) && !item.repeated);
  function coveredBy(item: ReviewItem, candidates: ReviewItem[]) {
    return item.refs.every(ref => candidates.some(c => c.refs.some(r => samePassage(ref, r))));
  }
  function explainsPaymentChange(item: ReviewItem) {
    if (item.title !== "Payment method change" || !item.fact) return false;
    const hours = item.fact.value.match(/^(\d+) hours?$/i)?.[1];
    return hours && model.other.some(other => !other.repeated && coveredBy(item, [other]) &&
      /payment method|how (?:you|to) pay|method of payment/i.test(other.meaning) &&
      new RegExp("\\b" + hours + "[ -]hours?\\b", "i").test(other.meaning));
  }
  // Conflicting due dates and automatic renewal can appear in the warnings instead of the table.
  const dates = model.deadlines.filter(item => !shown.has(item.id) &&
    item.title !== "Rent due" && item.title !== "Renewal notice" &&
    !explainsPaymentChange(item) &&
    !(item.title === "Entry notice" && (coveredBy(item, duties) || coveredBy(item, model.other.filter(o =>
      !o.repeated && /enter|entry/i.test(o.meaning) && o.meaning.includes(item.fact!.value))))) &&
    !(item.title === "Rent increase notice" && coveredBy(item, [...model.priority, ...model.other].filter(o =>
      !o.repeated && /rent/i.test(o.meaning) && o.meaning.includes(item.fact!.value)))) &&
    !(item.title === "Notice requirement" && coveredBy(item, rows.filter(row =>
      row.category === "Deadlines" && row.fact?.value === item.fact?.value))));
  const other = model.other.filter(item => {
    if (shown.has(item.id) || item.repeated) return false;
    if (!item.id.startsWith("rule-flag-")) return true;
    if (item.title === "Repairs and upkeep") return !coveredBy(item, model.responsibilities);
    if (item.title === "Who pays for repairs") return !coveredBy(item, model.priority.filter(r => r.law?.topic === "repairs"));
    if (item.title === "Moving out early" && !item.impact.includes("rent through the end")) {
      return !coveredBy(item, rows.filter(row => row.title === "Early termination fee"));
    }
    return true;
  });
  const findings = other.filter(item => item.category !== "Missing or unclear");
  const missing = new Set(other.filter(item => item.category === "Missing or unclear").map(item => item.meaning));
  const disclosures = [];
  if (missing.delete(FLOOD_NOTICE_MISSING)) disclosures.push("a flood notice");
  if (missing.delete(OWNER_INFO_MISSING)) disclosures.push("the owner’s name and mailing address");
  if (disclosures.length) missing.add("We couldn’t find " + disclosures.join(" or ") + " here. Check any separate notices.");
  if (!dates.length && !duties.length && !findings.length && !missing.size) return null;

  return (
    <details className="mt-4 border-y border-border py-2">
      <summary className="cursor-pointer py-3 font-bold text-primary">Other things worth knowing</summary>
      {dates.map(item => <p key={item.id} className="text-sm">
        <strong>{item.title}</strong> · {item.meaning} {item.impact} <SourceLink prefix="fact" item={item} onOpen={onOpen} />
      </p>)}
      {duties.length > 0 && <>
        <h3 className="font-bold text-primary">{duties.every(d => d.title === "Utilities" || d.title === "Utility bills") ? "Utilities" : "Who handles what"}</h3>
        {duties.map(item => <p key={item.id} className="text-sm">{item.meaning} <SourceLink prefix="duty" item={item} onOpen={onOpen} /></p>)}
      </>}
      {findings.length > 0 && <ul className="divide-y divide-border">
        {findings.map(item => <Finding key={item.id} item={item} onOpen={onOpen} />)}
      </ul>}
      {missing.size > 0 && <>
        <h3 className="mt-2 font-bold text-primary">Missing or unclear</h3>
        <ul className="my-2 space-y-2 text-sm">
          {[...missing].map(line => <li key={line}>{line}</li>)}
        </ul>
      </>}
    </details>
  );
}
