"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import { Tabs } from "@base-ui/react/tabs";
import { BookOpenCheck, ListChecks, MessagesSquare, ShieldCheck } from "lucide-react";
import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { buildReview, type Filter } from "@/lib/review";
import { FIXED_REPORT_DISCLAIMER, LOCAL_LAW_BANNER } from "@/lib/public-copy";
import { reviewWarnings } from "@/lib/review-warnings";
import { ReviewHeader } from "./review-header";
import { ResizeHandle, useReviewLayout } from "./review-layout";
import { Overview, Questions } from "./lease-report-slides";
import { LeaseFindings } from "./clause-review";
import { ReviewSource, type ReviewSelection } from "./review-source";
import { StateLawReportSection } from "./state-law-report-section";
import { TechnicalDetailsPanel } from "./technical-details-panel";

const views = [
  ["overview", "Overview", BookOpenCheck],
  ["findings", "Lease Findings", ListChecks],
  ["questions", "Questions", MessagesSquare],
  ["protections", "Renter Protections", ShieldCheck],
] as const;
type View = typeof views[number][0];

type ReadingPosition = { top: number; inset: number };

function restorePosition(pane: HTMLElement, split: boolean, inset: number, position?: ReadingPosition) {
  // Only document scrolling includes the non-sticky part of the workspace header.
  const top = position?.top ? Math.max(0, position.top - position.inset + inset) : 0;
  window.scrollTo(0, split ? 0 : top);
  pane.scrollTop = split ? top : 0;
}

