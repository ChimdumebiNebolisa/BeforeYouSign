import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import type { EvidenceRef, FindingCategory, LeaseFact } from "@/lib/analysis/schema";
import { displayFindingProvenance } from "@/lib/display-labels";
import { resolveVerifiedEvidence } from "@/lib/evidence/resolve-verified-evidence";
import type { StateLawFinding } from "@/lib/legal-reference/state-law-model";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";

export const filters = ["All", "Money", "Deadlines", "Responsibilities", "Missing or unclear", "Other"] as const;
export type Filter = typeof filters[number];
type Category = Exclude<Filter, "All">;
export type ReviewItem = {
  id: string;
  title: string;
  meaning: string;
  impact: string;
  category: Category;
  origin: string;
  priority: number;
  refs: EvidenceRef[];
  question?: string;
  fact?: LeaseFact;
  unavailable?: boolean;
  uncertain?: boolean;
  combined?: boolean;
};
export type ReviewQuestion = { text: string; refs: EvidenceRef[] };

const categories: Record<FindingCategory, Category> = {
  fees: "Money", renewal: "Deadlines", notice: "Deadlines", maintenance: "Responsibilities",
  utilities: "Responsibilities", guests: "Responsibilities", pets: "Responsibilities",
  subletting: "Responsibilities", termination: "Other", entry: "Other", other: "Other",
};

function span(ref: EvidenceRef) {
  return [ref.page, ref.startIndex, ref.endIndex].join("-");
}

function union(a: EvidenceRef[], b: EvidenceRef[]) {
  const refs = new Map<string, EvidenceRef>();
  for (const ref of [...a, ...b]) refs.set(ref.evidenceId + "-" + span(ref), ref);
  return [...refs.values()];
}

function samePassage(a: EvidenceRef, b: EvidenceRef) {
  return a.page === b.page && (
    (a.startIndex! >= b.startIndex! && a.endIndex! <= b.endIndex!) ||
    (b.startIndex! >= a.startIndex! && b.endIndex! <= a.endIndex!)
  );
}

export function stateEvidence(finding: StateLawFinding | TexasRenterFinding): EvidenceRef {
  return {
    page: finding.page, startIndex: finding.startIndex, endIndex: finding.endIndex,
    quote: "excerpt" in finding ? finding.excerpt : finding.leaseQuote,
    evidenceId: finding.evidenceId, supportStatus: "grounded",
  };
}

const coreLabels = ["Monthly rent", "Security deposit", "Rent due", "Lease start", "Lease end"];
const noticeLabels = ["Move-out notice", "Notice to vacate", "Renewal notice", "Termination notice"];

export function factValue(fact: LeaseFact) {
  return fact.value === "See lease clause" ? "Amount unclear" : fact.value;
}

export function matchesFilter(item: ReviewItem, filter: Filter) {
  return filter === "All" || filter === item.category || (filter === "Missing or unclear" && !!item.uncertain);
}

function factImpact(label: string, category: Category) {
  switch (label) {
    case "Monthly rent": return "Budget separately for utilities and any additional fees.";
    case "Security deposit": return "Check when the deposit is due and what the landlord can deduct.";
    case "Rent due": return "Allow enough time for your payment to arrive.";
    case "Lease start": case "Lease end": return "Check this date against your move and notice deadlines.";
    case "Early termination fee": return "Leaving early could cost more than the listed fee. Check for continuing rent obligations.";
    default: return category === "Money" ? "Confirm when this charge applies and whether it can change."
      : "Check who must give notice, how to deliver it and when the period starts.";
  }
}

type ReviewInput = Pick<AnalysisSuccessResponse, "report" | "extractedPages" | "evidenceIndex" |
  "aiEvidence" | "stateLawFindings" | "stateLawCoverage" | "texasRenterFindings" | "stateCode">;

