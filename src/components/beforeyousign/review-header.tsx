"use client";

import { useLayoutEffect, useRef } from "react";
import Image from "next/image";
import { Menu } from "@base-ui/react/menu";
import { BookOpen, ChevronDown, Download, Plus } from "lucide-react";
import { labelFocusGuards, watchMenuGuards } from "./label-focus-guards";
import { ReportDownloadButton } from "./report-download-button";
import { ChecklistDownloadButton } from "./checklist-download-button";
import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { getStateName } from "@/lib/jurisdiction/states";
import { extractionWarning } from "@/lib/public-copy";
import type { ReviewQuestion } from "@/lib/review";

export function ReviewHeader({ receipt, questions, reviewed, onNewReview, onViewText }: {
  receipt: AnalysisSuccessResponse;
  questions: ReviewQuestion[];
  reviewed: Set<string>;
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
    questions, aiEvidence: receipt.aiEvidence, mode: receipt.mode, aiStatus: receipt.aiStatus, reportError: receipt.reportError,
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
        <div className="order-last flex min-w-0 basis-full items-center gap-2 min-[900px]:order-none min-[900px]:flex-1 min-[900px]:border-l min-[900px]:border-border min-[900px]:pl-5">
          <div className="min-w-0 flex-1">
            <h1 id="completed-review-heading" ref={heading} tabIndex={-1}
              aria-label={["Your lease review", warning].filter(Boolean).join(". ")}
              aria-describedby="review-file" className="truncate text-sm font-semibold focus:outline-none">
              <span id="review-file" title={fileName}>{fileName}</span>
            </h1>
            <p className="text-xs leading-5 text-muted-foreground">
              {getStateName(stateCode)}{pages ? " · " + pages + (pages === 1 ? " page" : " pages") : ""}
              {" · "}{report?.review ? "AI-assisted" : receipt.aiEvidence?.length ? "AI-selected excerpts" : "Built-in checks"}
            </p>
          </div>
          {onViewText && pages ? (
            <button id="review-source-trigger" aria-label="View lease text" className={button + " hover:bg-secondary"} onClick={onViewText}>
              <BookOpen size={17} aria-hidden /> <span>Lease text</span>
            </button>
          ) : null}
        </div>
        <div ref={watchMenuGuards} className="flex flex-wrap items-center gap-1.5 sm:gap-2">
          {report && (
            <Menu.Root>
              <Menu.Trigger className={button + " bys-primary-action"}>
                <Download size={16} aria-hidden /> Export <ChevronDown size={15} aria-hidden />
              </Menu.Trigger>
              <Menu.Portal>
                <Menu.Positioner align="end" sideOffset={6} className="z-50">
                  <Menu.Popup ref={popup => labelFocusGuards(popup?.parentElement ?? null)} className="max-w-[calc(100vw-1rem)] rounded-xl border border-border bg-card p-1 shadow-lg">
                    <ReportDownloadButton {...common} report={report}
                      deterministicRiskBand={receipt.deterministicRiskBand} deterministicRiskReasons={receipt.deterministicRiskReasons} />
                    {questions.length > 0 && <ChecklistDownloadButton {...common} report={report} reviewed={reviewed} />}
                  </Menu.Popup>
                </Menu.Positioner>
              </Menu.Portal>
            </Menu.Root>
          )}
          <button type="button" title="New review" aria-label="New review" onClick={onNewReview}
            className={button + " min-w-11 border border-control-border hover:bg-secondary"}>
            <Plus aria-hidden size={17} /> <span className="hidden min-[375px]:inline">New<span className="hidden min-[500px]:inline"> review</span></span>
          </button>
        </div>
      </div>
    </header>
  );
}
