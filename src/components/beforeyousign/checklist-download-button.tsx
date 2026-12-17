"use client";

import type { DocumentExtraction } from "@/lib/analysis/pipeline/types";
import type { BeforeYouSignReport } from "@/lib/analysis/schema";
import { buildChecklistMarkdown } from "@/lib/checklist-export";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";
import type { StateLawFinding, StateLawTopicCoverage } from "@/lib/legal-reference/state-law-model";
import type { StateCode, StateGuidanceStatus } from "@/lib/jurisdiction/states";
import { DownloadMarkdownButton } from "@/components/beforeyousign/download-markdown-button";

export function ChecklistDownloadButton({
  report,
  extraction,
  texasRenterFindings,
  stateLawFindings,
  stateLawCoverage,
  fileName,
  stateCode = "TX",
  stateGuidance,
}: {
  report: BeforeYouSignReport;
  extraction?: DocumentExtraction;
  texasRenterFindings: TexasRenterFinding[];
  stateLawFindings?: StateLawFinding[];
  stateLawCoverage?: StateLawTopicCoverage[];
  fileName?: string;
  stateCode?: StateCode;
  stateGuidance?: StateGuidanceStatus;
}) {
  return (
    <DownloadMarkdownButton
      label="Download question checklist"
      downloadFileName="beforeyousign-checklist.md"
      buildMarkdown={() => buildChecklistMarkdown({ report, extraction, texasRenterFindings, stateLawFindings, stateLawCoverage, fileName, stateCode, stateGuidance })}
    />
  );
}
