import { classifyLeaseMoneyLabel, normalizeReportForCredibility } from "@/lib/analysis/report-normalization";
import type { BeforeYouSignReport, FindingCategory } from "@/lib/analysis/schema";
import { SPELLED_NUMBER_PATTERN, type RuleBasedFinding } from "@/lib/analysis/rules";
import { assignsMajorRepairsToTenant, hasUtilityPayer, type DeterministicLeaseRisk } from "@/lib/analysis/scoring";
import { FIXED_REPORT_DISCLAIMER } from "@/lib/public-copy";
import type { ExtractedTextPage } from "@/lib/pdf/extract-text";
import type { EvidenceRegistry } from "@/lib/evidence/types";
import { registerSpanEvidence } from "@/lib/evidence/registry";
import { resolveQuoteToChunk } from "@/lib/evidence/segment";
import type { GroundedEvidenceRef } from "@/lib/evidence/types";
import { isEvidenceRelevantToFindingCategory } from "@/lib/analysis/evidence-relevance";

function extractCurrencyValue(text: string): string | null {
  const match = text.match(/\$[\d,]+(?:\.\d{2})?\b/);
  return match ? match[0] : null;
}

function extractFeeValue(text: string): string | null {
  const capped = text.match(/^[^$%]*\b(up to\s+\$[\d,]+(?:\.\d{2})?\b)/i);
  if (capped) return capped[1];
  const percentagePlusDaily = text.match(/\b\d+(?:\.\d+)?\s*%[^$.;\n]{0,80}\bplus\s+\$[\d,]+(?:\.\d{2})?\s+(?:for\s+)?(?:each|per)\s+(?:additional\s+)?day\b/i);
  if (percentagePlusDaily) return percentagePlusDaily[0];
  const greaterOf = text.match(
    /\b(?:greater|lesser)\s+of\s+(?:\$[\d,]+(?:\.\d{2})?\s*,?\s*or\s+\d+(?:\.\d+)?\s*%\s+of\s+(?:the\s+)?(?:(?:current|monthly|past-due|unpaid)\s+){0,3}(?:rent|balance|amount\s+due)|\d+(?:\.\d+)?\s*%\s+of\s+(?:the\s+)?(?:(?:current|monthly|past-due|unpaid)\s+){0,3}(?:rent|balance|amount\s+due)\s*,?\s*or\s+\$[\d,]+(?:\.\d{2})?)\b/i,
  );
  if (greaterOf) return greaterOf[0];

  const percentageOfRent = text.match(
    /\b\d+(?:\.\d+)?\s*%\s+of\s+(?:the\s+)?(?:(?:(?:then[-\s])?current|monthly|daily|past-due|unpaid)\s+){0,3}(?:rental\s+rate|rent|balance|amount\s+due)(?:\s+per\s+(?:annum|year|month))?\b/i,
  );
  if (percentageOfRent) return percentageOfRent[0];

  const percentageRate = text.match(
    /\b\d+(?:\.\d+)?\s*%(?:\s+per\s+(?:annum|year|month))?/i,
  );
  if (percentageRate) return percentageRate[0];

  const monthsOfRent = text.match(
    /\b(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*\(\s*\d{1,2}\s*\))?|\d{1,2})\s+months?['’]?\s+(?:of\s+)?(?:base\s+)?rent\b/i,
  );
  if (monthsOfRent) return monthsOfRent[0];

  const fixedPlusRate = text.match(
    /\$[\d,]+(?:\.\d{2})?\s*,?\s*(?:plus|and|\+)\s+\$[\d,]+(?:\.\d{2})?\s*(?:per|\/)\s*(?:day|week|month|year)\b/i,
  );
  if (fixedPlusRate) return fixedPlusRate[0];

  const currencyRate = text.match(
    /\$[\d,]+(?:\.\d{2})?\s*(?:per\s+(?:day|week|month|year|diem|delivery|package|vehicle)|\/\s*(?:day|week|month|year)|monthly)\b/i,
  );
  return currencyRate ? currencyRate[0] : extractCurrencyValue(text);
}

