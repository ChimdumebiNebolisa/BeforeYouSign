"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowUp, Copy } from "lucide-react";
import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import type { EvidenceRef } from "@/lib/analysis/schema";
import type { StateLawSource } from "@/lib/legal-reference/state-law-model";
import { resolveVerifiedEvidence } from "@/lib/evidence/resolve-verified-evidence";
import { suggestionsFor } from "@/lib/lease-brief";
import type { buildReview } from "@/lib/review";
import { SourceLink } from "./lease-report-slides";
import type { OpenSource } from "./review-source";

type Turn = {
  question: string; answer: string; refs: EvidenceRef[]; message?: boolean;
  notes?: { summary: string; sources: StateLawSource[] }[];
};

function CopyDraft({ text }: { text: string }) {
  const [status, update] = useState("");
  const fallback = useRef<HTMLTextAreaElement>(null);
  async function copy() {
    try {
      await navigator.clipboard.writeText(text);
      update("Copied");
    } catch {
      update("Select and copy");
      requestAnimationFrame(() => { fallback.current?.focus(); fallback.current?.select(); });
    }
  }
  return <div>
    <button className="flex min-h-11 items-center gap-2 font-semibold text-link" onClick={copy}><Copy size={16} /> Copy message</button>
    <span role="status">{status}</span>
    {status === "Select and copy" && <textarea aria-label={status} readOnly ref={fallback} rows={4} value={text} className="w-full" />}
  </div>;
}

export function AskLease({ receipt, model, onOpen, value, setValue, onStartReview }: {
  receipt: AnalysisSuccessResponse; model: ReturnType<typeof buildReview>; onOpen: OpenSource;
  value: string; setValue: (value: string) => void; onStartReview?: () => void;
}) {
  const input = useRef<HTMLTextAreaElement>(null);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [error, setError] = useState("");
  const [pending, setPending] = useState("");
  const active = useRef<AbortController | null>(null);
  const latest = useRef<HTMLDivElement>(null);
  useEffect(() => () => active.current?.abort(), []);
  useEffect(() => {
    if (turns.length) latest.current?.scrollIntoView({ block: "nearest" });
  }, [turns]);
  const suggestions = receipt.brief?.suggestions.length ? receipt.brief.suggestions : suggestionsFor(model);

  async function send(text: string) {
    const question = text.trim();
    if (!question || active.current || !receipt.askToken) return;
    const controller = new AbortController();
    active.current = controller;
    setError("");
    setPending(question);
    try {
      const response = await fetch("/api/ask", {
        method: "POST", headers: { "Content-Type": "application/json" },
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(60_000)]),
        body: JSON.stringify({ question, history: turns.slice(-4).map(t => [t.question, t.answer]),
          state: receipt.stateCode, token: receipt.askToken, pages: receipt.extractedPages }),
      });
      const data = await response.json();
      if (controller.signal.aborted) return;
      if (!response.ok) {
        setError(data.error || "Please try again.");
        return;
      }
      if (!Array.isArray(data.refs) || data.refs.some((ref: EvidenceRef) =>
        !resolveVerifiedEvidence(ref, receipt.extractedPages, receipt.evidenceIndex))) {
        setError("I couldn’t check the source of that answer. Try rephrasing your question.");
        return;
      }
      setTurns(prev => [...prev, { ...data, question }]);
      setValue("");
    } catch {
      if (!controller.signal.aborted) setError("I couldn’t get an answer. Your question is still here. Try again.");
    } finally {
      active.current = null;
      setPending("");
    }
  }

  if (onStartReview) {
    const guest = model.costs.find(item => item.title === "Extra guest nights" &&
      item.fact?.value === "$25 per night" && item.fact.condition === "The first three nights each month are free.");
    return <section id="ask" className="mt-6 rounded-2xl bg-secondary p-4 sm:p-6">
      {guest && <>
        <h2 className="font-heading text-xl font-extrabold text-primary">Can my partner stay for a week?</h2>
        <p className="mt-2">Seven nights in one month would cost $100 if this is their first visit. The first three nights are free. The other four cost $25 each. <SourceLink item={guest} onOpen={onOpen} prefix="example" /></p>
      </>}
      <button type="button" className="mt-3 min-h-11 rounded-xl bg-primary px-5 font-semibold text-white" onClick={onStartReview}>
        Review my own lease
      </button>
    </section>;
  }
  if (!receipt.askToken) return null;
  return <section id="ask" className="mt-6 scroll-mt-5 rounded-2xl bg-secondary p-4 sm:p-6">
    <h2 className="font-heading text-2xl font-extrabold tracking-tight text-primary">Ask about your lease</h2>
    <div aria-live="polite">
      {turns.map((t, i) => <div key={i} ref={i === turns.length - 1 ? latest : undefined} className="mt-5">
        <p className="mb-2 font-semibold text-primary">{t.question}</p>
        <div className="rounded-xl bg-card p-4 leading-relaxed">
          <p className="whitespace-pre-line">{t.answer}</p>
          {t.notes?.map((note, j) => <div key={j} className="mt-3 border-t border-border pt-3 text-sm">
            <p>{note.summary}</p>
            {note.sources.map(source => <a className="block py-2 font-semibold text-link underline" key={source.citation}
              href={source.url} target="_blank" rel="noopener noreferrer">{source.citation}</a>)}
          </div>)}
          {t.message && <CopyDraft text={t.answer} />}
          {t.refs.length > 0 && <div className="flex flex-wrap gap-x-4">{t.refs.map((ref, index) =>
            <SourceLink key={ref.evidenceId} prefix="answer" item={{ title: "Answer " + (i + 1), id: String(i), refs: t.refs }}
              index={index} onOpen={onOpen} />)}</div>}
        </div>
      </div>)}
      {pending && <p className="mt-3">Checking your lease…</p>}
    </div>
    <form className="mt-4 flex items-end gap-2 rounded-xl border border-control-border bg-card p-2 focus-within:ring-2 focus-within:ring-primary"
      onSubmit={event => { event.preventDefault(); void send(value); }}>
      <textarea id="lease-question" value={value} onChange={e => setValue(e.target.value)} ref={input} maxLength={700} aria-label="Ask about your lease" rows={2} readOnly={!!pending}
        className="min-w-0 flex-1 resize-y bg-transparent p-2 outline-none" placeholder={turns.length ? "Ask a follow-up…" : "Describe your situation…"}
        onKeyDown={event => {
          if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
            event.preventDefault();
            event.currentTarget.form?.requestSubmit();
          }
        }} />
      <button type="submit" aria-label="Send question" disabled={!!pending || !value.trim()}
        className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-white disabled:opacity-60"><ArrowUp size={20} /></button>
    </form>
    {error && <p role="alert" className="mt-2 text-sm text-destructive">{error}</p>}
    {!turns.length && !value.trim() && <div className="mt-3 flex flex-wrap gap-2">{suggestions.map((q, i) =>
      <button key={i} className="min-h-11 rounded-xl border border-control-border bg-card px-3 py-2 text-left text-sm font-semibold text-link"
        disabled={!!pending} onClick={() => { setValue(q); input.current?.focus(); }}>{q}</button>)}</div>}
    <p className="mt-3 text-xs leading-relaxed text-muted-foreground">OpenAI receives your lease and recent questions and replies. Chat stays out of your download.</p>
  </section>;
}
