import { classifyLeaseMoneyLabel, normalizeReportForCredibility } from "@/lib/analysis/report-normalization";
import type { BeforeYouSignReport, Finding, FindingCategory, LeaseFact } from "@/lib/analysis/schema";
import { SPELLED_NUMBER_PATTERN, type RuleBasedFinding } from "@/lib/analysis/rules";
import type { DeterministicLeaseRisk } from "@/lib/analysis/scoring";
import { FIXED_REPORT_DISCLAIMER } from "@/lib/public-copy";
import type { ExtractedTextPage } from "@/lib/pdf/extract-text";
import type { EvidenceRegistry } from "@/lib/evidence/types";
import { registerSpanEvidence } from "@/lib/evidence/registry";
import { resolveQuoteToChunk } from "@/lib/evidence/segment";
import type { GroundedEvidenceRef } from "@/lib/evidence/types";
import { isEvidenceRelevantToFindingCategory } from "@/lib/analysis/evidence-relevance";

function extractCurrencyValue(text: string): string | null {
  const match = text.match(/\$[\d,]+(?:\.\d{2})?/);
  return match ? match[0] : null;
}

const depositPeriod = new RegExp(
  "\\b(?:one[ -]and[ -](?:one[ -]|a )?half|1 and 1/2|" + SPELLED_NUMBER_PATTERN +
    "|\\d+(?:\\.\\d+)?)(?: \\(\\d+\\))? (?:month|week)s?['’]?s? rent\\b", "i",
);

function depositFormula(text: string) {
  const percent = /\b\d+(?:\.\d+)?\s*(?:%|percent) of (?:(?:the|current) )?monthly (?:rent|rental rate)\b/i;
  return text.match(percent)?.[0] ?? text.match(depositPeriod)?.[0];
}

function extractFeeValue(text: string): string | null {
  const cappedDaily = text.match(/\$[\d,]+(?:\.\d{2})?,? plus (?:an additional )?\$[\d,]+(?:\.\d{2})? (?:for each|per) day[^.\n;]{0,90}not to exceed \$[\d,]+(?:\.\d{2})?(?: total)?\b/i);
  if (cappedDaily) return cappedDaily[0];
  const cap = text.match(/^[^$]*?\b((?:not to exceed|will not exceed|up to)\s+\$[\d,]+(?:\.\d{2})?\b)/i);
  if (cap) return cap[1];
  const greaterOf = text.match(
    /\b(?:greater|lesser)\s+of\s+(?:\$[\d,]+(?:\.\d{2})?\s*,?\s*or\s+\d+(?:\.\d+)?\s*%\s+of\s+(?:the\s+)?(?:(?:current|monthly|past-due|unpaid)\s+){0,3}(?:rent|balance|amount\s+due)|\d+(?:\.\d+)?\s*%\s+of\s+(?:the\s+)?(?:(?:current|monthly|past-due|unpaid)\s+){0,3}(?:rent|balance|amount\s+due)\s*,?\s*or\s+\$[\d,]+(?:\.\d{2})?)\b/i,
  );
  if (greaterOf) return greaterOf[0];

  const percentageOfRent = text.match(
    /\b\d+(?:\.\d+)?\s*%\s+of\s+(?:the\s+)?(?:(?:(?:then[-\s])?current|monthly|daily|past-due|unpaid)\s+){0,3}(?:rental\s+rate|rent|balance|amount\s+due)(?:\s+per\s+(?:annum|year|month))?\b/i,
  );
  if (percentageOfRent) {
    const daily = text.match(/,\s*plus\s+\$[\d,]+(?:\.\d{2})?\s+for each additional day\b/i);
    return percentageOfRent[0] + (daily?.[0] ?? "");
  }

  const percentageRate = text.match(
    /\b\d+(?:\.\d+)?\s*%(?:\s+per\s+(?:annum|year|month))?/i,
  );
  if (percentageRate) return percentageRate[0];

  const monthsOfRent = text.match(
    /\b(?:(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)(?:\s*\(\s*\d{1,2}\s*\))?|\d{1,2})\s+months?'?\s+(?:of\s+)?(?:base\s+)?rent\b/i,
  );
  if (monthsOfRent) return monthsOfRent[0];

  const fixedPlusRate = text.match(
    /\$[\d,]+(?:\.\d{2})?\s*,?\s*(?:plus|and|\+)\s+\$[\d,]+(?:\.\d{2})?\s*(?:per|\/)\s*(?:day|week|month|year)\b/i,
  );
  if (fixedPlusRate) return fixedPlusRate[0];

  const currencyRate = text.match(
    /\$[\d,]+(?:\.\d{2})?\s*(?:per\s+(?:day|week|month|year|diem)|\/\s*(?:day|week|month|year))\b/i,
  );
  return currencyRate ? currencyRate[0] : extractCurrencyValue(text);
}