function extractDeadlineValue(text: string): string | null {
  const dayWindow = text.match(
    /\b(?:[a-z]+\s*\(\s*)?\d{1,3}\s*\)?(?:[-\s\u2010-\u2015])*(?:(?:calendar|business)\s+)?(?:days?|hours?)\b/i,
  );
  if (dayWindow) return dayWindow[0];

  const spelledDayWindow = text.match(
    new RegExp(`\\b${SPELLED_NUMBER_PATTERN}[-\\s]+(?:(?:calendar|business)\\s+)?(?:days?|hours?)\\b`, "i"),
  );
  if (spelledDayWindow) return spelledDayWindow[0];

  if (/\bnotice\b/i.test(text)) {
    const months = text.match(
      new RegExp("\\b(?:" + SPELLED_NUMBER_PATTERN + "(?:\\s*\\(\\s*\\d{1,2}\\s*\\))?|\\d{1,2})[-\\s]+(?:full\\s+)?(?:calendar\\s+)?months?\\b(?![- ]term)", "i"),
    );
    if (months) return months[0];
  }

  const date = text.match(
    /\b(?:(?:january|february|march|april|may|june|july|august|september|october|november|december)\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|(?:0?[1-9]|1[0-2])\/(?:0?[1-9]|[12]\d|3[01])\/\d{2,4}|(?:the\s+)?\d{1,2}(?:st|nd|rd|th)\s+day\s+of\s+(?:the\s+)?month)\b/i,
  );
  return date ? date[0] : null;
}

