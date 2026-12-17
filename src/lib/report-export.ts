import type { BeforeYouSignReport } from "@/lib/analysis/schema";
import { rankedClauses } from "@/lib/analysis/schema";
import type { GroundedEvidenceRef } from "@/lib/evidence/types";
import type { AnalysisMode, DocumentExtraction } from "@/lib/analysis/pipeline/types";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";
import type { StateLawFinding, StateLawTopicCoverage } from "@/lib/legal-reference/state-law-model";
import { stateLawMarkdown } from "@/lib/legal-reference/state-law-markdown";
import { extractionWarning, FIXED_REPORT_DISCLAIMER } from "@/lib/public-copy";
import { displayFindingProvenance, displayReviewPriority, displaySeverity } from "@/lib/display-labels";
import { formatAnalysisModeLabel } from "@/lib/analysis-mode-labels";
import { isClickableGroundedEvidence } from "@/lib/analysis/evidence-click";
import { getStateGuidanceStatus, getStateName, type StateCode, type StateGuidanceStatus } from "@/lib/jurisdiction/states";

function safeText(value: string | null | undefined): string {
  if (value == null) return "";
  return String(value);
}

function formatEvidence(ev: { page: number; quote: string; evidenceId: string }): string {
  const page = `p. ${ev.page}`;
  const id = ` [${ev.evidenceId}]`;
  const quote = safeText(ev.quote).replace(/\s+/g, " ").trim().slice(0, 160);
  return `${page}${id}: "${quote}"`;
}

function formatModeLabel(mode: AnalysisMode | undefined): string {
  return formatAnalysisModeLabel(mode);
}

