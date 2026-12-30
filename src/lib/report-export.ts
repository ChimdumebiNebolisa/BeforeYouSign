import type { BeforeYouSignReport, EvidenceRef, LeaseFact } from "@/lib/analysis/schema";
import type { AnalysisSuccessResponse, DocumentExtraction } from "@/lib/analysis/pipeline/types";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";
import type { StateLawFinding } from "@/lib/legal-reference/state-law-model";
import { stateLawMarkdown } from "@/lib/legal-reference/state-law-markdown";
import { FIXED_REPORT_DISCLAIMER } from "@/lib/public-copy";
import { displayFindingProvenance, displayReviewPriority, displaySeverity } from "@/lib/display-labels";
import { formatAnalysisModeLabel } from "@/lib/analysis-mode-labels";
import { isClickableGroundedEvidence, type ClickableGroundedEvidence } from "@/lib/analysis/evidence-click";
import { resolveVerifiedEvidence } from "@/lib/evidence/resolve-verified-evidence";
import { getStateGuidanceStatus, getStateName } from "@/lib/jurisdiction/states";
import { buildReview, factValue, stateEvidence, type ReviewQuestion } from "@/lib/review";
import { topicsFor, rentConflict, moveInSubtotal, type LeaseBrief } from "@/lib/lease-brief";
import { reviewWarnings } from "@/lib/review-warnings";

export type ReviewExportInput = {
  report: BeforeYouSignReport;
  questions?: ReviewQuestion[];
  brief?: LeaseBrief;
  extraction?: DocumentExtraction;
  texasRenterFindings: TexasRenterFinding[];
} & Partial<Pick<AnalysisSuccessResponse, "aiEvidence" | "groundingSummary" | "extractedPages" | "evidenceIndex" |
  "stateLawFindings" | "stateLawCoverage" | "fileName" | "mode" | "aiStatus" | "reportError" |
  "deterministicRiskBand" | "deterministicRiskReasons" | "stateCode" | "stateGuidance">>;

