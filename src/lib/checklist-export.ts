import type { DocumentExtraction } from "@/lib/analysis/pipeline/types";
import { escapeMd } from "@/lib/report-export";
import type { BeforeYouSignReport } from "@/lib/analysis/schema";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";
import type { StateLawFinding, StateLawTopicCoverage } from "@/lib/legal-reference/state-law-model";
import { stateLawMarkdown } from "@/lib/legal-reference/state-law-markdown";
import { extractionWarning, FIXED_REPORT_DISCLAIMER } from "@/lib/public-copy";
import { displayFindingProvenance } from "@/lib/display-labels";
import { getStateGuidanceStatus, getStateName, type StateCode, type StateGuidanceStatus } from "@/lib/jurisdiction/states";

function formatEvidence(ev: { page: number; quote: string; evidenceId?: string }): string {
  const page = `p. ${ev.page}`;
  const id = ev.evidenceId ? ` [${ev.evidenceId}]` : "";
  const quote = ev.quote.replace(/\s+/g, " ").trim().slice(0, 120);
  return `${page}${id}: "${quote}"`;
}

export function buildChecklistMarkdown(input: {
  report: BeforeYouSignReport;
  extraction?: DocumentExtraction;
  texasRenterFindings: TexasRenterFinding[];
  stateLawFindings?: StateLawFinding[];
  stateLawCoverage?: StateLawTopicCoverage[];
  fileName?: string;
  stateCode?: StateCode;
  stateGuidance?: StateGuidanceStatus;
}): string {
  const {
    report,
    extraction,
    texasRenterFindings,
    stateLawFindings = [],
    stateLawCoverage,
    fileName,
    stateCode = "TX",
    stateGuidance = getStateGuidanceStatus(stateCode),
  } = input;
  const lines: string[] = [
    "# BeforeYouSign: Question checklist",
    "",
    FIXED_REPORT_DISCLAIMER,
    "",
  ];

  if (fileName) {
    lines.push(`Lease: ${fileName}`, "");
  }

  const warning = extractionWarning(extraction);
  if (warning) lines.push(`**Extraction limits:** ${warning}`, "");

  if (report.review) {
    const { reviewed, total, incompletePages } = report.review;
    lines.push("AI review covered " + reviewed + " of " + total + " passages. Confirm the wording in your lease.", "");
    if (incompletePages.length) lines.push("Review gaps on pages " + incompletePages.join(", "), "");
  }
  lines.push("## Questions to ask", "");
  if (report.questionsToAsk.length) {
    report.questionsToAsk.forEach((q, i) => {
      lines.push(`${i + 1}. ${escapeMd(q)}`);
      const clause = report.review?.clauses.find((c) => c.question.trim() === q);
      for (const ref of clause?.evidence ?? []) {
        lines.push("   - Page " + ref.page + " — " + escapeMd(ref.quote.replace(/\s+/g, " ")));
      }
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push("## Money and fees", "");
  if (report.moneyAndFees.length) {
    report.moneyAndFees.forEach((row) => {
      lines.push(`- **${row.label}:** ${row.value}`);
      row.evidence?.forEach((ev) => lines.push(`  - Source: ${formatEvidence(ev)}`));
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push("## Deadlines and notices", "");
  if (report.deadlinesAndNotice.length) {
    report.deadlinesAndNotice.forEach((row) => {
      lines.push(`- **${row.label}:** ${row.value}`);
      row.evidence?.forEach((ev) => lines.push(`  - Source: ${formatEvidence(ev)}`));
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push("## Terms to review", "");
  if (report.potentialRedFlags.length) {
    report.potentialRedFlags.forEach((f) => {
      lines.push(`- **${f.title}**`);
      lines.push(`  - Origin: ${displayFindingProvenance(f.provenance)}`);
      if (f.explanation) lines.push(`  - ${f.explanation}`);
      f.evidence?.forEach((ev) => lines.push(`  - Source: ${formatEvidence(ev)}`));
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  if (stateLawCoverage) {
    lines.push(...stateLawMarkdown(getStateName(stateCode), stateLawFindings, stateLawCoverage));
  } else if (stateGuidance === "supported") {
    lines.push(`## ${getStateName(stateCode)} renter check`, "");
    if (texasRenterFindings.length) {
      texasRenterFindings.forEach((f) => {
        lines.push(`- **${f.topicLabel}**`);
        lines.push(`  - ${f.questionToAsk}`);
        lines.push(`  - Lease quote (p. ${f.page}): "${f.leaseQuote.replace(/\s+/g, " ").trim().slice(0, 120)}"`);
        if (f.sourceUrl) lines.push(`  - Source: ${f.sourceTitle ?? f.sourceUrl}`);
        if (f.sourceReviewedAt) lines.push(`  - Source last reviewed: ${f.sourceReviewedAt}`);
        if (f.sourceFreshnessWarning) lines.push(`  - ${f.sourceFreshnessWarning}`);
      });
    } else {
      lines.push(`- No ${getStateName(stateCode)} renter check topics were matched in this lease.`);
    }
  } else {
    lines.push("## State-specific guidance", "");
    lines.push(
      `- State-specific renter guidance is not currently available for ${getStateName(stateCode)}. This checklist contains general lease review only.`,
    );
  }
  lines.push("");

  lines.push("## Missing or unclear", "");
  if (report.missingOrUnclear.length) {
    report.missingOrUnclear.forEach((line) => lines.push(`- ${line}`));
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  return lines.join("\n");
}
