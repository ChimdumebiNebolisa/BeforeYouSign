import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import type { EvidenceRef, FindingCategory, LeaseFact } from "@/lib/analysis/schema";
import { displayFindingProvenance } from "@/lib/display-labels";
import { resolveVerifiedEvidence } from "@/lib/evidence/resolve-verified-evidence";
import { stateLawTopicLabel, type StateLawFinding } from "@/lib/legal-reference/state-law-model";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";

type Category = "Money" | "Deadlines" | "Responsibilities" | "Missing or unclear" | "Other";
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
  law?: StateLawFinding;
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

const noticeLabels = ["Move-out notice", "Notice to vacate", "Renewal notice", "Termination notice"];

export function factValue(fact: LeaseFact) {
  return fact.value === "See lease clause" ? "Amount unclear" : fact.value;
}

function factImpact(label: string) {
  switch (label) {
    case "Monthly rent": return "This is the price of the home each month.";
    case "Pet rent": return "This is a monthly charge for an animal, separate from your rent.";
    case "Pet fee": return "This is a charge for keeping an animal.";
    case "Daily late charge": return "This adds to what you owe each day your rent stays unpaid.";
    case "Monthly rent discount": return "This lowers the monthly price while it applies.";
    case "Deposit refund notice": return "The lease ties getting your deposit back to giving written notice before you leave.";
    case "Payment method change": return "This is how much warning you get if the landlord changes how you pay.";
    case "Renewal notice": return "If you miss this deadline, your lease may start another term.";
    case "Security deposit": return "Check when the deposit is due and what the landlord can deduct.";
    case "Rent due": return "";
    case "Notice to vacate": return "This is the notice period the lease gives for leaving. It may differ from the deadline to stop renewal.";
    case "Lease start": case "Lease end": return "";
    case "Early termination fee": return "Leaving early could cost more than the listed fee. Check for continuing rent obligations.";
    default: return "";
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
      impact: factImpact(fact.label),
      priority: ["Daily late charge", "Overnight guest charge"].includes(fact.label) ? 3 : uncertain || important ? 2 : 0,
      question: uncertain ? "How much is the " + fact.label.toLowerCase() + ", and when do I pay it?" : undefined,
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
    notice.impact = "If you miss this deadline, the lease may continue month to month.";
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
      if (!item.impact) item.impact = flag.whyItMatters;
      item.priority = Math.max(item.priority, priority);
      continue;
    }
    if (matches.length && priority === 0) continue;
    terms.push({
      id: flag.id, category: categories[flag.category], title: flag.title, meaning: flag.explanation,
      impact: flag.whyItMatters, question: flag.question, refs, origin: displayFindingProvenance(flag.provenance), priority,
      unavailable: refs.length !== flag.evidence.length,
    });
  }

  const alerts: ReviewItem[] = [];
  for (const law of input.stateLawFindings ?? []) {
    if (law.state !== input.stateCode || law.outcome !== "potential_mismatch") continue;
    const refs = verified([stateEvidence(law)]);
    if (!refs.length) continue;
    const existing = alerts.find(item => item.law?.ruleId === law.ruleId);
    if (existing) {
      existing.refs = union(existing.refs, refs);
      continue;
    }
    alerts.push({
      id: "warning-" + law.ruleId, category: ["security_deposits", "late_fees", "assistance_animals"].includes(law.topic)
        ? "Money" : law.topic === "repairs" ? "Responsibilities" : "Other",
      law, title: stateLawTopicLabel(law.topic), meaning: law.summary, impact: "",
      origin: "State renter check", priority: law.topic === "lockouts" ? 7 : law.topic === "personal_property" ? 6 : 5,
      question: law.question, refs,
    });
  }
  const rent = facts.find(f => f.title === "Monthly rent" && !f.unavailable);
  const due = facts.filter(f => f.title === "Rent due" && !f.unavailable);
  const discount = facts.find(f => f.title === "Monthly rent discount" && !f.unavailable);
  const cutoff = facts.find(f => f.title === "Late payment cutoff" && !f.unavailable);
  const dates = [...new Set(due.map(row => row.fact!.value.replace(/^first\b(?: \(1st\))?/i, "1st").replace(/^fifth\b/i, "5th").split(" ")[0]))];
  const differentDates = dates.length > 1;
  const conflict = rent?.uncertain || differentDates ? rent ?? due[0] : undefined;
  const folded = new Set<ReviewItem>();
  const hiddenFacts = new Set<ReviewItem>();
  if (conflict && (differentDates || rent?.fact?.value.startsWith("Multiple amounts"))) {
    const amounts = [...new Set(rent?.refs.flatMap(ref => ref.quote.match(/\$[\d,]+(?:\.\d{2})?/g) ?? []) ?? [])];
    const explanation: string[] = [];
    if (rent?.uncertain && amounts.length > 1) {
      rent.fact = { ...rent.fact!, value: amounts.join(" or ") };
      const cents = (value: string) => Math.round(Number(value.replace(/[$,]/g, "")) * 100);
      const [low, high] = [...amounts].sort((a, b) => cents(a) - cents(b));
      if (discount && amounts.length === 2 && cents(high) - cents(low) === cents(discount.fact!.value)) {
        explanation.push("With the " + discount.fact!.value + " monthly discount, " + high + " comes to " + low + ".");
        rent.fact.value = low + " with discount";
      } else {
        explanation.push("The lease lists " + amounts.join(" and ") + " for rent.");
        if (discount) explanation.push("It also lists a " + discount.fact!.value + " monthly discount.");
      }
      if (discount) conflict.refs = union(conflict.refs, discount.refs);
    }
    if (differentDates) {
      for (const row of due) {
        conflict.refs = union(conflict.refs, row.refs);
        if (row !== conflict) hiddenFacts.add(row);
      }
      if (cutoff) {
        conflict.refs = union(conflict.refs, cutoff.refs);
        hiddenFacts.add(cutoff);
        explanation.push("Rent is late after " + cutoff.fact!.value + ". Another section says it’s due on the " +
          dates.filter(date => !cutoff.fact!.value.endsWith(" " + date)).join(" or ") + ".");
      } else {
        explanation.push("The due dates disagree. One part says the " + dates.join(", another says the ") + ".");
      }
    }
    conflict.meaning = explanation.join(" ");
    conflict.impact = differentDates ? "Paying on the later date could trigger a late fee." :
      "Get the monthly amount in writing before you budget for it.";
    conflict.question = differentDates ? "Can you confirm the monthly rent and whether it’s due on the " + dates.join(" or the ") + "?" :
      "Can you confirm the monthly rent in writing?";
    conflict.uncertain = true;
    conflict.priority = 5;
  }
  for (const row of terms) {
    if (row.id.startsWith("repayment-")) {
      row.priority = 4;
      if (discount) {
        row.refs = union(row.refs, discount.refs);
        row.impact = "";
        row.meaning += " That’s " + discount.fact!.value + " for each month you got the discount.";
      }
      row.question = "Could you remove the rule that makes me repay past rent discounts?";
    }
    if (row.fact && row.title === "Notice to vacate" && /^\d+ hours?$/i.test(row.fact.value) && parseInt(row.fact.value) <= 24) {
      row.priority = 4;
      row.meaning = "The lease gives you just " + row.fact.value + " after a notice to leave.";
      row.impact = "That leaves very little time to respond.";
      row.question = "When would the " + row.fact.value.replace(/ hours?$/, "-hour") + " notice to leave apply?";
    }
    if (row.fact && row.title === "Daily late charge") {
      row.meaning = "Each day rent stays unpaid adds " + row.fact!.value + " to the bill.";
      row.impact = "";
      row.question = "Is there a limit on the daily late charge?";
    }
    if (row.fact && row.title === "Overnight guest charge") {
      row.meaning = row.fact!.condition + ", the lease lists " + row.fact!.value + ".";
      row.impact = "It doesn’t say which nights count.";
      row.question = "Which nights count toward the guest charge?";
    }
    if (row.fact && row.title === "Deposit refund notice" && row.refs.some(r => /forfeit.*entire deposit/i.test(r.quote))) {
      row.priority = 4;
      row.meaning = "The lease says you could lose your whole deposit if you miss the " + row.fact.value.replace(/ (day|hour)s?$/, "-$1") + " notice deadline.";
      row.impact = "";
      row.question = "How should I give notice to keep my deposit?";
    }
  }
  const pets = facts.filter(f => f.fact?.condition?.startsWith("Another part says some pets are free") && !f.unavailable);
  if (pets.length) {
    const pet = pets[0];
    pet.question = "Will I pay a pet fee or monthly pet rent, or are both free?";
    pet.meaning = "One section charges " + pets.map(row => row.fact!.value + (row.title === "Pet rent" ? " a month" : " in fees")).join(" and ") +
      ". Another allows some pets for free.";
    pet.impact = "Get the amount in writing before bringing a pet.";
    pet.priority = 2;
    pet.uncertain = true;
    for (const row of pets.slice(1)) {
      pet.refs = union(pet.refs, row.refs);
      hiddenFacts.add(row);
    }
  }
  const interpretations: ReviewItem[] = [];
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
    // A model paraphrase cannot replace the more specific, verified conflict.
    if (complete && ((conflict && conflict.priority === 5 && /\b(?:rent|due date)\b/i.test(clause.title) &&
      !/repay|discount|concession|penalt|late fee/i.test(clause.title) && refs.every(r => conflict.refs.some(a => samePassage(a, r)))) ||
      (pets.length && /\bpets?\b/i.test(clause.title) && refs.every(r => pets[0].refs.some(a => samePassage(a, r)))))) return;
    if (complete) {
      const sameTitle = (item: ReviewItem) => item.title.toLowerCase() === clause.title.toLowerCase() &&
        refs.every(r => item.refs.some(a => samePassage(a, r)));
      if (alerts.some(sameTitle) || terms.some(item => item.priority >= 3 && sameTitle(item))) return;
      if (interpretations.some(item => sameTitle(item) && item.meaning === clause.meaning &&
        item.impact === clause.impact && item.question === clause.question && item.priority >= (clause.priority === "high" ? 4 : 2))) return;
    }
    if (exact && exact.priority >= 3) {
      if (clause.priority === "routine") return;
    } else if (exact) folded.add(exact);
    interpretations.push({
      id: "interpretation-" + i, category, title: clause.title, meaning: clause.meaning,
      impact: clause.impact, question: clause.question, origin: exact ? "AI interpretation and pattern scan" : "AI interpretation",
      refs: union(refs, exact?.refs ?? []), fact: exact?.fact, combined: !!exact,
      uncertain: exact?.uncertain, unavailable: !complete,
      priority: Math.max(exact?.priority ?? 0, clause.priority === "high" ? 4 : clause.priority === "medium" ? 2 : 0),
    });
  });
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
    const text = line.replace(/^(Utilities|Maintenance|Insurance): /, "");
    const plain = text.replace(/^Tenant (?:will|shall|must) /i, "You must ")
      .replace(/^Tenant pays /i, "You pay ")
      .replace(/^landlord /i, "The landlord ")
      .replace(/^Tenant is responsible for /i, "You are responsible for ")
      .replace(/^You must maintain /, "You must keep ")
      .replace(/\bwhatever the cause\b/i, "even if you did not cause the problem")
      .replace(/and provide proof on request/i, "and show proof if asked");
    const linked = terms.filter(item => item.category === "Responsibilities" &&
      item.refs.some(ref => [line, text].includes(ref.quote.replace(/\s+/g, " "))));
    if (linked.length === 1 && !linked[0].unavailable) {
      linked[0].meaning = plain;
      linked[0].impact = "";
      responsibilities.push(linked[0]);
      return;
    }
    const match = Object.entries(input.evidenceIndex ?? {}).find(([, entry]) => entry.quote.replace(/\s+/g, " ") === text ||
      entry.quote.replace(/\s+/g, " ") === line);
    if (!match || linked.length > 1) return;
    const refs = verified([{ ...match[1], evidenceId: match[0], supportStatus: "grounded" }]);
    if (!refs.length) return;
    const duty: ReviewItem = {
      id: "duty-" + i, title: line.split(":")[0], category: "Responsibilities", meaning: plain,
      impact: "", priority: 0, refs, origin: "Pattern scan",
    };
    responsibilities.push(duty);
    terms.push(duty);
  });
  report?.missingOrUnclear.forEach((line, i) => {
    if (line === "Some terms may still need clarification in the full lease document.") return;
    terms.push({
      id: "unclear-" + i, category: "Missing or unclear", title: "Missing or unclear", meaning: line,
      impact: "", priority: 0, origin: "Report summary", refs: [],
    });
  });
  const findings = [...alerts, ...interpretations, ...terms.filter(item => !folded.has(item) && !hiddenFacts.has(item))];
  const ranked = findings.filter(item => item.refs.length && !item.unavailable)
    .sort((a, b) => b.priority - a.priority || Number(!!b.uncertain) - Number(!!a.uncertain));
  const priority = ranked.filter(row => row.priority >= 3);
  const questions = new Map<string, ReviewQuestion>();
  for (const { question, refs, priority } of ranked) {
    const text = question?.trim();
    if (!priority || !text?.endsWith("?") || text.length > 200) continue;
    questions.set(text, { text, refs: union(questions.get(text)?.refs ?? [], refs) });
  }
  const prompts = [...questions.values()];
  const draft = prompts.slice(0, 3);
  if (conflict?.question && questions.has(conflict.question) && !draft.some(q => q.text === conflict.question)) {
    draft[2] = questions.get(conflict.question)!;
  }
  const both = draft.some(q => q.text === alerts.find(item => item.law?.topic === "lockouts")?.question) &&
    draft.some(q => q.text === alerts.find(item => item.law?.topic === "personal_property")?.question);
  const message = both
    ? "Hi! Before I sign, could you take out the parts about locking me out and taking my belongings?" +
      (draft[2] ? " " + draft[2].text : "") + " Thanks!"
    : draft.length ? "Hi! I have " + (draft.length === 1 ? "one question" : "a few questions") +
      " before I sign. " + draft.map(q => q.text).join(" ") + " Thanks!" : "";
  const costs = facts.filter(row => row.category === "Money" && !row.unavailable && !hiddenFacts.has(row));
  const deadlines = facts.filter(row => row.category === "Deadlines" && terms.includes(row) && !row.unavailable && !hiddenFacts.has(row));
  if (differentDates && conflict === rent) {
    deadlines.unshift({ ...due[0], fact: { ...due[0].fact!, value: dates.join(" or "), condition: "The due dates disagree." },
      refs: due.flatMap(row => row.refs) });
  }
  const other = findings.filter(row => !priority.includes(row) && !row.unavailable &&
    (!row.fact || row.combined) && !responsibilities.includes(row) &&
    (row.refs.length > 0 || row.category === "Missing or unclear"));
  return { findings, priority, costs, deadlines, other, responsibilities, questions: prompts, message, unavailable };
}