export function buildReview(input: ReviewInput) {
  const report = input.report;
  let unavailable = false;
  function verified(refs: EvidenceRef[] = []) {
    const valid = refs.flatMap(ref => resolveVerifiedEvidence(ref, input.extractedPages ?? [], input.evidenceIndex) ?? []);
    if (valid.length !== refs.length) unavailable = true;
    return valid;
  }

  const facts: ReviewItem[] = [];
  function addFact(fact: LeaseFact, category: Category, index: number) {
    const refs = verified(fact.evidence);
    const duplicate = facts.find(item => item.title === fact.label && item.fact?.value === fact.value &&
      item.fact.condition === fact.condition && item.fact.timing === fact.timing &&
      item.refs.some(a => refs.some(b => samePassage(a, b))));
    if (duplicate) {
      duplicate.refs = union(duplicate.refs, refs);
      return;
    }
    const amount = factValue(fact);
    const uncertain = amount === "Amount not specified" || amount === "Amount unclear" || amount.startsWith("Multiple amounts");
    const renewalTerms = amount === "Potential month-to-month renewal";
    const important = (!renewalTerms && noticeLabels.includes(fact.label)) || fact.label === "Early termination fee";
    facts.push({
      id: category + "-" + index, category, title: renewalTerms ? "Renewal terms" : fact.label, fact, refs, uncertain,
      origin: "Pattern scan", unavailable: !refs.length || refs.length !== fact.evidence?.length,
      meaning: [amount, fact.condition].filter(Boolean).join(" · "),
      impact: factImpact(fact.label, category),
      priority: uncertain ? 3 : important ? 2 : 0,
      question: uncertain ? "Can you confirm the amount and conditions for the " + fact.label.toLowerCase() + " in writing?" : undefined,
    });
  }
  report?.moneyAndFees.forEach((row, i) => addFact(row, "Money", i));
  report?.deadlinesAndNotice.forEach((row, i) => addFact(row, "Deadlines", i));

  // The scan can also return a short month-to-month excerpt inside the notice itself.
  const terms = facts.filter(item => {
    if (item.title !== "Renewal terms" || item.unavailable) return true;
    const notice = facts.find(other => other.title === "Renewal notice" && !other.unavailable &&
      item.refs.every(a => other.refs.some(b => samePassage(a, b))));
    if (!notice) return true;
    notice.refs = union(notice.refs, item.refs);
    notice.meaning += ". " + item.meaning;
    return false;
  });
  for (const flag of report?.potentialRedFlags ?? []) {
    const refs = verified(flag.evidence);
    const matches = terms.filter(row => row.fact && !row.unavailable && row.category === categories[flag.category] &&
      refs.length && refs.every(a => row.refs.some(b => span(a) === span(b))));
    const priority = flag.severity === "critical" ? 3 :
      flag.severity === "moderate" && ["maintenance", "renewal", "termination", "notice"].includes(flag.category) ? 1 : 0;
    if (matches.length === 1 && refs.length === flag.evidence.length && flag.provenance === "deterministic") {
      const item = matches[0];
      item.refs = union(item.refs, refs);
      item.impact = flag.whyItMatters;
      item.priority = Math.max(item.priority, priority);
      continue;
    }
    terms.push({
      id: flag.id, category: categories[flag.category], title: flag.title, meaning: flag.explanation,
      impact: flag.whyItMatters, refs, origin: displayFindingProvenance(flag.provenance), priority,
      unavailable: refs.length !== flag.evidence.length,
    });
  }

  const questions = new Map<string, ReviewQuestion>();
  function addQuestion(value: string, refs: EvidenceRef[]) {
    const text = value.trim();
    if (!text) return;
    questions.set(text, { text, refs: union(questions.get(text)?.refs ?? [], refs) });
  }
  report?.questionsToAsk.forEach(question => addQuestion(question, []));
  const interpretations: ReviewItem[] = [];
  const folded = new Set<ReviewItem>();
  report?.review?.clauses.forEach((clause, i) => {
    const refs = verified(clause.evidence);
    // A surviving citation alone cannot classify a mixed claim or replace a verified fact.
    const complete = refs.length > 0 && refs.length === clause.evidence.length;
    const matches = refs.map(ref => terms.filter(term => !term.unavailable &&
      term.refs.some(r => samePassage(ref, r))));
    const groups = new Set(matches.flatMap(items => items.map(item => item.category)));
    const category = complete && groups.size === 1 && matches.every(items => items.length) ? [...groups][0] : "Other";
    const exact = complete && refs.length === 1 && matches[0].length === 1 && matches[0][0].refs.length === 1 &&
      span(matches[0][0].refs[0]) === span(refs[0]) ? matches[0][0] : undefined;
    if (exact) folded.add(exact);
    interpretations.push({
      id: "interpretation-" + i, category, title: clause.title, meaning: clause.meaning,
      impact: clause.impact, question: clause.question, origin: exact ? "AI interpretation and pattern scan" : "AI interpretation",
      refs: union(refs, exact?.refs ?? []), fact: exact?.fact, combined: !!exact,
      uncertain: exact?.uncertain, unavailable: !complete,
      priority: Math.max(exact?.priority ?? 0, clause.priority === "high" ? 4 : clause.priority === "medium" ? 2 : 0),
    });
    addQuestion(clause.question, complete ? refs : []);
  });
  for (const row of facts) if (row.question) addQuestion(row.question, row.unavailable ? [] : row.refs);
  input.aiEvidence?.forEach((ref, index) => {
    const refs = verified([ref]);
    terms.push({
      id: "excerpt-" + index, title: "AI-selected lease excerpt", origin: "AI selection", priority: 0,
      category: "Other", refs, unavailable: !refs.length, meaning: refs.length ? "Open the passage to read the selected wording." : "Excerpt unavailable.",
      impact: "Read the surrounding wording to check how this passage applies to you.",
    });
  });

  const responsibilities: ReviewItem[] = [];
  report?.responsibilities.forEach((line, i) => {
    if (line === "Tenant and landlord responsibilities were not clearly separated.") return;
    const text = line.replace(/^(Utilities|Maintenance): /, "");
    const linked = terms.filter(item => item.category === "Responsibilities" &&
      item.refs.some(ref => ref.quote === line || ref.quote === text));
    if (linked.length === 1) {
      linked[0].meaning = line;
      responsibilities.push(linked[0]);
      return;
    }
    const duty: ReviewItem = {
      id: "duty-" + i, title: "Responsibility", category: "Responsibilities", meaning: line,
      impact: "Confirm who handles the work and who pays for it.", priority: 0, refs: [], origin: "Report summary",
    };
    responsibilities.push(duty);
    terms.push(duty);
  });
  report?.missingOrUnclear.forEach((line, i) => {
    if (line === "Some terms may still need clarification in the full lease document.") return;
    terms.push({
      id: "unclear-" + i, category: "Missing or unclear", title: "Missing or unclear", meaning: line,
      impact: "Check the original lease and ask for written clarification.", priority: 0, origin: "Report summary", refs: [],
    });
  });
  for (const finding of input.stateLawCoverage ? input.stateLawFindings ?? [] :
    input.stateCode === "TX" ? input.texasRenterFindings ?? [] : []) {
    addQuestion("question" in finding ? finding.question : finding.questionToAsk,
      verified([stateEvidence(finding)]));
  }

  const findings = [...interpretations, ...terms.filter(item => !folded.has(item))];
  const priority = findings.filter(item => item.priority > 0 && item.refs.length && !item.unavailable)
    .sort((a, b) => b.priority - a.priority).slice(0, 3);
  const keyFacts = [...coreLabels, ...noticeLabels].flatMap(label => {
    const rows = facts.filter(item => item.title === label);
    if (rows.length < 2) return rows;
    const first = rows[0];
    const conflict = rows.some(item => item.fact?.value !== first.fact?.value);
    const refs = rows.reduce<EvidenceRef[]>((all, item) => union(all, item.refs), []);
    return [{ ...first, refs, fact: { ...first.fact!, evidence: refs,
      value: conflict ? "Multiple values. Check the lease." : first.fact!.value } }];
  });
  keyFacts.push(...facts.filter(item => item.fact?.timing === "one-time" && !coreLabels.includes(item.title)));

  return { findings, priority, keyFacts, responsibilities, questions: [...questions.values()], unavailable };
}
