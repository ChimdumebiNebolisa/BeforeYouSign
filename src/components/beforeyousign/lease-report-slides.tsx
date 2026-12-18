"use client";

import { useRef, useState } from "react";
import { ArrowRight, BookOpen, Copy } from "lucide-react";
import { displayReviewPriority } from "@/lib/display-labels";
import type { BeforeYouSignReport } from "@/lib/analysis/schema";
import { buildReview, factValue, type ReviewQuestion } from "@/lib/review";
import { action, SourceLink, type OpenSource } from "./clause-review";

const title = "font-heading text-xl font-extrabold tracking-tight text-foreground";

export function Overview({ report, model, onOpen, selectedSource, onFindings, onQuestions }: {
  report: BeforeYouSignReport;
  model: ReturnType<typeof buildReview>;
  selectedSource?: string;
  onOpen: OpenSource;
  onFindings: () => void;
  onQuestions: () => void;
}) {
  const { keyFacts, priority, questions, responsibilities } = model;
  const actions = [...new Set([...priority.map(item => item.question).filter((q): q is string => !!q),
    ...questions.map(q => q.text)])].slice(0, 3);
  const missing = ["Monthly rent", "Security deposit"].filter(label => !keyFacts.some(item => item.title === label));
  return (
    <>
      <section>
        <h2 className={title}>Key lease facts</h2>
        {keyFacts.length > 0 && (
          <dl className="mt-3 flex flex-wrap gap-px overflow-hidden rounded-lg border border-border bg-border">
            {keyFacts.map(item => {
              const value = factValue(item.fact!);
              const id = "fact-" + item.id;
              return (
                <div key={id} className={"group relative flex grow basis-[max(8rem,23%)] flex-col gap-1 px-3 py-3 has-[button]:hover:bg-evidence-surface " +
                  (selectedSource === id ? "bg-evidence-surface ring-2 ring-evidence ring-inset" : "bg-secondary")}>
                  <dt className="flex items-center justify-between gap-1 text-xs leading-5 font-medium text-muted-foreground">
                    {item.title} {item.refs.length > 0 && <BookOpen size={15} aria-hidden className="shrink-0 text-link" />}
                  </dt>
                  <dd className={"font-heading font-bold leading-snug tabular-nums text-primary underline-offset-4 group-has-[button:hover]:underline " +
                    (item.title === "Monthly rent" || item.title === "Security deposit" ? "text-xl" : "text-base")}>
                    {item.refs.length ? (
                      <>{value}<button type="button" className="absolute inset-0 focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
                        aria-label={item.title + ", " + value + ". View in lease"} id={id}
                        onClick={() => onOpen({ findingId: item.id, refs: item.refs, index: 0, returnFocusId: id, originLabel: item.title })}>
                        <span className="sr-only">{value}</span>
                      </button></>
                    ) : <span>Check the lease</span>}
                  </dd>
                  {item.fact?.timing === "one-time" && item.title !== "Security deposit" && <dd className="text-xs text-muted-foreground">One-time</dd>}
                </div>
              );
            })}
          </dl>
        )}
        {missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">Check the original lease for {missing.map(label => label.toLowerCase()).join(" and ")}. The review could not confirm {missing.length > 1 ? "these amounts" : "this amount"}.</p>}
      </section>
      <section className="mt-7">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
          <h2 className={title}>Worth a closer look</h2>
          <p className="text-xs text-muted-foreground"><span>Review priority</span> · <strong className="font-semibold">{displayReviewPriority(report.riskLevel)}</strong></p>
        </div>
        {priority.length === 0 && <p className="mt-3">Check the lease for any costs or deadlines the review may have missed.</p>}
        {priority.map(item => (
          <article key={item.id} className={"border-b border-border py-3 " +
            (selectedSource === "priority-" + item.id ? "-mx-3 bg-evidence-surface px-3 shadow-[inset_3px_0_var(--evidence)]" : "")}>
            <div className="flex flex-wrap items-center justify-between gap-x-2">
              <h3 className="font-heading text-base font-bold">{item.title}</h3>
              <SourceLink item={item} onOpen={onOpen} prefix="priority" />
            </div>
            <p>{item.meaning}</p>
            <p className="mt-1 text-muted-foreground">{item.impact}</p>
          </article>
        ))}
        <button className={action + " mt-1"} onClick={onFindings}>Explore all findings <ArrowRight aria-hidden size={16} /></button>
      </section>
      {responsibilities.length > 0 && (
        <section className="mt-5">
          <h2 className={title}>Shared responsibilities</h2>
          <ul className="mt-2 space-y-2">
            {responsibilities.slice(0, 2).map(item => (
              <li key={item.id}>
                {item.meaning}
                {item.refs.length > 0 && <SourceLink item={item} onOpen={onOpen} prefix="responsibility" />}
              </li>
            ))}
          </ul>
        </section>
      )}
      <section className="mt-5">
        <h2 className={title}>Before you sign</h2>
        <ul className="mt-2 list-disc space-y-1 pl-5 marker:text-evidence">
          {(actions.length ? actions : report.nextSteps.slice(0, 3)).map((text, i) => <li key={i}>{text}</li>)}
        </ul>
        {actions.length > 0 && <button className={action + " mt-1"} onClick={onQuestions}>Open question checklist <ArrowRight aria-hidden size={16} /></button>}
      </section>
    </>
  );
}

export function Questions({ questions, reviewed, onToggle, onOpen }: {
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
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className={title}>Questions for your landlord</h2>
        {questions.length > 0 && <button className={action} onClick={() => copy(questions.map(q =>
          (reviewed.has(q.text) ? "[x] " : "[ ] ") + q.text).join("\n"))}><Copy aria-hidden size={16} /> Copy checklist</button>}
      </div>
      <p className="text-sm text-muted-foreground">{questions.length ? reviewed.size + " of " + questions.length + " reviewed. Your checks last for this review." : "No specific questions were generated for this lease."}</p>
      <p role="status" className="text-sm font-medium text-primary">{message}</p>
      {manual && <textarea className="mt-2 w-full rounded-md border border-control-border p-2" rows={5} aria-label="Select and copy" ref={fallback} readOnly value={manual} />}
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
    </>
  );
}