function extractDeadlineValue(text: string): string | null {
  const dayWindow = text.match(
    /\b(?:[a-z]+(?:-[a-z]+)?\s*\(\s*)?\d{1,3}\s*\)?(?:[-\s\u2010-\u2015])*(?:(?:calendar|business)\s+)?(?:days?|hours?)\b/i,
  );
  if (dayWindow) return dayWindow[0];

  const spelledDayWindow = text.match(
    new RegExp(`\\b${SPELLED_NUMBER_PATTERN}[-\\s]+(?:(?:calendar|business)\\s+)?(?:days?|hours?)\\b`, "i"),
  );
  if (spelledDayWindow) return spelledDayWindow[0];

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
  if (
    finding.category === "maintenance" &&
    /\btenant\b/i.test(quote) &&
    /\b(?:structural|hvac|plumbing|electrical|roof)\b/i.test(quote)
  ) {
    return "moderate";
  }
  if (
    finding.category === "utilities" &&
    !(
      /\b(?:tenant|landlord)\b[^.]{0,200}\b(?:responsible(?:\s+for)?|pays?|shall\s+pay|must\s+pay|reimburs(?:e|es|ement))\b/i.test(
        quote,
      ) ||
      /\b(?:utilities?|electric|gas|water|sewer|trash)\b[^.]{0,200}\b(?:paid\s+by|responsibility\s+of)\s+(?:the\s+)?(?:tenant|landlord)\b/i.test(
        quote,
      )
    )
  ) {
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

// Several fee patterns can match the same amount. Keep its conditions without
// including a separate charge from the same sentence.
function feeClauses(findings: RuleBasedFinding[], pages: Map<number, string>) {
  const seen = new Set<string>();
  return findings.flatMap((finding) => {
    const { page, quote } = finding;
    const text = pages.get(page) ?? "";
    const start = text.indexOf(quote);
    if (start < 0) return [finding];
    const end = start + quote.length;
    const before = text.slice(Math.max(0, start - 180), start).split(/[.;!?\n]|,\s+(?:but|and)\s+/i).at(-1) ?? "";
    const after = text.slice(end, end + 180).match(/^(?:[^.;!?\n]|\.(?=\d))*/)?.[0] ?? "";
    const clause = (before + quote + after).trim();
    const split = clause.split(/\s+and\s+(?=(?:a |an )?(?:one-time|pet|parking|administrative|application|processing|cleaning) fee\b)/i);
    const separateCharges = split.length > 1 && split.every(part => /\bfee\b/i.test(part) && /\$/.test(part));
    const compound = /\bplus (?:an additional )?\$[\d,.]+ (?:for each|per) day\b/i.test(clause);
    const unrelated = !compound && /[$%]|\bdeposit\b/i.test(before + after);
    const clauses = separateCharges ? split : [unrelated ? quote : clause];
    return clauses.flatMap((part) => {
      const key = page + ":" + part;
      if (seen.has(key)) return [];
      seen.add(key);
      return [{ ...finding, quote: part }];
    });
  });
}

function feeTerms(label: string, quote: string): Pick<LeaseFact, "timing" | "condition"> {
  const condition = quote.match(/\b(?:if|when|unless)\b[^,]*/i)?.[0] ??
    quote.match(/\b(?:after|per (?:approved )?pet|per occurrence|for each(?! day)|due at (?:lease )?signing)\b.*/i)?.[0];
  if (!condition && label === "Returned payment fee") {
    return { timing: "conditional", condition: "If your payment bounces, this fee comes on top of what you owe." };
  }
  if (label === "Cleaning fee" && /\bwill be deducted regardless of (?:the )?condition\b/i.test(quote)) {
    return { timing: "conditional", condition: "You pay this even if you leave the place spotless." };
  }
  const contingent = ["Late fee", "Holdover rent", "Returned payment fee", "Payment convenience fee",
    "Early termination fee", "Past-due interest", "Renewal charge", "Pet fee"].includes(label);
  let timing: LeaseFact["timing"] = "unknown";
  if (contingent || /\b(?:if|when|unless|early termination|may (?:be charged|apply|condition consent)|per occurrence)\b/i.test(quote)) {
    timing = "conditional";
  } else if (/\b(?:monthly|per month|each month)\b|\/mo\b/i.test(quote)) {
    timing = "recurring";
  } else if (/\b(?:one[- ]time|at (?:lease )?signing|upon execution)\b/i.test(quote)) {
    timing = "one-time";
  }
  return { timing, ...(condition ? { condition: condition.trim() } : {}) };
}

// These facts have no corresponding risk detector. Only use explicit, exact
// lease wording, and register its original offsets before publishing it.
// These statements describe consequences in the contract. State comparisons are separate.
const seriousTerms: [RegExp, string, string, string, string][] = [
  [/\ball rent for the (?:remainder|rest) of the (?:lease|term) (?:becomes?|is) immediately due\b/i,
    "All remaining rent at once", "Your landlord could demand every remaining rent payment at once.", "You could owe months of rent in a single bill.",
    "Could you remove the part that makes all remaining rent due at once?"],
  [/\b(?:landlord|owner)(?: and (?:its|their) agents)? may enter (?:the )?(?:premises|unit|home) at any time,? (?:for any reason,? )?without notice\b/i,
    "Entry without warning", "Your landlord says they can come in at any time without telling you.", "They could come in while you’re away.",
    "Could we agree on advance notice before you come in, except in emergencies?"],
  [/\b(?:landlord|owner) may (?:amend|change) (?:any term,? including )?(?:the )?rent,? at any time\b/i,
    "Rent increases", "The lease lets your landlord change the rent at any time.", "You could pay more before your lease ends.",
    "Could we put in writing that the rent stays the same for the whole term?"],
  [/\b(?:tenant|you) (?:will|must|shall) pay (?:the )?landlord['’]s (?:attorney['’]s|legal) fees\b.{0,40}\bwhether or not (?:the )?landlord (?:prevails|wins)\b/i,
    "Your landlord’s legal bills", "The lease says you have to pay your landlord’s lawyer.", "You’d owe that money even if the landlord loses.",
    "Could you remove the requirement to pay your legal fees if you lose?"],
  [/\btenant waives (?:trial by jury and )?(?:the )?right to appeal an eviction (?:judgment|order)/i,
    "Challenging an eviction", "The lease asks you to give up your right to appeal an eviction.", "An appeal lets you ask a higher court to review the decision.",
    "Could you remove the part about giving up my right to appeal?"],
  [/\bcontacting (?:a |the )?(?:code enforcement|government)\b.{0,180}\bis a (?:material )?(?:default|breach)\b/i,
    "Reporting problems", "The lease treats contacting officials about the home as breaking the lease.", "The landlord could use your complaint against you.",
    "Can you remove the penalty for reporting a problem to officials?"],
  [/\btenant (?:releases and )?(?:will|must|shall) indemnify (?:the )?landlord\b.{0,145}\bincluding (?:those )?caused by (?:the )?negligence (?:or intentional acts )?of (?:the )?landlord\b/i,
    "Paying for the landlord’s mistakes", "The lease says you could be billed for harm the landlord caused.", "This could include someone else’s claim for damages.",
    "Can we change this so I don’t have to cover damage you cause?"],
  [/\bnotices from (?:the )?tenant are effective only if sent by certified mail and signed for by (?:the )?landlord\b/i,
    "Your notice needs a signature", "The lease says to use certified mail and get the landlord’s signature.", "If they don’t sign, you could miss a deadline even if you mailed it on time.",
    "If no one signs for my letter, how can I make sure my notice counts?"],
];

function explicitFacts(
  pages: ExtractedTextPage[],
  registry: EvidenceRegistry,
  documentId: string,
  money: LeaseFact[],
  deadlines: LeaseFact[],
  risks: Finding[],
) {
  const date = /(?:January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},?\s+\d{4}|\d{1,2}\/\d{1,2}\/\d{4}/;
  const onDate = /(?: at \d{1,2}:\d{2} [ap]\.?m\.?)?(?: on)? /.source + "(" + date.source + ")";
  const term = new RegExp("\\b(?:lease(?: term)?|the term) (?:shall )?(?:begins?|starts?|commences?)" + onDate +
    ",? and (?:shall )?(?:ends?|expires?)" + onDate + "\\b", "gi");
  const due = /\b(?:(?:the|your) )?(?:monthly )?(?:base )?rent(?: is|:)?(?: \$[\d,]+(?:\.\d{2})?(?: per month)?,?)? (?:is )?due (?:in advance )?(?:on (?:or before )?)?(?:the )?((?:first(?: \(1st\))?|(?:[1-9]|[12]\d|3[01])(?:st|nd|rd|th))(?: calendar)?(?: day)?(?: of (?:the|each|every) month)?)\b/gi;
  const unspecified = /\b(?:some )?(?:(?:other|additional) )?(?:administrative|processing|application|parking|pet) fees? may apply\b[^.\n;]*/gi;
  const dailyLateCharge = /\bif rent remains unpaid\b[^.\n;]{0,100}\bdaily charge of (\$[\d,]+(?:\.\d{2})?\b)[^.\n;]*/gi;
  for (const { page, text } of pages) {
    // Do not start inside another subject such as "pet rent" or "no administrative fees".
    const startsClause = (index: number) => index === 0 || /[.;!?\n]\s*$/.test(text.slice(Math.max(0, index - 8), index));
    const cite = (match: RegExpExecArray) => [registerSpanEvidence(registry, {
      documentId, page, startIndex: match.index, endIndex: match.index + match[0].length, text: match[0],
    })];
    for (const sentence of text.matchAll(/[^.!?\s](?:[^.!?]|\.(?=\d))*(?:[.!?]|$)/g)) {
      const words = sentence[0].replace(/\s+/g, " ");
      if (words.length > 1200 || /\b(?:except|unless|emergenc(?:y|ies)|not permitted|does not apply|only if required)\b/i.test(words)) continue;
      for (const [pattern, title, explanation, whyItMatters, question] of seriousTerms) {
        if (!pattern.test(words)) continue;
        const existing = risks.find(risk => risk.title === title);
        if (existing) existing.evidence.push(...cite(sentence));
        else risks.push({ id: "term-" + risks.length, title, explanation, whyItMatters, question,
          severity: "critical", category: "other", provenance: "deterministic", evidence: cite(sentence) });
      }
    }
    // The price of a discount does not establish when it can be taken back.
    for (const match of text.matchAll(/\bif (?:the )?(?:tenant|resident|you) (pays? (?:rent )?late(?: even once)?(?: or ends? (?:this |the )?lease early)?|ends? (?:this |the )?lease early),?\s+(?:all (?:concessions|discounts)(?: previously given)? (?:become|are) (?:immediately )?due|(?:the )?(?:tenant|resident|you) (?:must|shall) repay all (?:prior |previous )?(?:concessions|discounts))(?=\s*(?:[.;]|$))/gi)) {
      const when = /^end/i.test(match[1]) ? "If you end the lease early" :
        "If you pay late" + (/even once/i.test(match[1]) ? " even once" : "") +
          (/ or end/i.test(match[1]) ? " or end the lease early" : "");
      risks.push({
        id: "repayment-" + page + "-" + match.index, title: "You could lose past discounts",
        explanation: when + ", you have to pay back all your past rent discounts" +
          (/immediately due/i.test(match[0]) ? " right away." : "."),
        whyItMatters: "The amount grows each month you get the discount.", severity: "critical", category: "fees", provenance: "deterministic", evidence: cite(match),
      });
    }
    for (const match of text.matchAll(/\bRent not received by (\d{1,2}:\d\d\s*[ap]\.?m\.?) on the (\d{1,2}(?:st|nd|rd|th)) is late\b/gi)) {
      deadlines.push({ label: "Late payment cutoff", value: match[1] + " on the " + match[2], evidence: cite(match) });
    }
    for (const match of text.matchAll(/\bAn overnight guest may stay (three|\d+) nights free each month\. Each additional night costs (\$[\d,]+(?:\.\d{2})?)\./gi)) {
      money.push({ label: "Extra guest nights", value: match[2] + " per night", timing: "conditional",
        condition: "The first " + match[1] + " nights each month are free.", evidence: cite(match) });
    }
    for (const match of text.matchAll(/\bA guest who stays more than (\d+) nights? in (?:any|a) calendar month[^.;\n]{0,85}\btenant (?:will|must|shall) pay (\$[\d,]+(?:\.\d{2})?) per night\b/gi)) {
      money.push({ label: "Overnight guest charge", value: match[2] + " per night", timing: "conditional",
        condition: "If a guest stays more than " + match[1] + " nights in a calendar month", evidence: cite(match) });
    }
    for (const match of text.matchAll(term)) {
      const evidence = cite(match);
      deadlines.push(
        { label: "Lease start", value: match[1].replace(/\s+/g, " "), evidence },
        { label: "Lease end", value: match[2].replace(/\s+/g, " "), evidence },
      );
    }
    for (const match of text.matchAll(due)) {
      if (!startsClause(match.index)) continue;
      deadlines.push({ label: "Rent due", value: match[1], evidence: cite(match) });
    }
    // Read the charge next to its own amount. A fee and monthly pet rent often share a line.
    const extraCosts = [
      ["Pet fee", /\$[\d,]+(?:\.\d{2})?\s+(?:non[- ]?refundable\s+)?(?:animal|pet) fee\b/gi],
      ["Pet rent", /\$[\d,]+(?:\.\d{2})?\s+(?:monthly\s+)?(?:animal|pet) rent\b/gi],
      ["Monthly rent discount", /\b(?:move-in )?(?:concession|discount) of \$[\d,]+(?:\.\d{2})? per month\b/gi],
      ["Daily late charge", /\badditional \$[\d,]+(?:\.\d{2})? for each day (?:the )?rent remains unpaid\b/gi],
    ] as const;
    for (const [label, pattern] of extraCosts) {
      for (const match of text.matchAll(pattern)) {
        if (/\b(?:no|waives?|waived|not required to pay) (?:the |a )?$/i.test(text.slice(Math.max(0, match.index - 40), match.index))) continue;
        const value = extractCurrencyValue(match[0])!;
        if (money.some(f => f.label === label && f.value === value)) continue;
        const timing = label === "Pet fee" || label === "Daily late charge" ? "conditional" : "recurring";
        money.push({ label, value, timing, evidence: cite(match) });
      }
    }
    for (const match of text.matchAll(/\b(?:the )?notice to vacate period is (\d+ (?:hours?|days?))\b/gi)) {
      deadlines.push({ label: "Notice to vacate", value: match[1], evidence: cite(match) });
    }
    for (const match of text.matchAll(/\b(?:Tenant|Resident) may keep [^.!?]{1,90}\b(?:dogs?|cats?|pets?|animals?) with no fee and no monthly (?:animal|pet) rent\b/gi)) {
      for (const row of money.filter(f => f.label === "Pet fee" || f.label === "Pet rent")) {
        row.condition = "Another part says some pets are free. Ask which rule applies.";
        row.evidence?.push(...cite(match));
      }
    }
    for (const match of text.matchAll(dailyLateCharge)) {
      money.push({
        label: "Daily late charge", value: match[1], evidence: cite(match),
        ...feeTerms("Daily late charge", match[0]),
      });
    }
    for (const match of text.matchAll(unspecified)) {
      if (!startsClause(match.index) || /[$%]|\d+ (?:dollars|percent)|\bwaived\b/i.test(match[0])) continue;
      const label = feeLabelFromQuote(match[0]);
      const existing = money.find(row => row.label === label && row.value === "Amount not specified");
      if (existing) existing.evidence?.push(...cite(match));
      else money.push({ label, value: "Amount not specified", timing: "conditional", evidence: cite(match) });
    }
  }
}

function noticeLabelFromQuote(quote: string): string {
  const q = quote.toLowerCase();
  if (/\brent increase\b|\bincrease rent\b|\brent may be adjusted\b/.test(q)) {
    return "Rent increase notice";
  }
  if (/\bmove\s*out\b|\bmove-out\b|\bvacat(?:e|ed|ing)\b/.test(q)) {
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
  | "notice"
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
    if (/\blandlord\b[^.\n]{0,140}\b(?:enter|entry|access)\b|\bentry\b|\bintent to enter\b/.test(q)) return "entry";
    return /\b(?:renew\w*|month-to-month)\b/.test(q) ? "renewal-notice" : "notice";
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
      return extractFeeValue(quote) ? "general-fee" : "admin-open-ended-fee";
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
    case "notice":
      return "notice";
    default:
      return "fees";
  }
}

function fallbackFlagCopy(kind: FallbackClauseKind, quote: string): [string, string, string] {
  const amount = extractFeeValue(quote);
  switch (kind) {
    case "monthly-rent":
      return ["Monthly rent", "Your lease sets out how to pay rent.", "A payment sent on the due date may arrive after the cutoff."];
    case "security-deposit":
      return ["Security deposit", "The landlord holds this money during your lease.", "Deductions can reduce what you get back when you move out."];
    case "late-fee":
      return ["Late rent", amount ? "Paying late could cost you " + amount + "." : "You could owe a fee if rent is late.",
        /\b(?:daily|each day|per day)\b/i.test(quote) ? "The charge can grow each day rent stays unpaid." : "Check whether the deadline is for sending the payment or for the landlord to receive it."];
    case "early-termination":
      return ["Moving out early", amount ? "Ending the lease early could cost you " + amount + "." : "You could still owe money after you move out.",
        /remainder of (?:the )?rent/i.test(quote) ? "You could owe rent through the end of the lease." : "Ask whether paying the fee ends your rent payments too."];
    case "returned-payment":
      return ["Returned payment", "If your payment bounces, you could owe " + (amount ?? "a fee") + ".",
        "You still need to pay the original bill."];
    case "utility-billing-fee":
      return ["Utility billing fee", "You may pay a fee for processing your utility bill.", "That’s separate from the cost of the utilities you use."];
    case "admin-open-ended-fee":
      return ["Fees without a fixed price", "The landlord may charge fees without giving a final price here.",
        "Ask for a written list of charges and when each one applies."];
    case "application-processing-fee":
      return ["Application costs", "You may have to pay to apply or have paperwork processed.", "Find out whether you get that money back if you don’t move in."];
    case "pet-fee":
      return ["Pet fee", amount ? "Keeping a pet could cost you " + amount + "." : "The lease mentions a fee for keeping a pet.",
        "If you have more than one pet, ask whether you pay for each one."];
    case "parking-fee":
      return ["Parking", "The lease lists a separate parking charge.", "If you don’t need a space, ask whether you can skip the fee."];
    case "cleaning-fee":
      return ["Cleaning", amount ? "The cleaning charge could be " + amount + "." : "You may have to pay for cleaning.",
        /regardless of (?:the )?condition/i.test(quote) ? "You’d pay even if you leave the place spotless." : "Ask what you need to clean before you hand back the keys."];
    case "package-fee":
      return ["Package deliveries", "There’s a charge for handling packages.", "Check whether you pay per delivery or every month."];
    case "renewal-notice":
      if (/^landlord may change the rent for a renewal term by giving notice at any time before that term begins$/i.test(quote)) {
        return ["Rent at renewal", "Your landlord can tell you the new rent any time before the next term starts.",
          "You might have to decide whether to renew before you know the price."];
      }
      return ["Lease renewal", "The lease describes what happens when your term ends.",
        "If it renews automatically, you may need to give notice even if you plan to leave on the last day."];
    case "notice":
      return ["Giving notice", "The lease sets a deadline for giving notice.", "Allow time for delivery if the other person has to receive it by that date."];
    case "maintenance":
      if (/\btenant is responsible for all repairs\b[^.]*\b(?:whatever|regardless of) the cause\b/i.test(quote)) {
        return ["Who pays for repairs", "The lease makes you responsible even for damage you didn’t cause.",
          "Ask who pays if something breaks from normal use."];
      }
      return ["Repairs and upkeep", "Who pays for a repair can depend on what broke and why.", "Before hiring someone, find out who needs to approve the work."];
    case "entry":
      return ["Landlord visits", "The lease covers when your landlord can come in.", "Check how much notice you get before a visit."];
    case "subletting":
      return ["Subletting", "The lease limits when someone else can rent your place.", "You may need permission before another person moves in."];
    case "guests":
      return ["Overnight guests", "The lease limits how long a guest can stay.", "For a longer visit, you may need written permission."];
    case "utilities":
      return ["Utility bills", "The lease says who pays for utilities.", "You may need to set up accounts in your name before moving in."];
    case "general-fee":
      return ["Extra charge", "The lease mentions a cost besides rent.", "Ask when you’d owe it and whether you’d pay it more than once."];
    default:
      return ["Other lease term", "We couldn’t tell how this part applies to you.", "Ask your landlord for an example in writing."];
  }
}

function formatResponsibilityLine(label: string, quote: string): string {
  const clause = shortClause(quote, 240);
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

  const moneyAndFees: LeaseFact[] = [];
  for (const category of ["rent", "deposit"] as const) {
    const amounts = new Map<string, RuleBasedFinding>();
    for (const finding of byCategory[category]) {
      const amount = extractCurrencyValue(finding.quote) ?? (category === "deposit" ? depositFormula(finding.quote) : undefined);
      if (!amount) continue;
      const key = amount.startsWith("$") ? amount.replace(/[$,]/g, "").replace(/\.00$/, "") : normalizeQuoteKey(amount);
      if (!amounts.has(key)) amounts.set(key, finding);
    }
    const sources = amounts.size ? [...amounts.values()] : byCategory[category].slice(0, 1);
    if (!sources.length) continue;
    const formula = category === "deposit" ? depositFormula(sources[0].quote) : undefined;
    moneyAndFees.push({
      label: category === "rent" ? "Monthly rent" : "Security deposit",
      value: amounts.size > 1 ? "Multiple amounts. Check the lease." :
        extractCurrencyValue(sources[0].quote) ?? formula ?? "See lease clause",
      timing: category === "rent" ? "recurring" : amounts.size || formula ? "one-time" : "unknown",
      evidence: sources.flatMap(source => toEvidence(input.evidenceRegistry, input.documentId, source, pageTexts, "fees")),
    });
  }

  byCategory.fees = feeClauses(byCategory.fees, pageTexts);
  for (const feeFinding of byCategory.fees) {
    if (/\b(?:animal|pet) fee and \$[\d,]+(?:\.\d{2})?$/i.test(feeFinding.quote) &&
      pageTexts.get(feeFinding.page)?.includes(feeFinding.quote + " monthly")) continue;
    const label = feeLabelFromQuote(feeFinding.quote);
    moneyAndFees.push({
      label,
      value: extractFeeValue(feeFinding.quote) ?? "See lease clause",
      ...feeTerms(label, feeFinding.quote),
      evidence: toEvidence(input.evidenceRegistry, input.documentId, feeFinding, pageTexts, "fees"),
    });
  }

  const deadlinesAndNotice: LeaseFact[] = [];
  const risks: Finding[] = [];
  for (const noticeFinding of byCategory.notice) {
    const text = pageTexts.get(noticeFinding.page) ?? "";
    const start = text.indexOf(noticeFinding.quote);
    const method = start >= 0 && /\b(?:payment )?method on\s*$/i.test(text.slice(Math.max(0, start - 35), start));
    deadlinesAndNotice.push({
      label: method ? "Payment method change" : /notice of surrender.*refund/i.test(noticeFinding.quote)
        ? "Deposit refund notice" : noticeLabelFromQuote(noticeFinding.quote),
      value: extractDeadlineValue(noticeFinding.quote) ?? "Review notice clause",
      evidence: toEvidence(input.evidenceRegistry, input.documentId, noticeFinding, pageTexts, "notice"),
    });
  }
  for (const renewalFinding of byCategory.renewal) {
    if (/\brenewal term by giving notice at any time\b/i.test(renewalFinding.quote)) continue;
    deadlinesAndNotice.push({
      label: "Renewal Terms",
      value: /month-?to-?month/i.test(renewalFinding.quote)
        ? "Potential month-to-month renewal"
        : (extractDeadlineValue(renewalFinding.quote) ?? "Review renewal clause"),
      evidence: toEvidence(input.evidenceRegistry, input.documentId, renewalFinding, pageTexts, "renewal"),
    });
  }

  if (input.pages && input.evidenceRegistry) {
    explicitFacts(input.pages, input.evidenceRegistry, input.documentId, moneyAndFees, deadlinesAndNotice, risks);
  }

  const responsibilities = [
    ...byCategory.utilities.slice(0, 2).map((f) => formatResponsibilityLine("Utilities", f.quote)),
    ...byCategory.maintenance.slice(0, 3).map((f) => formatResponsibilityLine("Maintenance", f.quote)),
  ];
  if (input.pages && input.evidenceRegistry) {
    for (const { page, text } of input.pages) {
      const insurance = /\b(?:Tenant|Resident) (?:will|must|shall) (?:maintain|carry|keep) (?:renter[’']?s? |liability )?insurance\b[^.!?\n]{0,185}/i.exec(text);
      if (!insurance) continue;
      registerSpanEvidence(input.evidenceRegistry, { documentId: input.documentId, page,
        text: insurance[0], startIndex: insurance.index, endIndex: insurance.index + insurance[0].length });
      responsibilities.push("Insurance: " + insurance[0]);
      break;
    }
    for (const f of [...byCategory.maintenance.slice(0, 3), ...byCategory.utilities.slice(0, 2)]) {
      toEvidence(input.evidenceRegistry, input.documentId, f, pageTexts, f.category === "utilities" ? "utilities" : "maintenance");
    }
  }
  if (responsibilities.length === 0) {
    responsibilities.push("Tenant and landlord responsibilities were not clearly separated.");
  }

  const whatYoureAgreeingTo = Array.from(
    new Set([
      ...moneyAndFees.slice(0, 3).map((row) => `${row.label}: ${row.value}`),
      ...deadlinesAndNotice.slice(0, 2).map((row) => `${row.label}: ${row.value}`),
      ...responsibilities.slice(0, 2),
    ]),
  );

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

  const potentialRedFlags = uniqueRankedCandidates.map(({ finding, severity }, index) => {
    const kind = classifyFallbackClause(finding.category, finding.quote);
    const category = findingCategoryForKind(kind, finding.category);
    const [title, explanation, whyItMatters] = fallbackFlagCopy(kind, finding.quote);
    return {
      id: `rule-flag-${index + 1}`,
      category,
      title,
      severity,
      provenance: "deterministic" as const,
      explanation,
      whyItMatters,
      evidence: toEvidence(input.evidenceRegistry, input.documentId, finding, pageTexts, category),
    };
  });

  const missingOrUnclear: string[] = [];
  if (byCategory.notice.length === 0) {
    missingOrUnclear.push("We couldn’t find a deadline for giving notice.");
  }
  if (byCategory.renewal.length === 0) {
    missingOrUnclear.push("We couldn’t tell whether the lease renews automatically.");
  }
  if (byCategory.utilities.length === 0) {
    missingOrUnclear.push("We couldn’t tell who pays the utility bills.");
  }
  if (byCategory.maintenance.length === 0) {
    missingOrUnclear.push("We couldn’t tell who handles repairs.");
  }

  const rent = moneyAndFees.find(row => row.label === "Monthly rent" && row.evidence?.length);
  const summary = rent?.value.startsWith("$") ? "The lease lists rent at " + rent.value + " a month." :
    rent?.value.startsWith("Multiple amounts") ? "The lease gives different amounts for monthly rent." :
    "We couldn’t confirm the monthly rent from the text we read.";

  const fallbackRiskReason =
    input.deterministicRisk.reasons.length > 0
      ? input.deterministicRisk.reasons.slice(0, 3).join(" ")
      : "We couldn’t identify a specific reason for this rating.";

  return normalizeReportForCredibility({
    summary,
    whatYoureAgreeingTo,
    riskLevel: input.deterministicRisk.band,
    riskReason: fallbackRiskReason,
    moneyAndFees,
    deadlinesAndNotice,
    responsibilities,
    potentialRedFlags: [...risks, ...potentialRedFlags],
    questionsToAsk: [],
    nextSteps: [],
    missingOrUnclear,
    disclaimer: FIXED_REPORT_DISCLAIMER,
  });
}
