"use client";

import { buildChecklistMarkdown } from "@/lib/checklist-export";
import { DownloadMarkdownButton } from "@/components/beforeyousign/download-markdown-button";

export function ChecklistDownloadButton(input: Parameters<typeof buildChecklistMarkdown>[0]) {
  return (
    <DownloadMarkdownButton
      label="Download question checklist"
      downloadFileName="beforeyousign-checklist.md"
      buildMarkdown={() => buildChecklistMarkdown(input)}
    />
  );
}
