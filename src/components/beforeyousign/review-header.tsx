"use client";

import { useLayoutEffect, useRef } from "react";
import Image from "next/image";
import { BookOpen, Plus } from "lucide-react";
import { ReportDownloadButton } from "./report-download-button";
import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { extractionWarning } from "@/lib/public-copy";

export function ReviewHeader({ receipt, onNewReview, onViewText }: {
  receipt: AnalysisSuccessResponse;
  onNewReview: () => void;
  onViewText?: () => void;
}) {
  const heading = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    window.scrollTo(0, 0);
    heading.current?.focus({ preventScroll: true });
  }, []);

  const { report, fileName, stateCode, stateGuidance, stateLawFindings, stateLawCoverage } = receipt;
  const extraction = receipt.document?.extraction;
  const pages = receipt.extractedPages?.length ?? extraction?.pageCount;
  const warning = extractionWarning(extraction);
  const common = {
    fileName, stateCode, stateGuidance, stateLawFindings, stateLawCoverage,
    questions: [], groundingSummary: receipt.groundingSummary, brief: receipt.brief, aiEvidence: receipt.aiEvidence, mode: receipt.mode, aiStatus: receipt.aiStatus, reportError: receipt.reportError,
    extractedPages: receipt.extractedPages ?? [], evidenceIndex: receipt.evidenceIndex,
    texasRenterFindings: receipt.texasRenterFindings ?? [], extraction,
  };
  const button = "inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg px-2 text-sm sm:px-3 font-semibold text-primary";
  return (
    <header className="border-b border-border bg-card">
      <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-1.5 gap-y-1 sm:gap-x-4 px-4 py-2 sm:px-6 lg:gap-x-7">
        <div className="relative mr-auto h-10 w-28 min-[370px]:w-36 sm:w-[10.5rem] overflow-hidden">
          <Image unoptimized loading="eager" src="/images/before-you-sign-logo.png" alt="BeforeYouSign" width={1024} height={409}
            className="absolute top-1/2 left-1/2 w-[122%] max-w-none -translate-1/2" />
        </div>
        <h1 id="completed-review-heading" ref={heading} tabIndex={-1}
          aria-label={["Your lease review", warning].filter(Boolean).join(". ")}
          aria-describedby="review-file" className="sr-only">
          <span id="review-file">{fileName}</span>
        </h1>
        <div className="flex items-center gap-1 sm:gap-2">
          {onViewText && pages ? (
            <button id="review-source-trigger" aria-label="View lease text" title="View lease text" className={button + " min-w-11 hover:bg-secondary"} onClick={onViewText}>
              <BookOpen size={17} aria-hidden /> <span className="hidden sm:inline">Lease text</span>
            </button>
          ) : null}
          {report && <ReportDownloadButton {...common} report={report}
            deterministicRiskBand={receipt.deterministicRiskBand} deterministicRiskReasons={receipt.deterministicRiskReasons} />}
          <button type="button" title="New review" aria-label="New review" onClick={onNewReview}
            className={button + " min-w-11 border border-control-border hover:bg-secondary"}>
            <Plus aria-hidden size={17} /> <span className="hidden min-[375px]:inline">New<span className="hidden min-[500px]:inline"> review</span></span>
          </button>
        </div>
      </div>
    </header>
  );
}
