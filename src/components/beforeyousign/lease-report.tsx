"use client";

import { useMemo, useRef, useState } from "react";
import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { buildReview } from "@/lib/review";
import { extractionWarning } from "@/lib/public-copy";
import { reviewWarnings } from "@/lib/review-warnings";
import { ReviewHeader } from "./review-header";
import { OtherFindings, Overview } from "./lease-report-slides";
import { AskLease } from "./ask-lease";
import { ReviewSource, type ReviewSelection } from "./review-source";
import { StateLawReportSection } from "./state-law-report-section";

export function ReviewWorkspace({ receipt, onNewReview, onReplace, sample }: {
  receipt: AnalysisSuccessResponse;
  onNewReview: () => void;
  sample?: boolean;
  onReplace: () => void;
}) {
  const { report, extractedPages } = receipt;
  const model = useMemo(() => buildReview(receipt), [receipt]);
  const [question, setQuestion] = useState("");
  const [selection, select] = useState<ReviewSelection | null>(null);
  const [open, setOpen] = useState(false);
  const origin = useRef(0);
  const warnings = reviewWarnings(receipt, model.unavailable);
  const coverage = receipt.groundingSummary?.coverage;
  const partial = extractionWarning(receipt.document?.extraction);

  function openSource(target: ReviewSelection | null) {
    origin.current = window.scrollY;
    select(target);
    setOpen(true);
  }

  function returnToFinding() {
    setOpen(false);
    const id = selection?.returnFocusId ?? "review-source-trigger";
    requestAnimationFrame(() => {
      document.getElementById(id)?.focus({ preventScroll: true });
      window.scrollTo(0, origin.current);
    });
  }

  return (
    <main aria-labelledby="completed-review-heading" className="min-h-dvh bg-background font-sans text-foreground">
      <ReviewHeader receipt={receipt} onNewReview={onNewReview}
        onViewText={() => openSource(null)} />
      <div id="review-analysis" className="mx-auto max-w-5xl bg-card px-5 py-7 [overflow-wrap:anywhere] sm:my-6 sm:rounded-3xl sm:border sm:border-border sm:p-10">
        {warnings.length > 0 && <div role="status" className="mb-5 space-y-1 rounded-xl bg-warning-surface p-4 text-sm leading-relaxed text-warning">
          {partial && <h2 className="text-lg font-bold">We couldn’t read the entire lease</h2>}
          {warnings.map((warning, i) => <p key={i}>{warning.startsWith("Partial AI review.") && report?.review?.incompletePages.length
            ? "Partial AI review. Double-check " + (report.review.incompletePages.length === 1 ? "page " : "pages ") + report.review.incompletePages.join(", ") + "."
            : warning}</p>)}
          {(partial || !report) && <button className="min-h-11 font-bold underline" onClick={onReplace}>Upload a clearer PDF or paste the full lease</button>}
        </div>}
        {report ? (
          <>
            <Overview model={model} brief={receipt.brief} onOpen={openSource} limited={warnings.length > 0} />
            <details className="mt-4 border-y border-border py-2">
              <summary className="cursor-pointer py-3 font-bold text-primary">See all lease details</summary>
              {coverage ? <p className="text-sm">
                AI verified {coverage.filter(c => c.status === "verified").length} passages. Built-in checks covered {coverage.filter(c => c.status === "built_in").length} more.
              </p> : report.review && <p className="text-sm">AI reviewed {report.review.reviewed} of {report.review.total} passages.</p>}
              <OtherFindings model={model} onOpen={openSource} />
              {receipt.stateCode === "TX" && <StateLawReportSection receipt={receipt} onOpenEvidence={openSource} />}
            </details>
          </>
        ) : <p role="alert">We couldn’t prepare a review. Check the lease text or try another copy.</p>}
        {report && <AskLease receipt={receipt} model={model} sample={sample} onOpen={openSource} value={question} setValue={setQuestion} />}
        <p className="mt-5 text-sm leading-relaxed text-muted-foreground">
          {receipt.stateCode === "TX" ? "Selected Texas laws only." : "We didn’t check state laws."} Save before closing.
        </p>
      </div>
      <ReviewSource open={open} pages={extractedPages ?? []} fileName={receipt.fileName}
        extractedFromPdf={receipt.document?.extraction.method === "embedded_text"} evidenceIndex={receipt.evidenceIndex}
        selection={selection} onChangeIndex={index => select(prev => prev && { ...prev, index })} onReturn={returnToFinding} />
    </main>
  );
}