function normalizeQuoteKey(text: string): string {
  return text
    .toLowerCase()
    .replace(/\s+/g, " ")
    .replace(/[“”"']/g, "")
    .trim();
}

type RedFlagSeverity = "minor" | "moderate" | "critical";

const RED_FLAG_SEVERITY_RANK: Record<RedFlagSeverity, number> = {
  minor: 1,
  moderate: 2,
  critical: 3,
};

function findingSeverity(finding: RuleBasedFinding): RedFlagSeverity {
  const quote = finding.quote;
  const aggressiveLatePercentage =
    finding.category === "fees" &&
    /\blate\b/i.test(quote) &&
    Array.from(quote.matchAll(/\b(\d+(?:\.\d+)?)\s*%/g)).some(
      (match) => Number(match[1]) >= 10,
    );
  const dailyLateCharge =
    finding.category === "fees" &&
    /\blate\b/i.test(quote) &&
    /\b(?:per|each)\s+day\b|\bdaily\b/i.test(quote);
  const remainderOfRent =
    finding.category === "fees" &&
    /\bearly\s+terminat/i.test(quote) &&
    /\bremainder\s+of\s+(?:the\s+)?rent\b/i.test(quote);

  if (aggressiveLatePercentage || dailyLateCharge || remainderOfRent) return "critical";
  if (finding.category === "fees" || finding.category === "notice") return "moderate";
  if (finding.category === "renewal" && /\b(?:automatic|auto[\s-]?renew)/i.test(quote)) {
    return "moderate";
  }
  if (finding.category === "maintenance" && assignsMajorRepairsToTenant(quote)) {
    return "moderate";
  }
  if (finding.category === "utilities" && !hasUtilityPayer(quote)) {
    return "moderate";
  }
  return "minor";
}

function shortClause(text: string, maxChars: number): string {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxChars) return normalized;
  const slice = normalized.slice(0, maxChars);
  const breakAt = slice.lastIndexOf(" ");
  const base = breakAt > maxChars * 0.55 ? slice.slice(0, breakAt).trimEnd() : slice.trimEnd();
  return `${base}...`;
}

function feeLabelFromQuote(quote: string): string {
  return classifyLeaseMoneyLabel(quote) ?? "Additional fee";
}

function noticeLabelFromQuote(quote: string): string {
  const q = quote.toLowerCase();
  if (/\brent increase\b|\bincrease rent\b|\brent may be adjusted\b/.test(q)) {
    return "Rent increase notice";
  }
  if (/\b(?:entry|entering|access)\b/.test(q)) return "Entry notice";
  if (/\bmov(?:e|ing)[ -]?out\b|\bvacat(?:e|ed|ing)\b/.test(q)) {
    return "Move-out notice";
  }
  if (/\brenew\b|\bnon-renew\b|\bend of the initial term\b|\bmonth-to-month\b/.test(q)) {
    return "Renewal notice";
  }
  if (/\btermination\b|\bterminate\b/.test(q)) {
    return "Termination notice";
  }
  return "Notice requirement";
}

type FallbackClauseKind =
  | "monthly-rent"
  | "security-deposit"
  | "late-fee"
  | "early-termination"
  | "returned-payment"
  | "utility-billing-fee"
  | "admin-open-ended-fee"
  | "application-processing-fee"
  | "pet-fee"
  | "parking-fee"
  | "cleaning-fee"
  | "package-fee"
  | "renewal-notice"
  | "maintenance"
  | "entry"
  | "subletting"
  | "guests"
  | "utilities"
  | "general-fee"
  | "general";

function classifyFallbackClause(
  category: RuleBasedFinding["category"],
  quote: string,
): FallbackClauseKind {
  const q = quote.toLowerCase();
  const feeLabel = classifyLeaseMoneyLabel(quote);

  if (category === "maintenance") return "maintenance";
  if (category === "utilities") return "utilities";
  if (category === "renewal") return "renewal-notice";
  if (category === "notice") {
    if (/\blandlord\b[^.\n]{0,140}\b(?:enter|entry|access)\b|\bentry\b/.test(q)) return "entry";
    return "renewal-notice";
  }

  switch (feeLabel) {
    case "Monthly rent":
      return "monthly-rent";
    case "Security deposit":
      return "security-deposit";
    case "Late fee":
      return "late-fee";
    case "Early termination fee":
      return "early-termination";
    case "Returned payment fee":
      return "returned-payment";
    case "Utility billing fee":
      return "utility-billing-fee";
    case "Administrative fee":
      return /\$/.test(q) ? "general-fee" : "admin-open-ended-fee";
    case "Application fee":
    case "Processing fee":
      return "application-processing-fee";
    case "Pet fee":
      return "pet-fee";
    case "Parking fee":
      return "parking-fee";
    case "Cleaning fee":
      return "cleaning-fee";
    case "Package fee":
      return "package-fee";
  }

  if (/\bfees?\s+may\s+apply\b|\bat (?:the )?landlord'?s? discretion\b|\bdiscretion\b|\bupdated\b|\bsubject to change\b/.test(q)) {
    return "admin-open-ended-fee";
  }
  if (category === "fees" || category === "deposit") return "general-fee";
  return "general";
}

function findingCategoryForKind(
  kind: FallbackClauseKind,
  sourceCategory: RuleBasedFinding["category"],
): FindingCategory {
  switch (kind) {
    case "pet-fee":
      return "pets";
    case "entry":
      return "entry";
    case "subletting":
      return "subletting";
    case "guests":
      return "guests";
    case "early-termination":
      return "termination";
    case "maintenance":
      return "maintenance";
    case "utilities":
      return "utilities";
    case "renewal-notice":
      return sourceCategory === "renewal" ? "renewal" : "notice";
    default:
      return "fees";
  }
}

function fallbackFlagTitle(category: RuleBasedFinding["category"], quote: string): string {
  switch (classifyFallbackClause(category, quote)) {
    case "monthly-rent":
      return "Rent payment terms need review";
    case "security-deposit":
      return "Security deposit needs review";
    case "late-fee":
      return "Late fee may increase housing cost";
    case "early-termination":
      return "Early termination cost needs review";
    case "returned-payment":
      return "Returned payment fee needs review";
    case "utility-billing-fee":
      return "Utility billing fee needs review";
    case "admin-open-ended-fee":
      return "Open-ended fee terms need review";
    case "application-processing-fee":
      return "Application or processing fee needs review";
    case "pet-fee":
      return "Pet fee may increase housing cost";
    case "parking-fee":
      return "Parking fee may increase housing cost";
    case "cleaning-fee":
      return "Cleaning fee may affect move-out cost";
    case "package-fee":
      return "Package fee may add extra costs";
    case "renewal-notice":
      return category === "notice" ? "Check the notice deadline" : "Renewal terms may limit flexibility";
    case "maintenance":
      return "Maintenance responsibility may need clarification";
    case "entry":
      return "Landlord entry terms may need review";
    case "subletting":
      return "Subletting limits may need review";
    case "guests":
      return "Guest limits may need review";
    case "utilities":
      return "Utility responsibility may need review";
    case "general-fee":
      return "Fee may increase total housing cost";
    default:
      return "Lease term needs review";
  }
}

function fallbackFlagExplanation(category: RuleBasedFinding["category"], quote: string): string {
  switch (classifyFallbackClause(category, quote)) {
    case "monthly-rent":
      return "This clause states the base rent amount, due date, or payment rules.";
    case "security-deposit":
      return "This clause states a deposit amount or how the deposit may be used.";
    case "late-fee":
      return "This clause adds a late charge and may add daily costs if rent stays unpaid.";
    case "early-termination":
      return "This clause may charge a fee or continuing rent if you move out before the term ends.";
    case "returned-payment":
      return "This clause adds a charge when a payment is returned, rejected, or reversed.";
    case "utility-billing-fee":
      return "This clause adds a utility-related billing or processing charge beyond rent.";
    case "admin-open-ended-fee":
      return "This clause leaves some fees or charges open-ended or dependent on later discretion.";
    case "application-processing-fee":
      return "This clause adds an application or processing charge before or during the lease.";
    case "pet-fee":
      return "This clause adds a charge tied to keeping an approved pet.";
    case "parking-fee":
      return "This clause adds a charge for parking or vehicle access.";
    case "cleaning-fee":
      return "This clause may add cleaning or move-out charges.";
    case "package-fee":
      return "This clause adds a charge tied to package handling.";
    case "renewal-notice":
      if (category === "notice") return "Check who must give notice, how to send it and which deadline applies.";
      return "This clause controls renewal, move-out notice, or month-to-month timing.";
    case "maintenance":
      return "This clause assigns repair, upkeep, or reporting responsibilities.";
    case "entry":
      return "This clause describes when the landlord may enter the unit.";
    case "subletting":
      return "This clause limits subletting, assignment, or short-term rental use.";
    case "guests":
      return "This clause limits how long guests may stay without written approval.";
    case "utilities":
      return "This clause may affect which utilities you must pay for.";
    case "general-fee":
      return "This clause suggests charges beyond the base rent.";
    default:
      return "This clause may affect your costs or lease obligations.";
  }
}

function fallbackFlagWhyItMatters(category: RuleBasedFinding["category"], quote: string): string {
  switch (classifyFallbackClause(category, quote)) {
    case "monthly-rent":
      return "Rent timing and payment rules affect your monthly budget.";
    case "security-deposit":
      return "Deposit terms affect move-in cost and potential move-out deductions.";
    case "late-fee":
      return "Late-fee structures can become expensive if payment is delayed.";
    case "early-termination":
      return "Moving early could cost more than the listed termination fee.";
    case "returned-payment":
      return "Payment problems can create extra charges quickly.";
    case "utility-billing-fee":
      return "Utility-related fees can raise your recurring monthly cost.";
    case "admin-open-ended-fee":
      return "Open-ended charges make the true lease cost harder to predict.";
    case "application-processing-fee":
      return "Required service fees can increase the true cost of signing.";
    case "pet-fee":
      return "Pet charges can raise the ongoing monthly cost.";
    case "parking-fee":
      return "Parking charges can materially change the total monthly cost.";
    case "cleaning-fee":
      return "Move-out cleaning charges can reduce what you expect to get back.";
    case "package-fee":
      return "Small recurring or per-use fees can add up over the lease term.";
    case "renewal-notice":
      return "Missing a notice deadline can trigger extra rent obligations.";
    case "maintenance":
      return "Repair duties can create unexpected out-of-pocket costs.";
    case "entry":
      return "Entry terms affect your privacy expectations and notice planning.";
    case "subletting":
      return "These limits can reduce flexibility if your housing needs change.";
    case "guests":
      return "Guest limits can affect ordinary use of the home.";
    case "utilities":
      return "Utility responsibility changes your true monthly cost.";
    case "general-fee":
      return "Unexpected fees can raise your total housing cost.";
    default:
      return "Clarifying this clause helps avoid surprises later.";
  }
}

function formatResponsibilityLine(label: string, quote: string): string {
  const clause = shortClause(quote, 140);
  const normalizedLabel = label.toLowerCase();
  const normalizedClause = clause.toLowerCase().trimStart();

  if (
    normalizedClause.startsWith(`${normalizedLabel}:`) ||
    normalizedClause.startsWith(`${normalizedLabel} -`)
  ) {
    return clause;
  }

  return `${label}: ${clause}`;
}

function toEvidence(
  registry: EvidenceRegistry | undefined,
  documentId: string,
  finding: RuleBasedFinding,
  pageTexts: Map<number, string>,
  expectedCategory: FindingCategory,
): GroundedEvidenceRef[] {
  if (registry) {
    const chunk = resolveQuoteToChunk(registry.chunks, finding.page, finding.quote);
    if (chunk) {
      const evidence = hydrateFromChunk(registry, documentId, chunk, finding.quote);
      return isEvidenceRelevantToFindingCategory(expectedCategory, evidence.quote) ? [evidence] : [];
    }

    const pageText = pageTexts.get(finding.page) ?? "";
    const startIndex = pageText.indexOf(finding.quote);
    if (startIndex >= 0) {
      const evidence = registerSpanEvidence(registry, {
          documentId,
          page: finding.page,
          startIndex,
          endIndex: startIndex + finding.quote.length,
          text: finding.quote,
        });
      return isEvidenceRelevantToFindingCategory(expectedCategory, evidence.quote) ? [evidence] : [];
    }
  }

  return [];
}

function hydrateFromChunk(
  registry: EvidenceRegistry,
  documentId: string,
  chunk: { id: string; page: number; startIndex: number; endIndex: number; text: string },
  quote: string,
): GroundedEvidenceRef {
  const trimmedQuote = quote.trim();
  const quoteStart = trimmedQuote ? chunk.text.indexOf(trimmedQuote) : -1;
  if (quoteStart >= 0 && trimmedQuote.length > 0 && trimmedQuote.length < chunk.text.length) {
    return registerSpanEvidence(registry, {
      documentId,
      page: chunk.page,
      startIndex: chunk.startIndex + quoteStart,
      endIndex: chunk.startIndex + quoteStart + trimmedQuote.length,
      text: trimmedQuote,
    });
  }

  return {
    evidenceId: chunk.id,
    page: chunk.page,
    quote: chunk.text,
    startIndex: chunk.startIndex,
    endIndex: chunk.endIndex,
    supportStatus: "grounded",
  };
}

export function buildRuleOnlyFallbackReport(input: {
  documentId: string;
  pages?: ExtractedTextPage[];
  ruleBasedFindings: RuleBasedFinding[];
  deterministicRisk: DeterministicLeaseRisk;
  evidenceRegistry?: EvidenceRegistry;
}): BeforeYouSignReport {
  const pageTexts = new Map<number, string>();
  for (const page of input.pages ?? []) {
    pageTexts.set(page.page, page.text);
  }
  if (input.evidenceRegistry && pageTexts.size === 0) {
    for (const chunk of input.evidenceRegistry.chunks) {
      if (!pageTexts.has(chunk.page)) {
        pageTexts.set(chunk.page, chunk.text);
      }
    }
  }
  const byCategory: Record<RuleBasedFinding["category"], RuleBasedFinding[]> = {
    rent: [],
    deposit: [],
    fees: [],
    notice: [],
    renewal: [],
    maintenance: [],
    utilities: [],
  };

  const seenCategoryQuotes = new Set<string>();

  for (const finding of input.ruleBasedFindings) {
    const key = `${finding.category}::${normalizeQuoteKey(finding.quote)}`;
    if (seenCategoryQuotes.has(key)) continue;
    seenCategoryQuotes.add(key);
    byCategory[finding.category].push(finding);
  }

  const moneyAndFees: { label: string; value: string; evidence?: GroundedEvidenceRef[] }[] = [];
  const rentFinding = byCategory.rent[0];
  if (rentFinding) {
    moneyAndFees.push({
      label: "Monthly rent",
      value: extractCurrencyValue(rentFinding.quote) ?? "See lease clause",
      evidence: toEvidence(input.evidenceRegistry, input.documentId, rentFinding, pageTexts, "fees"),
    });
  }

  const depositFinding = byCategory.deposit[0];
  if (depositFinding) {
    moneyAndFees.push({
      label: "Security deposit",
      value: extractCurrencyValue(depositFinding.quote) ?? "See lease clause",
      evidence: toEvidence(input.evidenceRegistry, input.documentId, depositFinding, pageTexts, "fees"),
    });
  }

  for (const feeFinding of byCategory.fees) {
    moneyAndFees.push({
      label: feeLabelFromQuote(feeFinding.quote),
      value: extractFeeValue(feeFinding.quote) ?? "See lease clause",
      evidence: toEvidence(input.evidenceRegistry, input.documentId, feeFinding, pageTexts, "fees"),
    });
  }

  const deadlineRows: { label: string; value: string; evidence?: GroundedEvidenceRef[] }[] = [];
  const notices = byCategory.notice.toSorted((a, b) =>
    Number(noticeLabelFromQuote(b.quote) === "Move-out notice") - Number(noticeLabelFromQuote(a.quote) === "Move-out notice"),
  );
  for (const noticeFinding of notices) {
    const page = pageTexts.get(noticeFinding.page) ?? "";
    const position = page.indexOf(noticeFinding.quote);
    const prefix = position > 0 ? page.slice(Math.max(0, position - 500), position) : "";
    const sentence = prefix.slice(prefix.lastIndexOf(".") + 1);
    let label = noticeLabelFromQuote(noticeFinding.quote);
    if (label === "Notice requirement" || label === "Renewal notice") {
      if (/\bincrease rent\b/i.test(sentence)) label = "Rent increase notice";
      else if (/\brenewal\b/i.test(sentence) && /\bdays?\b/i.test(noticeFinding.quote)) label = "Renewal notice";
      else if (/\bhours?\b/i.test(noticeFinding.quote) &&
        (/\b(?:enter|entry|access)\b/i.test(sentence) || /(?:^|\n)(\d+)\. (?:landlord.?s? )?entry\b[^\n]*\n[\s\S]*\n\1\.\d+ [^\n]*$/i.test(prefix))) {
        label = "Entry notice";
      }
    }
    deadlineRows.push({
      label,
      value: extractDeadlineValue(noticeFinding.quote) ?? "Review notice clause",
      evidence: toEvidence(input.evidenceRegistry, input.documentId, noticeFinding, pageTexts, "notice"),
    });
  }
  for (const renewalFinding of byCategory.renewal.slice(0, 2)) {
    deadlineRows.push({
      label: "Renewal Terms",
      value: /month-?to-?month/i.test(renewalFinding.quote)
        ? "Potential month-to-month renewal"
        : (extractDeadlineValue(renewalFinding.quote) ?? "Review renewal clause"),
      evidence: toEvidence(input.evidenceRegistry, input.documentId, renewalFinding, pageTexts, "renewal"),
    });
  }

  const responsibilities = [
    ...byCategory.utilities.slice(0, 2).map((f) => formatResponsibilityLine("Utilities", f.quote)),
    ...byCategory.maintenance.slice(0, 2).map((f) => formatResponsibilityLine("Maintenance", f.quote)),
  ];
  if (responsibilities.length === 0) {
    responsibilities.push("Tenant and landlord responsibilities were not clearly separated.");
  }

  const categoryMap: Record<RuleBasedFinding["category"], "fees" | "notice" | "renewal" | "maintenance" | "utilities"> = {
    rent: "fees",
    deposit: "fees",
    fees: "fees",
    notice: "notice",
    renewal: "renewal",
    maintenance: "maintenance",
    utilities: "utilities",
  };

  const redFlagCandidates = [
    ...byCategory.fees,
    ...byCategory.deposit,
    ...byCategory.renewal,
    ...byCategory.notice,
    ...byCategory.maintenance,
    ...byCategory.utilities,
  ];

  const rankedCandidates = redFlagCandidates
    .map((finding, sourceOrder) => {
      const foundOffset = pageTexts.get(finding.page)?.indexOf(finding.quote) ?? -1;
      return {
        finding,
        severity: findingSeverity(finding),
        sourceCategory: categoryMap[finding.category],
        documentOffset: foundOffset >= 0 ? foundOffset : sourceOrder,
        sourceOrder,
      };
    })
    .sort(
      (a, b) =>
        RED_FLAG_SEVERITY_RANK[b.severity] - RED_FLAG_SEVERITY_RANK[a.severity] ||
        a.finding.page - b.finding.page ||
        a.documentOffset - b.documentOffset ||
        a.sourceOrder - b.sourceOrder,
    );

  const seenFlagQuotes = new Set<string>();
  const uniqueRankedCandidates = rankedCandidates.filter(({ finding }) => {
    const key = normalizeQuoteKey(finding.quote);
    if (seenFlagQuotes.has(key)) return false;
    seenFlagQuotes.add(key);
    return true;
  });

  const selectedCandidates: typeof uniqueRankedCandidates = [];
  const selectedCategories = new Set<(typeof uniqueRankedCandidates)[number]["sourceCategory"]>();
  for (const candidate of uniqueRankedCandidates) {
    if (selectedCategories.has(candidate.sourceCategory)) continue;
    selectedCandidates.push(candidate);
    selectedCategories.add(candidate.sourceCategory);
    if (selectedCandidates.length === 4) break;
  }
  if (selectedCandidates.length < 4) {
    for (const candidate of uniqueRankedCandidates) {
      if (selectedCandidates.includes(candidate)) continue;
      selectedCandidates.push(candidate);
      if (selectedCandidates.length === 4) break;
    }
  }

  const potentialRedFlags = selectedCandidates.map(({ finding, severity }, index) => {
    const kind = classifyFallbackClause(finding.category, finding.quote);
    const category = findingCategoryForKind(kind, finding.category);
    return {
      id: `rule-flag-${index + 1}`,
      category,
      title: fallbackFlagTitle(finding.category, finding.quote),
      severity,
      provenance: "deterministic" as const,
      explanation: fallbackFlagExplanation(finding.category, finding.quote),
      whyItMatters: fallbackFlagWhyItMatters(finding.category, finding.quote),
      evidence: toEvidence(input.evidenceRegistry, input.documentId, finding, pageTexts, category),
    };
  });

  const questionsToAsk = Array.from(
    new Set([
      ...(moneyAndFees.length > 1
        ? ["Can you list every required fee and explain when each one applies?"]
        : []),
      ...(byCategory.notice.length > 0 || byCategory.renewal.length > 0
        ? ["What notice period do I need to move out or avoid automatic renewal?"]
        : []),
      ...(byCategory.utilities.length > 0
        ? ["Which utilities are included in rent, and which ones do I pay directly?"]
        : []),
      ...(byCategory.maintenance.length > 0
        ? ["Which repairs are my responsibility versus the landlord's?"]
        : []),
      "Can we get any unclear terms clarified in writing before I sign?",
    ]),
  ).slice(0, 5);

  const missingOrUnclear: string[] = [];
  if (byCategory.notice.length === 0) {
    missingOrUnclear.push("Notice timing was not clearly stated.");
  }
  if (byCategory.renewal.length === 0) {
    missingOrUnclear.push("Renewal terms were not clearly stated.");
  }
  if (byCategory.utilities.length === 0) {
    missingOrUnclear.push("Utility responsibility was not clearly stated.");
  }
  if (byCategory.maintenance.length === 0) {
    missingOrUnclear.push("Maintenance responsibility was not clearly stated.");
  }
  if (missingOrUnclear.length === 0) {
    missingOrUnclear.push("Some terms may still need clarification in the full lease document.");
  }

  const summary =
    moneyAndFees.length > 0
      ? "We reviewed your lease and highlighted key costs, deadlines, and responsibilities."
      : "We reviewed your lease and highlighted the main terms to check before signing.";

  const fallbackRiskReason =
    input.deterministicRisk.reasons.length > 0
      ? input.deterministicRisk.reasons.slice(0, 3).join(" ")
      : "This lease may need more review because of renter-facing terms found in the text.";

  const report = normalizeReportForCredibility({
    summary,
    whatYoureAgreeingTo: [],
    riskLevel: input.deterministicRisk.band,
    riskReason: fallbackRiskReason,
    moneyAndFees,
    deadlinesAndNotice: deadlineRows,
    responsibilities,
    potentialRedFlags,
    questionsToAsk,
    nextSteps: [
      "Confirm the total monthly cost, including recurring fees.",
      "Ask for written clarification on any unclear lease terms.",
      "Consider speaking with a qualified attorney or tenant resource if any term is unclear.",
    ],
    missingOrUnclear,
    disclaimer: FIXED_REPORT_DISCLAIMER,
  });
  // Summary source buttons look up the final label and value in these rows.
  report.whatYoureAgreeingTo = Array.from(new Set([
    ...report.moneyAndFees.slice(0, 3).map((row) => `${row.label}: ${row.value}`),
    ...report.deadlinesAndNotice.slice(0, 2).map((row) => `${row.label}: ${row.value}`),
    ...responsibilities.slice(0, 2),
  ]));
  return report;
}
