"use client";

import { buildReportMarkdown, sanitizeExportFilename, type ReviewExportInput } from "@/lib/report-export";
import { DownloadMarkdownButton } from "@/components/beforeyousign/download-markdown-button";

export function ReportDownloadButton(input: ReviewExportInput) {
  return (
    <DownloadMarkdownButton
      label="Download full report"
      downloadFileName={input.fileName ? sanitizeExportFilename(input.fileName) : "beforeyousign-report.md"}
      buildMarkdown={() => buildReportMarkdown(input)}
    />
  );
}
