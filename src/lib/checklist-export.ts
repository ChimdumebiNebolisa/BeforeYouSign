import { escapeMd, markdownReview, type ReviewExportInput } from "@/lib/report-export";
import { FIXED_REPORT_DISCLAIMER } from "@/lib/public-copy";
import { displayFindingProvenance } from "@/lib/display-labels";
import { formatAnalysisModeLabel } from "@/lib/analysis-mode-labels";

export function buildChecklistMarkdown(input: ReviewExportInput & { reviewed?: ReadonlySet<string> }): string {
  const { report, fileName } = input;
  const { questionLines, factLines, stateLines, warnings, sources, model } = markdownReview(input, input.reviewed);
  const lines: string[] = [
    "# BeforeYouSign: Question checklist",
    "",
    FIXED_REPORT_DISCLAIMER,
    "",
  ];

  if (fileName) {
    lines.push(`Lease: ${escapeMd(fileName)}`, "");
  }

  if (input.mode) lines.push("**Analysis mode:** " + formatAnalysisModeLabel(input.mode), "");
  lines.push(...warnings);

  if (report.review) {
    const { reviewed, total } = report.review;
    lines.push("AI review covered " + reviewed + " of " + total + " passages. Confirm the wording in your lease.", "");
  }
  lines.push(...questionLines, ...factLines);

  if (model) {
    if (model.priority.length) lines.push("## Serious concerns", "");
    for (const item of model.priority) {
      lines.push("- **" + escapeMd(item.title) + "** " + (item.law ? "· May conflict with law. " : "") + escapeMd(item.meaning + " " + item.impact));
      for (const source of item.law?.sources ?? []) lines.push("  - " + escapeMd(source.citation) + " " + source.url);
    }
    lines.push("", ...stateLines);
    return lines.join("\n");
  }
  lines.push("## Terms to review", "");
  if (report.potentialRedFlags.length) {
    report.potentialRedFlags.forEach((f) => {
      lines.push(`- **${escapeMd(f.title)}**`);
      lines.push(`  - Origin: ${displayFindingProvenance(f.provenance)}`);
      if (f.explanation) lines.push(`  - ${escapeMd(f.explanation)}`);
      lines.push(...sources(f.evidence));
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push(...stateLines);

  lines.push("## Missing or unclear", "");
  if (report.missingOrUnclear.length) {
    report.missingOrUnclear.forEach((line) => lines.push(`- ${escapeMd(line)}`));
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  return lines.join("\n");
}