function safeText(value: string | null | undefined): string {
  if (value == null) return "";
  return String(value);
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

function reviewSections(model: ReturnType<typeof buildReview>, sources: (refs: EvidenceRef[]) => string[], brief?: LeaseBrief) {
  const lines: string[] = [];
  function lawNotes(item: typeof model.findings[number], explanation = item.meaning) {
    if (!item.law) return;
    if (!explanation.includes(item.law.summary)) lines.push("  - " + escapeMd(item.law.summary));
    for (const source of item.law.sources) lines.push("  - " + escapeMd(source.citation) + " " + source.url);
    lines.push("  - Sources checked " + item.law.verifiedOn);
  }
  function section(label: string, items: typeof model.findings) {
    if (!items.length) return;
    lines.push("## " + label, "");
    let previousTitle = "";
    for (const item of items) {
      if (item.category === "Missing or unclear") {
        lines.push("- " + escapeMd(item.meaning));
        continue;
      }
      if (item.title !== previousTitle || item.law) {
        lines.push("- **" + escapeMd(item.title) + "**" + (item.law ? " · May conflict with law" : ""));
      }
      previousTitle = item.law ? "" : item.title;
      lines.push("  - " + escapeMd([item.meaning, item.impact].filter(Boolean).join(" ")), ...(item.refs.length ? sources(item.refs) : []));
      lawNotes(item);
    }
    lines.push("");
  }
  if (model.overview) lines.push(escapeMd([rentConflict(model), model.overview.impact].filter(Boolean).join(" ")), "");
  const subtotal = moveInSubtotal(model.costs);
  if (subtotal) lines.push("Due by move-in for " + subtotal.due.map(i => escapeMd(i.title)).join(" and ") + " · " + subtotal.amount, "");
  const groups = topicsFor(model, brief);
  if (groups.length) lines.push("## What to watch for", "");
  for (const group of groups) {
    const law = group.items.some(item => item.law);
    lines.push("### " + escapeMd(group.title) + (law ? " · May conflict with law" : ""), "",
      escapeMd(group.text), "", ...sources(group.items.flatMap(item => item.refs)));
    for (const item of group.items) lawNotes(item, group.text);
    lines.push("");
  }
  section("Your responsibilities", model.responsibilities.filter(item => !model.priority.includes(item) && !item.repeated));
  section("Other lease details", model.other);
  return lines;
}

/** Apply the workspace's source checks to both downloads, including mixed-validity citations. */
export function markdownReview(input: ReviewExportInput, reviewed?: ReadonlySet<string>) {
  const { report, extraction, stateCode = "TX", stateLawCoverage, stateLawFindings = [],
    texasRenterFindings, extractedPages, evidenceIndex, stateGuidance = getStateGuidanceStatus(stateCode) } = input;
  function verified(ref: EvidenceRef): ref is ClickableGroundedEvidence {
    if (extractedPages) return Boolean(resolveVerifiedEvidence(ref, extractedPages, evidenceIndex));
    // Older standalone callers may have no extracted text for a second check.
    if (!isClickableGroundedEvidence(ref)) return false;
    if (!evidenceIndex) return true;
    const entry = evidenceIndex[ref.evidenceId];
    return entry?.page === ref.page && entry.startIndex === ref.startIndex &&
      entry.endIndex === ref.endIndex && entry.quote === ref.quote;
  }
  const stateVerified = (finding: StateLawFinding | TexasRenterFinding) =>
    (!extractedPages && !evidenceIndex) || verified(stateEvidence(finding));

  function sources(refs: EvidenceRef[] = []) {
    if (!refs.length) return ["  - No verified passage linked."];
    const valid = refs.filter(verified);
    const unique = new Map(valid.map(ref => [ref.evidenceId, ref]));
    const lines = [...unique.values()].map(ref => {
      const label = extractedPages ? "Page " + ref.page : "Source: p. " + ref.page + " [" + escapeMd(ref.evidenceId) + "]";
      return "  - " + label + ': "' + escapeMd(ref.quote.replace(/\s+/g, " ").trim()) + '"';
    });
    if (valid.length !== refs.length) lines.push("  - Source unavailable for part or all of this finding. Check the original wording.");
    return lines;
  }
  function facts(rows: LeaseFact[]) {
    if (!rows.length) return ["- None listed in this report.", ""];
    return [...rows.flatMap(row => [
      "- **" + escapeMd(row.label) + ":** " + escapeMd(factValue(row)),
      ...(row.timing ? ["  - Timing: " + row.timing] : []),
      ...(row.condition ? ["  - " + escapeMd(row.condition)] : []),
      ...sources(row.evidence),
    ]), ""];
  }

  const model = extractedPages && buildReview({ ...input, extractedPages, stateCode });
  const questions = input.questions ?? (model
    ? model.questions
    : report.questionsToAsk.map(text => ({
      text, refs: report.review?.clauses.filter(clause => clause.question.trim() === text).flatMap(clause => clause.evidence) ?? [],
    })));
  const questionLines = ["## Questions to ask", ""];
  questions.forEach(({ text, refs }, i) => {
    const check = reviewed ? (reviewed.has(text) ? "[x] " : "[ ] ") : "";
    questionLines.push((i + 1) + ". " + check + escapeMd(text));
    for (const ref of refs.filter(verified)) {
      questionLines.push("   - Page " + ref.page + " — " + escapeMd(ref.quote.replace(/\s+/g, " ")));
    }
  });
  if (!questions.length) questionLines.length = 0;
  questionLines.push("");

  const references = [...report.moneyAndFees, ...report.deadlinesAndNotice,
    ...report.potentialRedFlags, ...(report.review?.clauses ?? [])];
  const unavailable = references.some(row => row.evidence?.some(ref => !verified(ref))) ||
    questions.some(({ refs }) => refs.some(ref => !verified(ref))) ||
    input.aiEvidence?.some(ref => !verified(ref)) ||
    (stateLawCoverage ? stateLawFindings : texasRenterFindings).some(f => !stateVerified(f));
  const warnings = reviewWarnings({ ...input, stateCode, document: extraction ? { extraction } : undefined }, unavailable)
    .flatMap(message => [escapeMd(message), ""]);
  const money = model ? model.costs.map(item => ({ ...item.fact!, evidence: item.refs,
    ...(item.price ? { value: item.price } : {}),
    ...(item.uncertain && item.priority < 3 ? { condition: item.meaning } : {}) })) : report.moneyAndFees;
  const dates = model ? model.deadlines.map(item => ({ ...item.fact!, evidence: item.refs,
    ...(item.title === "Renewal notice" ? { condition: [item.fact!.condition, item.impact].filter(Boolean).join(" ") } : {}) })) : report.deadlinesAndNotice;
  const factLines = ["## Money and fees", "", ...facts(money), "## Deadlines and notices", "", ...facts(dates)];
  if (model && unavailable) {
    factLines.push("Source unavailable for part or all of a finding. Check the original wording.", "");
    for (const row of [...report.moneyAndFees, ...report.deadlinesAndNotice]) {
      if (!row.evidence?.some(verified) || row.evidence.every(verified)) continue;
      factLines.push("Unverified term. Confirm the complete clause before relying on this amount.", ...facts([row]));
    }
  }

  const stateLines: string[] = [];
  if (stateCode === "US") {
    stateLines.push("We didn’t check state laws.");
  } else if (stateLawCoverage) {
    stateLines.push(...stateLawMarkdown(getStateName(stateCode), stateLawFindings.filter(finding =>
      finding.state === stateCode && (!model || finding.outcome !== "potential_mismatch" || !stateVerified(finding))), stateLawCoverage, stateVerified));
  } else if (stateCode === "TX" && stateGuidance === "supported") {
    stateLines.push("## Texas renter check", "");
    if (!texasRenterFindings.length) stateLines.push("- No Texas renter check topics were matched in this lease.");
    for (const f of texasRenterFindings) {
      stateLines.push("- **" + escapeMd(f.topicLabel) + "**", "  - " + escapeMd(f.questionToAsk));
      stateLines.push(stateVerified(f)
        ? '  - Lease quote (p. ' + f.page + '): "' + escapeMd(f.leaseQuote.replace(/\s+/g, " ").trim()) + '"'
        : "  - Exact passage unavailable.");
      if (f.sourceUrl) stateLines.push("  - Source: " + escapeMd(f.sourceTitle ?? f.sourceUrl));
      if (f.sourceReviewedAt) stateLines.push("  - Source last reviewed: " + escapeMd(f.sourceReviewedAt));
      if (f.sourceFreshnessWarning) stateLines.push("  - " + escapeMd(f.sourceFreshnessWarning));
    }
  } else {
    stateLines.push("## State-specific guidance", "",
      "- State-specific renter guidance is not currently available for " + getStateName(stateCode) +
      ". This is a general lease review only.");
  }
  stateLines.push("");
  return { questionLines, factLines, stateLines, warnings, verified, sources, model };
}

export function buildReportMarkdown(input: ReviewExportInput): string {
  const { report, aiEvidence, fileName, mode, deterministicRiskBand, deterministicRiskReasons } = input;
  const { questionLines, factLines, stateLines, warnings, verified, sources, model } = markdownReview(input);
  const lines: string[] = [
    "# BeforeYouSign: Lease analysis report",
    "",
    FIXED_REPORT_DISCLAIMER,
    "",
  ];

  if (fileName?.trim() && fileName !== "pasted-lease.txt") {
    lines.push(`**Lease:** ${escapeMd(fileName.trim())}`, "");
  }

  lines.push(`**Analysis mode:** ${formatAnalysisModeLabel(mode)}`, "");

  lines.push(...warnings);

  if (model) {
    lines.push(...factLines, ...reviewSections(model, sources, input.brief), ...questionLines, ...stateLines);
    const coverage = input.groundingSummary?.coverage;
    if (coverage?.length) {
      const verifiedCount = coverage.filter(c => c.status === "verified").length;
      const builtInCount = coverage.filter(c => c.status === "built_in").length;
      lines.push("", "## Review coverage", "", "AI verified " + verifiedCount + (verifiedCount === 1 ? " passage." : " passages."));
      if (builtInCount) lines.push("Built-in checks covered " + builtInCount + " more.");
    } else if (report.review) {
      lines.push("", "AI reviewed " + report.review.reviewed + " of " + report.review.total + " passages.");
    }
    return lines.join("\n");
  }
  if (report.review) {
    const review = report.review;
    lines.push("## Clause walkthrough", "", review.reviewed + " of " + review.total + " text passages reviewed.", "");
    review.clauses.forEach((clause, i) => {
      lines.push("### " + (i + 1) + ". " + escapeMd(clause.title) + " (" + clause.priority + ")", "",
        escapeMd(clause.meaning), "");
      if (clause.impact) lines.push(escapeMd(clause.impact), "");
      if (clause.question) lines.push("**What to ask**", "", escapeMd(clause.question), "");
      const valid = clause.evidence.filter(verified);
      if (valid.length !== clause.evidence.length) lines.push("Source unavailable for part or all of this finding. Check the original wording.", "");
      for (const ref of valid) {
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

  const excerpts = aiEvidence?.filter(verified);
  if (excerpts?.length) {
    lines.push("## AI-selected lease excerpts", "");
    for (const evidence of excerpts) {
      const runs = evidence.quote.match(/`+/g) ?? [];
      const fence = "`".repeat(Math.max(2, ...runs.map((run) => run.length)) + 1);
      lines.push(`Page ${evidence.page} [${evidence.evidenceId}]`, "", fence, evidence.quote, fence, "");
    }
  }

  lines.push(...factLines);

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
      lines.push(...sources(f.evidence));
    });
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push(...questionLines);

  lines.push("## Next steps", "");
  if (report.nextSteps.length) {
    report.nextSteps.forEach((step) => lines.push(`- ${escapeMd(safeText(step))}`));
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  lines.push(...stateLines);

  lines.push("## Missing or unclear", "");
  if (report.missingOrUnclear.length) {
    report.missingOrUnclear.forEach((line) => lines.push(`- ${escapeMd(safeText(line))}`));
  } else {
    lines.push("- None listed in this report.");
  }
  lines.push("");

  return lines.join("\n");
}
