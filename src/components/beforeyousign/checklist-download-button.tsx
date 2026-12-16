"use client";

import type { DocumentExtraction } from "@/lib/analysis/pipeline/types";
import type { BeforeYouSignReport } from "@/lib/analysis/schema";
import { buildChecklistMarkdown } from "@/lib/checklist-export";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";
import type { StateCode, StateGuidanceStatus } from "@/lib/jurisdiction/states";
import { DownloadMarkdownButton } from "@/components/beforeyousign/download-markdown-button";

export function ChecklistDownloadButton({
  report,
  extraction,
  texasRenterFindings,
  fileName,
  stateCode = "TX",
  stateGuidance,
}: {
  report: BeforeYouSignReport;
  extraction?: DocumentExtraction;
  texasRenterFindings: TexasRenterFinding[];
  fileName?: string;
  stateCode?: StateCode;
  stateGuidance?: StateGuidanceStatus;
}) {
  return (
    <DownloadMarkdownButton
      label="Download question checklist"
      downloadFileName="beforeyousign-checklist.md"
      buildMarkdown={() => buildChecklistMarkdown({ report, extraction, texasRenterFindings, fileName, stateCode, stateGuidance })}
    />
  );
}
