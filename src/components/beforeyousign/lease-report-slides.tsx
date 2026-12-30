"use client";

import { useRef, useState } from "react";
import { BookOpen, Copy, MessageCircle, TriangleAlert } from "lucide-react";
import { factValue, type buildReview, type ReviewItem, type ReviewQuestion } from "@/lib/review";
import type { OpenSource } from "./review-source";

type Model = ReturnType<typeof buildReview>;
const title = "font-heading text-2xl font-extrabold tracking-tight text-primary";
const action = "inline-flex min-h-11 items-center gap-1 whitespace-nowrap text-sm font-semibold text-link hover:underline";

function SourceLink({ item, onOpen, prefix, index = 0 }: {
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

function Evidence({ item, onOpen }: { item: ReviewItem; onOpen: OpenSource }) {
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
        {item.law && <div className="border-t border-border pt-2">
          {item.law.sources.map(source => (
            <a key={source.citation} className="block py-1 text-link underline" href={source.url} target="_blank" rel="noopener noreferrer">{source.citation}</a>
          ))}
          <p className="mt-1 text-xs text-muted-foreground">Sources checked {item.law.verifiedOn}</p>
        </div>}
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
          const note = petConflict ? item.meaning : fact.condition ||
            (item.category === "Deadlines" && item.priority < 3 ? item.impact : "");
          return (
            <div key={item.id} className="grid grid-cols-[1fr_auto_auto] items-center gap-x-2 py-1 sm:gap-x-4">
              <dt>{petConflict ? "Pet charges" : item.title}</dt>
              <dd className="contents">
                <span className="max-w-[35vw] text-right font-bold tabular-nums text-primary sm:max-w-80">
                  {petConflict ? "Terms disagree" : factValue(fact)}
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

export function Overview({ model, onOpen, limited }: {
  model: Model; onOpen: OpenSource; limited: boolean;
}) {
  const { costs, deadlines, priority, responsibilities } = model;
  const hasRent = costs.some(item => item.title === "Monthly rent");
  const heading = priority.length ? "What to watch for" :
    limited ? "Here’s what we could check" : !hasRent ? "We couldn’t confirm the rent" :
    model.questions.length ? "A few things to clarify" : "Nothing major stood out";
  return (
    <>
      <section aria-labelledby="main-takeaway">
        <h2 id="main-takeaway" className="font-heading text-3xl leading-tight font-extrabold tracking-tight text-primary sm:text-4xl">{heading}</h2>
        {priority.length ? (
          <>
            <div className="mt-3 flex flex-wrap items-center gap-x-3 text-sm font-semibold sm:gap-x-5">
              <span className="inline-flex items-center gap-2 text-destructive"><TriangleAlert size={16} aria-hidden />
                {priority.length} serious {priority.length === 1 ? "concern" : "concerns"}
              </span>
              <a className={action} href="#costs">Costs</a>
              <a className={action} href="#dates">Dates</a>
              {model.message && <a className={action} href="#message">Message</a>}
            </div>
            <ul className="mt-2 divide-y divide-border border-t border-border">
              {priority.map(item => <Finding key={item.id} item={item} serious onOpen={onOpen} />)}
            </ul>
          </>
        ) : null}
      </section>
      <section id="costs" className="scroll-mt-5 border-t border-border py-6">
        <h2 className={title}>What you’ll pay</h2>
        {!hasRent && <p className="mt-2 text-warning">We couldn’t verify the monthly rent in this text.</p>}
        <FactList heading="Monthly" items={costs.filter(r => r.fact?.timing === "recurring")} onOpen={onOpen} />
        <FactList heading="Deposit and one-time costs" items={costs.filter(r => r.fact?.timing === "one-time")} onOpen={onOpen} />
        <FactList heading="Other charges" items={costs.filter(r => !["recurring", "one-time"].includes(r.fact?.timing ?? ""))} onOpen={onOpen} />
        {responsibilities.map(item => <p key={item.id} className="mt-2 text-sm">{item.meaning} <SourceLink prefix="duty" item={item} onOpen={onOpen} /></p>)}
      </section>
      <section id="dates" className="scroll-mt-5 border-t border-border py-6">
        <h2 className={title}>Dates to remember</h2>
        {deadlines.length ? <FactList heading="" items={deadlines} onOpen={onOpen} /> :
          <p className="mt-2">We couldn’t find any deadlines in the text we read.</p>}
      </section>
    </>
  );
}

export function OtherFindings({ model, onOpen }: { model: Model; onOpen: OpenSource }) {
  if (!model.other.length) return null;
  return <details className="border-t border-border py-2">
    <summary className="cursor-pointer py-3 font-bold text-primary">Other lease details ({model.other.length})</summary>
    <ul className="divide-y divide-border">{model.other.map(item => item.category === "Missing or unclear"
      ? <li key={item.id} className="py-3 text-sm">{item.meaning}</li>
      : <Finding key={item.id} item={item} onOpen={onOpen} />)}</ul>
  </details>;
}

export function Questions({ draft, questions, reviewed, onToggle, onOpen }: {
  draft: string;
  questions: ReviewQuestion[];
  reviewed: Set<string>;
  onToggle: (text: string) => void;
  onOpen: OpenSource;
}) {
  const [message, setMessage] = useState("");
  const [manual, setManual] = useState("");
  const fallback = useRef<HTMLTextAreaElement>(null);
  async function copy(text: string) {
    setMessage("");
    try {
      await navigator.clipboard.writeText(text);
      setManual("");
      setMessage("Copied to clipboard.");
    } catch {
      setManual(text);
      setMessage("Clipboard unavailable. Select and copy the text below.");
      requestAnimationFrame(() => {
        fallback.current?.focus();
        fallback.current?.select();
      });
    }
  }

  return (
    <section id="message" className="mb-6 scroll-mt-5 rounded-2xl bg-secondary p-5 sm:p-7">
      <h2 className={title + " flex items-center gap-2"}><MessageCircle aria-hidden size={22} /> What to text your landlord</h2>
      <p className="my-4 whitespace-pre-line rounded-2xl rounded-bl-sm bg-card p-4 leading-relaxed">{draft}</p>
      <button className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-bold text-white hover:bg-primary/90" onClick={() => copy(draft)}>
        <Copy size={16} aria-hidden /> Copy message
      </button>
      <p role="status" className="text-sm font-medium text-primary">{message}</p>
      {manual && <textarea className="mt-2 w-full rounded-md border border-control-border p-2" rows={5} aria-label="Select and copy" ref={fallback} readOnly value={manual} />}
      <details className="mt-3">
        <summary className="cursor-pointer py-3 font-bold text-primary">Individual questions ({questions.length})</summary>
        <ol className="mt-5 divide-y divide-border border-y border-border">
        {questions.map((q, i) => (
          <li key={i} className="flex items-start gap-2 py-3">
            <div className="min-w-0 flex-1">
              <label className="flex min-h-11 cursor-pointer items-start gap-3 py-2 text-base">
                <input type="checkbox" checked={reviewed.has(q.text)} onChange={() => onToggle(q.text)}
                  className="mt-0.5 size-5 shrink-0 accent-primary" />
                <span className={reviewed.has(q.text) ? "text-muted-foreground" : "font-medium"}>{q.text}</span>
              </label>
              {q.refs.length > 0 && <div className="ml-7">
                <SourceLink item={{ id: String(i), title: "Question " + (i + 1), refs: q.refs }} onOpen={onOpen} prefix="question" />
              </div>}
            </div>
            <button aria-label={"Copy question " + (i + 1)} title="Copy question" className={action + " min-w-11 shrink-0"} onClick={() => copy(q.text)}>
              <Copy size={17} aria-hidden />
            </button>
          </li>
        ))}
      </ol>
      </details>
    </section>
  );
}