export function ReviewWorkspace({ receipt, onNewReview }: {
  receipt: AnalysisSuccessResponse;
  onNewReview: () => void;
}) {
  const { report, extractedPages } = receipt;
  const model = useMemo(() => buildReview(receipt), [receipt]);
  const header = useRef<HTMLDivElement>(null);
  const tabs = useRef<HTMLDivElement>(null);
  const body = useRef<HTMLDivElement>(null);
  const layout = useReviewLayout(header, tabs, body);
  const split = layout.split && Boolean(extractedPages?.length);
  const [view, setView] = useState<View>("overview");
  const [filter, setFilter] = useState<Filter>("All");
  const [expanded, setExpanded] = useState(new Set<string>());
  const [reviewed, setReviewed] = useState(new Set<string>());
  const [selection, select] = useState<ReviewSelection | null>(null);
  const [open, setOpen] = useState(false);
  const analysis = useRef<HTMLDivElement>(null);
  const positions = useRef(new Map<string, ReadingPosition>());
  const origin = useRef({ view, filter, top: 0, inset: 0 });
  const current = view === "findings" ? filter : view;
  const inset = split ? 0 : layout.inset;
  const stickyHeight = split ? 0 : layout.stickyHeight;
  const warnings = reviewWarnings(receipt, model.unavailable);
  const counts = { findings: model.findings.length, questions: model.questions.length };

  useLayoutEffect(() => {
    const pane = analysis.current!;
    const scroller = split ? pane : window;
    restorePosition(pane, split, inset, positions.current.get(current));
    function remember() {
      positions.current.set(current, { top: split ? pane.scrollTop : window.scrollY, inset });
    }
    scroller.addEventListener("scroll", remember, { passive: true });
    return () => scroller.removeEventListener("scroll", remember);
  }, [current, split, inset]);

  function navigate(next: View, focus = false) {
    setView(next);
    if (focus) requestAnimationFrame(() => analysis.current?.querySelector<HTMLElement>('[role="tabpanel"]')?.focus({ preventScroll: true }));
  }

  function openSource(target: ReviewSelection | null) {
    const top = split ? analysis.current!.scrollTop : window.scrollY;
    origin.current = { view, filter, top, inset };
    select(target);
    setOpen(true);
  }
  function returnToFinding() {
    const id = selection?.returnFocusId ?? "review-source-trigger";
    const from = origin.current;
    setOpen(false);
    setView(from.view);
    setFilter(from.filter);
    requestAnimationFrame(() => {
      const pane = analysis.current;
      if (!pane) return;
      restorePosition(pane, split, inset, from);
      const button = document.getElementById(id) ?? tabs.current?.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!button) return;
      button.focus({ preventScroll: true });
      const rect = button.getBoundingClientRect();
      if (rect.top < (split ? pane.getBoundingClientRect().top : stickyHeight) || rect.bottom > window.innerHeight) {
        button.scrollIntoView({ block: "center" });
      }
    });
  }

  return (
    <main aria-labelledby="completed-review-heading" data-workspace-layout={split ? "split" : "single"}
      onFocusCapture={event => {
        const target = event.target;
        if (split && open && !target.closest("[data-lease-text-viewer]")) setOpen(false);
        if (!stickyHeight || !analysis.current?.contains(target) || target.getAttribute("role") === "tabpanel") return;
        requestAnimationFrame(() => {
          if (document.activeElement !== target) return;
          const top = target.getBoundingClientRect().top;
          if (top < stickyHeight + 4) window.scrollBy(0, top - stickyHeight - 8);
        });
      }}
      className={"bg-background font-sans text-foreground " + (split ? "h-dvh" : "min-h-dvh")}>
      <Tabs.Root value={view} onValueChange={value => navigate(value as View)} className={split ? "flex h-full flex-col" : ""}>
        <div ref={header} className="shrink-0 bg-card">
          <ReviewHeader receipt={receipt} questions={model.questions} reviewed={reviewed} onNewReview={onNewReview}
            onViewText={split ? undefined : () => openSource(null)} />
          {warnings.length > 0 && <div className="bg-warning-surface px-4 py-2 text-sm text-warning sm:px-6">
            <div className="mx-auto max-w-[102rem]">{warnings.map((warning, i) => <p key={i}>{warning}</p>)}</div>
          </div>}
        </div>
        <div ref={tabs} className={"shrink-0 border-b border-border bg-card" + (stickyHeight ? " sticky top-0 z-10" : "")}>
          <Tabs.List aria-label="Review sections" className="mx-auto grid max-w-[105rem] grid-cols-2 px-2 sm:flex sm:flex-wrap sm:gap-x-1 sm:px-6">
            {views.map(([id, label, Icon]) => (
              <Tabs.Tab key={id} value={id}
                className="flex min-h-12 items-center justify-center gap-2 border-b-[3px] border-transparent px-1 pt-0.5 text-[13px] font-semibold text-muted-foreground hover:bg-secondary focus-visible:outline-offset-[-3px] aria-selected:border-evidence aria-selected:text-primary sm:px-3 sm:text-sm lg:px-5">
                <Icon className="hidden shrink-0 min-[850px]:block" aria-hidden size={17} />
                {label}
                {(id === "findings" || id === "questions") && counts[id] > 0 &&
                  <span className="hidden rounded-md bg-secondary px-1.5 py-0.5 text-xs tabular-nums min-[400px]:inline">{counts[id]}</span>}
              </Tabs.Tab>
            ))}
          </Tabs.List>
        </div>
        <div ref={body} className={"mx-auto min-h-0 w-full max-w-[105rem] " + (split ? "grid flex-1" : "")}
          style={split ? { gridTemplateColumns: "minmax(0, " + layout.width + "fr) max(44px, 2.75rem) minmax(0, " + (100 - layout.width) + "fr)", gridTemplateRows: "minmax(0, 1fr)" } : undefined}>
          <div id="review-analysis" ref={analysis} data-analysis-scroll
            className={"min-w-0 bg-card px-4 py-5 text-[0.9375rem] leading-relaxed [overflow-wrap:anywhere] sm:px-7 sm:py-6 lg:px-9 " +
              (split ? "overflow-y-auto overscroll-contain border-r border-border" : "mx-auto max-w-3xl")}>
            <div className="mx-auto max-w-[49rem]">
              {report?.review && <p className="mb-3 text-sm text-muted-foreground">
                {report.review.reviewed} of {report.review.total} text passages reviewed. AI can make mistakes.
              </p>}
              {views.map(([id]) => (
                <Tabs.Panel key={id} value={id} data-active-report-panel={view === id ? id : undefined} className="rounded-sm">
                  {id === "overview" && (report ?
                    <Overview report={report} model={model} onOpen={openSource} selectedSource={selection?.returnFocusId}
                      onFindings={() => navigate("findings", true)} onQuestions={() => navigate("questions", true)} /> :
                    <p role="alert">The report is unavailable. Check the extracted text or start a new review.</p>)}
                  {id === "findings" && <LeaseFindings items={model.findings} filter={filter} selectedId={selection?.findingId}
                    expanded={expanded} onFilter={setFilter} onOpen={openSource}
                    onExpand={(key, next) => setExpanded(prev => {
                      if (next === prev.has(key)) return prev;
                      const copy = new Set(prev);
                      if (next) copy.add(key);
                      else copy.delete(key);
                      return copy;
                    })} />}
                  {id === "questions" && <Questions questions={model.questions} reviewed={reviewed}
                    onOpen={openSource} onToggle={text => setReviewed(prev => {
                      const copy = new Set(prev);
                      if (copy.has(text)) copy.delete(text);
                      else copy.add(text);
                      return copy;
                    })} />}
                  {id === "protections" && <StateLawReportSection receipt={receipt} onOpenEvidence={openSource} />}
                </Tabs.Panel>
              ))}
              <footer className="mt-7 space-y-3 border-t border-border pt-5 text-xs leading-relaxed text-muted-foreground">
                <TechnicalDetailsPanel receipt={receipt} />
                <p>{FIXED_REPORT_DISCLAIMER}</p>
                <p>{LOCAL_LAW_BANNER}</p>
              </footer>
            </div>
          </div>
          {split && <ResizeHandle layout={layout} body={body} />}
          <ReviewSource pages={extractedPages ?? []} fileName={receipt.fileName} extractedFromPdf={receipt.document?.extraction.method === "embedded_text"}
            evidenceIndex={receipt.evidenceIndex} split={split} open={open} selection={selection}
            onChangeIndex={index => {
              select(prev => prev && { ...prev, index });
              setOpen(true);
            }} onReturn={returnToFinding} />
        </div>
      </Tabs.Root>
    </main>
  );
}
