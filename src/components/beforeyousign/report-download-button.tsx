"use client";

import type { BeforeYouSignReport } from "@/lib/analysis/schema";
import type { GroundedEvidenceRef } from "@/lib/evidence/types";
import type { AnalysisMode, DocumentExtraction } from "@/lib/analysis/pipeline/types";
import { buildReportMarkdown, sanitizeExportFilename } from "@/lib/report-export";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";
import type { StateCode, StateGuidanceStatus } from "@/lib/jurisdiction/states";
import { DownloadMarkdownButton } from "@/components/beforeyousign/download-markdown-button";

export function ReportDownloadButton({
  report,
  aiEvidence,
  extraction,
  texasRenterFindings,
  fileName,
  mode,
  deterministicRiskBand,
  deterministicRiskReasons,
  stateCode = "TX",
  stateGuidance,
}: {
  report: BeforeYouSignReport;
  aiEvidence?: GroundedEvidenceRef[];
  extraction?: DocumentExtraction;
  texasRenterFindings: TexasRenterFinding[];
  fileName?: string;
  mode?: AnalysisMode;
  deterministicRiskBand?: "low" | "medium" | "high";
  deterministicRiskReasons?: string[];
  stateCode?: StateCode;
  stateGuidance?: StateGuidanceStatus;
}) {
  return (
    <DownloadMarkdownButton
      label="Download full report"
      downloadFileName={fileName ? sanitizeExportFilename(fileName) : "beforeyousign-report.md"}
      buildMarkdown={() =>
        buildReportMarkdown({
          report,
          aiEvidence,
          extraction,
          texasRenterFindings,
          fileName,
          mode,
          deterministicRiskBand,
          deterministicRiskReasons,
          stateCode,
          stateGuidance,
        })
      }
    />
  );
}