export function escapeMd(value: string): string {
  return value.replace(/([\\`*_[\]#<>])/g, "\\$1");
}

/** Sanitize a user-provided filename for client-side Markdown download. */
export function sanitizeExportFilename(fileName: string): string {
  const base = fileName
    .replace(/[<>:"/\\|?*\x00-\x1f]/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 80);
  return base.length > 0 ? `${base}-report.md` : "beforeyousign-report.md";
}

export function buildReportMarkdown(input: {
  report: BeforeYouSignReport;
  aiEvidence?: GroundedEvidenceRef[];
  extraction?: DocumentExtraction;
  texasRenterFindings: TexasRenterFinding[];
  stateLawFindings?: StateLawFinding[];
  stateLawCoverage?: StateLawTopicCoverage[];
  fileName?: string;
  mode?: AnalysisMode;
  deterministicRiskBand?: "low" | "medium" | "high";
  deterministicRiskReasons?: string[];
  stateCode?: StateCode;
  stateGuidance?: StateGuidanceStatus;
}): string {
  const {
    report,
    aiEvidence,
    extraction,
    texasRenterFindings,
    stateLawFindings = [],
    stateLawCoverage,
    fileName,
    mode,
    deterministicRiskBand,
    deterministicRiskReasons,
    stateCode = "TX",
    stateGuidance = getStateGuidanceStatus(stateCode),
  } = input;
  const lines: string[] = [
    "# BeforeYouSign: Lease analysis report",
    "",
    FIXED_REPORT_DISCLAIMER,
    "",
  ];

  if (fileName?.trim()) {
    lines.push(`**Lease:** ${escapeMd(fileName.trim())}`, "");
  }

  lines.push(`**Analysis mode:** ${formatModeLabel(mode)}`, "");

  const warning = extractionWarning(extraction);
  if (warning) lines.push(`**Extraction limits:** ${warning}`, "");

  if (report.review) {
    const review = report.review;
    lines.push("## Your lease at a glance", "", review.reviewed + " of " + review.total + " text passages reviewed.", "");
    if (review.incompletePages.length) lines.push("Review gaps on pages " + review.incompletePages.join(", "), "");
    for (const clause of rankedClauses(review).slice(0, 3)) {
      lines.push("- " + escapeMd(clause.title) + " (see item " + (review.clauses.indexOf(clause) + 1) + ")");
    }
    lines.push("", "## Clause walkthrough", "");
    review.clauses.forEach((clause, i) => {
      lines.push("### " + (i + 1) + ". " + escapeMd(clause.title) + " (" + clause.priority + ")", "",
        escapeMd(clause.meaning), "", "**Why it matters**", "", escapeMd(clause.impact), "");
      if (clause.question) lines.push("**What to ask**", "", escapeMd(clause.question), "");
      for (const ref of clause.evidence.filter(isClickableGroundedEvidence)) {
        lines.push("Page " + ref.page + (ref.section ? " · Section " + escapeMd(ref.section) : ""), "",
          "> " + escapeMd(ref.quote).replaceAll("\n", "\n> "), "");
      }
    });
  }
  lines.push(report.review ? "## Rule-based summary" : "## Summary", "", escapeMd(safeText(report.summary)), "");

  if (report.whatYoureAgreeingTo.length) {
    lines.push("### What you're agreeing to", "");
    report.whatYoureAgreeingTo.forEach((line) => lines.push(`- ${escapeMd(safeText(line))}`));
    lines.push("");
  }

  lines.push(
    "## Review priority",
    "",
    `**${displayReviewPriority(report.riskLevel)}**: ${escapeMd(safeText(report.riskReason))}`,
    "",
  );

  if (deterministicRiskBand) {
    lines.push(`Pattern scan hint: ${displayReviewPriority(deterministicRiskBand)}`, "");
    if (deterministicRiskReasons?.length) {
      deterministicRiskReasons.forEach((reason) => lines.push(`- ${escapeMd(safeText(reason))}`));
      lines.push("");
    }
  }

  if (aiEvidence?.length) {
    lines.push("## AI-selected lease excerpts", "");
    for (const evidence of aiEvidence) {
      if (!isClickableGroundedEvidence(evidence)) continue;
      const runs = evidence.quote.match(/`+/g) ?? [];
      const fence = "`".repeat(Math.max(2, ...runs.map((run) => run.length)) + 1);
      lines.push(`Page ${evidence.page} [${evidence.evidenceId}]`, "", fence, evidence.quote, fence, "");
    }
  }

  lines.push("## Money and fees", "");
  if (report.moneyAndFees.length) {
    report.moneyAndFees.forEach((row) => {
      lines.push(`- **${escapeMd(safeText(row.label))}:** ${escapeMd(safeText(row.value))}`);
      row.evidence
        ?.filter(isClickableGroundedEvidence)
        .forEach((ev) => lines.push(`  - Source: ${formatEvidence(ev)}`));
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push("## Deadlines and notices", "");
  if (report.deadlinesAndNotice.length) {
    report.deadlinesAndNotice.forEach((row) => {
      lines.push(`- **${escapeMd(safeText(row.label))}:** ${escapeMd(safeText(row.value))}`);
      row.evidence
        ?.filter(isClickableGroundedEvidence)
        .forEach((ev) => lines.push(`  - Source: ${formatEvidence(ev)}`));
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push("## Responsibilities", "");
  if (report.responsibilities.length) {
    report.responsibilities.forEach((line) => lines.push(`- ${escapeMd(safeText(line))}`));
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push("## Terms to review", "");
  if (report.potentialRedFlags.length) {
    report.potentialRedFlags.forEach((f) => {
      lines.push(`- **${escapeMd(safeText(f.title))}** (${displaySeverity(f.severity)})`);
      lines.push(`  - Origin: ${displayFindingProvenance(f.provenance)}`);
      if (f.explanation) lines.push(`  - ${escapeMd(safeText(f.explanation))}`);
      if (f.whyItMatters) lines.push(`  - Why it matters: ${escapeMd(safeText(f.whyItMatters))}`);
      f.evidence
        ?.filter(isClickableGroundedEvidence)
        .forEach((ev) => lines.push(`  - Source: ${formatEvidence(ev)}`));
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push("## Questions to ask", "");
  if (report.questionsToAsk.length) {
    report.questionsToAsk.forEach((q, i) => lines.push(`${i + 1}. ${escapeMd(safeText(q))}`));
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push("## Next steps", "");
  if (report.nextSteps.length) {
    report.nextSteps.forEach((step) => lines.push(`- ${escapeMd(safeText(step))}`));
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
        lines.push(`- **${escapeMd(safeText(f.topicLabel))}**`);
        lines.push(`  - ${escapeMd(safeText(f.questionToAsk))}`);
        lines.push(
          `  - Lease quote (p. ${f.page}): "${escapeMd(safeText(f.leaseQuote).replace(/\s+/g, " ").trim().slice(0, 160))}"`,
        );
        if (f.sourceUrl) {
          lines.push(`  - Source: ${escapeMd(f.sourceTitle ?? f.sourceUrl)}`);
        }
        if (f.sourceReviewedAt) lines.push(`  - Source last reviewed: ${escapeMd(f.sourceReviewedAt)}`);
        if (f.sourceFreshnessWarning) lines.push(`  - ${escapeMd(f.sourceFreshnessWarning)}`);
      });
    } else {
      lines.push(`- No ${getStateName(stateCode)} renter check topics were matched in this lease.`);
    }
  } else {
    lines.push("## State-specific guidance", "");
    lines.push(
      `- State-specific renter guidance is not currently available for ${getStateName(stateCode)}. This report contains general lease review only.`,
    );
  }
  lines.push("");

  lines.push("## Missing or unclear", "");
  if (report.missingOrUnclear.length) {
    report.missingOrUnclear.forEach((line) => lines.push(`- ${escapeMd(safeText(line))}`));
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  return lines.join("\n");
}
