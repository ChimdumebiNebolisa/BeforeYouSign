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
  price?: string;
  unavailable?: boolean;
  uncertain?: boolean;
  combined?: boolean;
  repeated?: boolean;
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

type Span = Pick<EvidenceRef, "page" | "startIndex" | "endIndex">;
export function samePassage(a: Span, b: Span) {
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

const noticeLabels = ["Move-out notice", "Notice to vacate", "Renewal notice", "Termination notice", "Rent increase notice"];

export function factValue(fact: LeaseFact) {
  return fact.value === "See lease clause" ? "Amount unclear" : fact.value;
}

function factImpact(label: string) {
  switch (label) {
    case "Deposit refund notice": return "The lease ties your refund to giving notice before you move out.";
    case "Payment method change": return "This is how much notice you get before the landlord changes how you pay.";
    case "Renewal notice": return "If you miss this deadline, your lease may renew.";
    case "Notice to vacate": return "The deadline to stop your lease from renewing may be different.";
    default: return "";
  }
}

type ReviewInput = Pick<AnalysisSuccessResponse, "report" | "extractedPages" | "evidenceIndex" |
  "aiEvidence" | "groundingSummary" | "stateLawFindings" | "stateLawCoverage" | "texasRenterFindings" | "stateCode">;

// Verifier links can be absent. Within a single source, match a specific
// consequence in both explanations, never a shared subject such as "rent".
const consequences = [
  /\b(?:entry|enter|come in)\b.{0,85}\b(?:without (?:any )?(?:advance )?(?:notice|warning|telling)|no notice)\b/i,
  /\b(?:reporting|contacting|contact|report)\b.{0,45}\b(?:officials|government|authorities|agencies|code enforcement)\b/i,
  /\b(?:change (?:the |your )?rent|rent (?:can|may|could) (?:change|increase))\b.{0,20}\b(?:at any time|anytime|mid[- ]lease)\b/i,
  /\b(?:military|deployment)\b.{0,100}\b(?:family violence|stalking)\b|\b(?:family violence|stalking)\b.{0,100}\b(?:military|deployment)\b/i,
];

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
    if (item.title === "Notice requirement" && !item.unavailable && facts.some(other =>
      other.category === "Deadlines" && other.title !== item.title && !other.unavailable &&
      other.fact?.value === item.fact?.value && item.refs.every(r => other.refs.some(a => samePassage(a, r))))) return false;
    if (item.title !== "Renewal terms" || item.unavailable) return true;
    const notice = facts.find(other => other.title === "Renewal notice" && !other.unavailable &&
      item.refs.every(a => other.refs.some(b => samePassage(a, b) ||
        (a.page === b.page && a.startIndex! >= b.startIndex! && a.startIndex! < b.endIndex! &&
          /month-to-month/i.test(b.quote.slice(a.startIndex! - b.startIndex!))))));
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
      if (priority >= 3 && !item.impact) item.impact = flag.whyItMatters;
      item.priority = Math.max(item.priority, priority);
      continue;
    }
    if (matches.length && priority === 0) continue;
    if (priority === 0 && flag.provenance === "deterministic" && refs.length && refs.length === flag.evidence.length &&
      terms.some(item => item.fact && !item.unavailable && item.title === flag.title &&
        refs.every(ref => item.refs.some(other => samePassage(ref, other) && other.quote.includes(ref.quote))))) continue;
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
  let conflictNote = "";
  if (conflict && (differentDates || rent?.fact?.value.startsWith("Multiple amounts"))) {
    const amounts = [...new Set(rent?.refs.flatMap(ref => ref.quote.match(/\$[\d,]+(?:\.\d{2})?/g) ?? []) ?? [])];
    const explanation: string[] = [];
    let rentQuestion = "Can you confirm the monthly rent";
    if (rent?.uncertain && amounts.length > 1) {
      rent.fact = { ...rent.fact!, value: amounts.join(" or ") };
      const cents = (value: string) => Math.round(Number(value.replace(/[$,]/g, "")) * 100);
      const [low, high] = [...amounts].sort((a, b) => cents(a) - cents(b));
      if (discount && amounts.length === 2 && cents(high) - cents(low) === cents(discount.fact!.value)) {
        rent.price = high + " or " + low + " with " + discount.fact!.value + " off";
        rentQuestion = "Is my rent " + low + " after the " + discount.fact!.value + " discount";
        rent.fact.value = low + " with discount";
      } else {
        explanation.push("The lease lists " + amounts.join(" and ") + " for rent.");
        rentQuestion = "Is my monthly rent " + amounts.join(" or ");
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
        explanation.push("Rent deadline unclear. Late after " + cutoff.fact!.value + " or due by the " +
          dates.filter(date => !cutoff.fact!.value.endsWith(" " + date)).join(" or ") + "?");
      } else {
        explanation.push("Rent deadlines disagree. Due on the " + dates.join(" or the ") + "?");
      }
    }
    conflictNote = explanation.join(" ");
    conflict.meaning = [conflict.price && conflict.price + ".", conflictNote].filter(Boolean).join(" ");
    conflict.impact = differentDates ? "Confirm the deadline." :
      "Ask your landlord to put the agreed rent in the lease.";
    conflict.question = differentDates
      ? (rent?.uncertain ? rentQuestion + ", and is it" : "Is rent") + " due on the " + dates.join(" or the ") + "?"
      : rentQuestion + "?";
    conflict.uncertain = true;
    conflict.priority = 5;
  }
  for (const row of terms) {
    if (row.id.startsWith("repayment-")) {
      row.priority = 4;
      if (discount) {
        row.refs = union(row.refs, discount.refs);
        row.impact = "";
        const value = discount.fact!.value;
        const cents = Math.round(Number(value.replace(/[$,]/g, "")) * 100);
        row.meaning += " That’s " + value + " for each month you got the discount.";
        if (/^\$[\d,]+(?:\.\d\d)?$/.test(value) && Number.isSafeInteger(cents * 6) && cents > 0 &&
          facts.filter(item => item.title === "Monthly rent discount").length === 1) {
          const total = (cents * 6 / 100).toLocaleString("en-US", { maximumFractionDigits: 2 });
          row.impact = "After six months of discounts, for example, you’d owe $" + total + ".";
        }
      }
      row.question = "Could you remove the rule that makes me repay past rent discounts?";
    }
    if (row.fact && row.title === "Notice to vacate" && /^\d+ hours?$/i.test(row.fact.value) && parseInt(row.fact.value) <= 24) {
      row.priority = 4;
      row.meaning = "The lease gives you just " + row.fact.value + " after a notice to leave.";
      row.impact = "";
      row.question = "When would the " + row.fact.value.replace(/ hours?$/, "-hour") + " notice to leave apply?";
    }
    if (row.fact && row.title === "Daily late charge") {
      row.meaning = "You owe an extra " + row.fact.value + " for each day your rent is late.";
      row.impact = "";
      row.question = "Is there a limit on the daily late charge?";
    }
    if (row.fact && row.title === "Overnight guest charge") {
      row.meaning = row.fact.condition + ", you could owe " + row.fact.value + ".";
      row.impact = "It’s unclear whether the charge covers the whole stay or just the extra nights.";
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
    pet.meaning = "One section charges " + pets.map(row => row.fact!.value + (row.title === "Pet rent" ? " a month" : " in fees")).join(" plus ") +
      ". Another allows some pets for free.";
    const limit = pets.flatMap(p => p.refs).map(r => r.quote.match(/up to (?:\d+|one|two|three) dogs or cats/i)?.[0]).find(Boolean);
    pet.price = pets.map(row => row.fact!.value + (row.title === "Pet rent" ? "/month" : "")).join(" + ") + " or free for " + (limit ?? "some pets");
    pet.impact = "";
    pet.priority = 2;
    pet.uncertain = true;
    for (const row of pets.slice(1)) {
      pet.refs = union(pet.refs, row.refs);
      hiddenFacts.add(row);
    }
  }
  // Keep explicit commitments stable across rewrites. The full passage remains
  // available for separately verified exceptions and other consequences.
  const required: ReviewItem[] = [];
  const summarizedDuties = new Set<string>();
  for (const [id, entry] of Object.entries(input.evidenceIndex ?? {})) {
    const text = entry.quote.replace(/\s+/g, " ");
    function add(title: string, meaning: string, priority = 3) {
      if (required.some(r => r.meaning === meaning && samePassage(r.refs[0], entry))) return;
      const refs = verified([{ ...entry, evidenceId: id, supportStatus: "grounded" }]);
      if (refs.length) required.push({ id: "required-" + id + "-" + title, title, meaning, refs, priority,
        origin: "Pattern scan", impact: "", category: "Responsibilities" });
    }
    const renewal = text.match(/\blease renews automatically for successive (\d+)-month terms unless either party gives written notice of non-renewal at least (\d+) days before the current term ends\./i);
    if (renewal) add("Automatic renewal", "Without " + renewal[2] + " days’ written notice, it renews for " + renewal[1] + " months." +
      (/may change the rent for a renewal term/i.test(text) ? " Rent may change." : ""), 4);
    const policy = text.match(/tenant (?:will|must) maintain renter.s insurance with at least (\$[\d,]+(?:\.\d\d)?) in liability coverage for the full term and provide proof on request\./i);
    if (policy) {
      add("Insurance", "Keep at least " + policy[1] + " in liability coverage throughout the lease. Show proof if asked.");
      summarizedDuties.add(policy[0].slice(0, -1));
    }
    const utilities = text.match(/Tenant will pay for electricity, gas, internet and water\./i);
    if (utilities) {
      add("Utilities", "You cover electricity, gas, internet and water.");
      summarizedDuties.add(utilities[0].slice(0, -1));
    }
    if (/Landlord may amend any term, including rent, at any time by posting the revised Lease on its resident portal\. Continued occupancy is acceptance\./i.test(text))
      add("Rent changes", "Staying means accepting posted changes, even rent hikes.");
    if (/Payments are applied first to fees[^.]*then to rent\./i.test(text)) add("Payment order", "Fees get paid before rent.");
    if (/Tenant waives any right to an itemized list of deductions\./i.test(text)) add("Deposit deductions", "You give up a list of deductions.");
    if (/Tenant must provide a forwarding address in writing\./i.test(text)) add("Move-out address", "Send a written forwarding address.");
    if (/Tenant may not be present during an inspection unless Landlord agrees\./i.test(text)) add("Inspections", "You need permission to attend inspections.");
    if (/Landlord may deliver any notice by email.*notice is effective when sent\./i.test(text)) add("Email notices", "Landlord emails count when sent.");
    if (/If an addendum conflicts.*term most favorable to Landlord controls\./i.test(text)) add("Disputed terms", "Addendum conflicts favor your landlord.");
    if (/Tenant waives all duties of Landlord and all remedies of Tenant under Subchapter B/i.test(text))
      add("Repair rights", "You give up repair protections.");
    const fallback = input.groundingSummary?.coverage?.find(c => c.id === id && c.status === "built_in");
    if (fallback?.reading && /may also remain responsible for rent until the unit is re-rented/i.test(text)) {
      add("Moving out early", fallback.reading);
    } else if (fallback?.reading) {
      const refs = verified([{ ...entry, evidenceId: id, supportStatus: "grounded" }]);
      if (refs.length) required.push({
        id: "reading-" + id, title: /^passage \d+$/.test(fallback.name) ? "Page " + entry.page : fallback.name,
        category: "Other", meaning: fallback.reading, impact: "", priority: 2, origin: "Pattern scan", refs,
      });
    }
  }
  terms.push(...required);
  const interpretations: ReviewItem[] = [];
  // Only fold a complete notice clause whose consequence is already in the table.
  // Keep any exception, penalty or additional instruction for the reader.
  function noticeInTable(ref: EvidenceRef) {
    const text = ref.quote.replace(/\s+/g, " ").trim();
    const match = text.match(/^(?:Tenant notice to vacate: )?Tenant must provide at least (\d+) days['’] written notice before the intended move-out date\.$/i)
      ?? text.match(/^(?:Renewal: )?Unless either party provides written notice at least (\d+) days before the end of the initial term, the lease automatically renews on a month-to-month basis on the same terms except rent may be adjusted\.$/i)
      ?? text.match(/^(?:Rent increases: )?The landlord may increase rent with not less than (\d+) days['’] written notice prior to the effective date of the increase\.$/i)
      ?? text.match(/^Landlord notice to terminate month-to-month tenancy: Landlord will provide notice in accordance with applicable law, and in no case less than (\d+) days where permitted\.$/i);
    return match && terms.some(item => !item.unavailable && item.priority < 3 && noticeLabels.includes(item.title) &&
      item.fact?.value === match[1] + " days" && item.refs.some(r => samePassage(r, ref)));
  }
  const builtIn = [...alerts, ...terms.filter(item => item.priority >= 3 && !item.unavailable)];

  const edited = new Set<ReviewItem>();
  report?.review?.clauses.forEach((clause, i) => {
    const refs = verified(clause.evidence);
    // A surviving citation alone cannot classify a mixed claim or replace a verified fact.
    const complete = refs.length > 0 && refs.length === clause.evidence.length;
    if (complete && clause.priority === "routine") return;
    if (complete && refs.every(noticeInTable)) return;
    const anchored = complete ? builtIn.filter(item => item.refs.some(ref => samePassage(ref, refs[0]))) : [];
    // Never suppress a new penalty just because a verifier linked the same paragraph.
    const content = clause.title + " " + clause.meaning;
    const amounts = content.match(/\$[\d,]+(?:\.\d+)?/g) ?? [];
    const extraCost = amounts.some(a => ![...anchored, ...facts].some(item =>
      item.refs.some(r => refs.some(ref => samePassage(r, ref))) &&
      [item.meaning, item.fact?.value].join(" ").match(/\$[\d,]+(?:\.\d+)?/g)?.some(value =>
        Number(value.replace(/[$,]/g, "")) === Number(a.replace(/[$,]/g, "")))));
    const conflictSource = (r: EvidenceRef) => required.some(item => item.title === "Disputed terms" && item.refs.some(a => samePassage(a, r)));
    const petConflict = pets.length && /pets?|dogs?|cats?|animals?/i.test(content) &&
      refs.some(r => pets[0].refs.some(a => samePassage(a, r))) &&
      refs.every(r => conflictSource(r) || pets[0].refs.some(a => samePassage(a, r)));
    const repeat = !extraCost && !/evict(?!ion (?:judg|appeal))|penalt|(?:pay|owe) double|court order|liquidated damages/i.test(content) && (petConflict || anchored.some(item => {
      switch (item.title) {
        case "Moving out early": return refs.length === 1 && span(item.refs[0]) === span(refs[0]);
        case "Automatic renewal": return /renew/i.test(content);
        case "Challenging an eviction": return /jury|appeal/i.test(content);
        case "Your landlord’s legal bills": return /legal (?:costs|bills|fees)|attorney|lawyer/i.test(content);
        case "Your notice needs a signature": return /certified mail/i.test(content);
        case "Move-out address": {
          // Only fold the refund timing when this same passage already supplies it.
          if (!/forwarding address/i.test(content) || refs.length !== 1 ||
            /certified|unless|only if|forfeit|lose|withhold|fee|deduct|before|delay|extend|condition|penalty|\$|%/i.test(content)) return false;
          const deadline = anchored.find(i => i.law?.topic === "security_deposits")?.refs
            .find(r => samePassage(r, refs[0]))?.quote.replace(/\s+/g, " ").match(/within (\d+) days after surrender/i);
          return !!deadline && /refund|return.{0,25}deposit/i.test(content) &&
            [...content.matchAll(/\b(\d+)[ -](days?|hours?|weeks?|months?)\b/gi)]
              .every(([, n, unit]) => n === deadline[1] && /^days?$/i.test(unit));
        }
        case "Deposit refund notice": return /forfeit|lose.*deposit/i.test(content);
        case "You could lose past discounts": return /pay back|repay|discount|concession/i.test(content);
        case "Insurance": return /insurance|liability coverage/i.test(content);
        case "Deposit deductions": return /itemi[sz]|deduction|cleaning/i.test(content);
        case "Payment order": return /appl(?:y|ied)|before rent/i.test(content);
        case "Disputed terms": return /addend/i.test(content);
        case "Email notices": return /e-?mail/i.test(content);
        case "Inspections": return /inspection/i.test(content);
        case "Repair rights": return /repairs?|remedies/i.test(content);
        case "Rent increases": return /portal|posted changes|change.*(?:rent|terms)|rent.*change/i.test(content);
        case "Overnight guest charge": return /guests?|per night/i.test(content);
        case "Children in the home": return /\b(?:child|children|kids?) under\b/i.test(content);
        case "Taking your belongings": return /(?:sell|sale|seize|take).*(?:medical|belongings|property|things|possessions)/i.test(content);
        case "Utilities": return /shutoff|suspend|disconnect|electricity/i.test(content);
        case "Rent changes": return /portal|posted changes|change.*(?:rent|terms)|rent.*change/i.test(content);
        case "Lockouts": return /remove.*door|lock.*out/i.test(content) ||
          (/without further notice/i.test(item.refs[0].quote) && /without further notice/i.test(content) && /no time to fix/i.test(content));
        default: return false;
      }
    }));
    const original = extraCost || /penalt|(?:pay|owe) double|liquidated damages/i.test(content) ? undefined : anchored.find(item => item.id === clause.warningId) ??
      anchored.find(item => consequences.some(pattern => pattern.test(clause.meaning) &&
        pattern.test(item.meaning + " " + item.impact)));
    if (original) {
      if (original.law || original.fact || original.uncertain || /^(?:required|repayment)-/.test(original.id)) return;
      if (!edited.has(original) && clause.meaning.length <= original.meaning.length + original.impact.length + 1) {
        original.meaning = clause.meaning;
        original.impact = "";
        original.origin = "AI interpretation and " + original.origin;
        original.refs = union(original.refs, refs);
        edited.add(original);
      }
      return;
    }
    const matches = refs.map(ref => terms.filter(term => !term.unavailable &&
      term.refs.some(r => samePassage(ref, r))));
    const groups = new Set(matches.flatMap(items => items.map(item => item.category)));
    const category = complete && groups.size === 1 && matches.every(items => items.length) ? [...groups][0] : "Other";
    const exact = complete && refs.length === 1 && matches[0].length === 1 && matches[0][0].refs.length === 1 &&
      span(matches[0][0].refs[0]) === span(refs[0]) ? matches[0][0] : undefined;
    // A model paraphrase cannot replace the more specific, verified conflict.
    if (complete && !extraCost && ((conflict && conflict.priority === 5 && /\b(?:rent|due date)\b/i.test(clause.title) &&
      !/repay|discount|concession|penalt|late (?:rent|payment|fee|charge)/i.test(clause.title) && refs.every(r => conflict.refs.some(a => samePassage(a, r)))) ||
      (pets.length && /\bpets?\b/i.test(clause.title) && refs.every(r => pets[0].refs.some(a => samePassage(a, r)))))) return;
    if (complete) {
      const sameTitle = (item: ReviewItem) => item.title.toLowerCase() === clause.title.toLowerCase() &&
        refs.every(r => item.refs.some(a => samePassage(a, r)));
      if (!extraCost && (alerts.some(sameTitle) || terms.some(item => item.priority >= 3 && sameTitle(item)))) return;
      if (interpretations.some(item => sameTitle(item) && item.meaning === clause.meaning &&
        item.impact === clause.impact && item.question === clause.question && item.priority >= (clause.priority === "high" ? 4 : 2))) return;
    }
    if (exact && exact.priority >= 3) {
      if (clause.priority === "routine") return;
    } else if (complete && exact) folded.add(exact);
    const source = refs.map(ref => ref.quote).join(" ").replace(/\s+/g, " ");
    const ordinary = complete && !extraCost && !/penalt|forfeit|evict|(?<!does not )waiv|fine\b|lose|default|liabil|breach|charge|termination|interest|renew|increase/i.test(source) &&
      (/\b(?:emergency|emergencies)\b/i.test(content) && /without prior notice in an emergency/i.test(source) ||
       /rent|payment/i.test(content) && /rent must be paid through the resident portal/i.test(source) ||
       /deposit/i.test(content) && /^Monthly rent is \$[\d,]+, due on the \d+\w+ day of each month\. The security deposit is \$[\d,]+\.$/i.test(source));
    interpretations.push({
      id: "interpretation-" + i, category, title: clause.title, meaning: clause.meaning,
      impact: clause.impact, question: clause.question, origin: exact ? "AI interpretation and pattern scan" : "AI interpretation",
      refs: union(refs, exact?.refs ?? []), fact: exact?.fact, combined: !!exact, repeated: repeat,
      uncertain: exact?.uncertain, unavailable: !complete,
      priority: repeat || ordinary ? 2 : Math.max(exact?.priority ?? 0, clause.priority === "high" ? 4 : clause.priority === "medium" ? 2 : 0),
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
    // A full explanation can include a qualification cut off by a shorter pattern match.
    const topic = /electricity|water and sewer/i.test(text) ? /utilit|electricity|water and sewer/i :
      /major structural repairs/i.test(text) ? /major|structural/i :
      /minor repairs/i.test(text) ? /minor repair/i :
      /keep the unit clean/i.test(text) ? /clean.*(?:bulb|batter)/i : null;
    if (topic && interpretations.some(item => !item.unavailable && !item.repeated &&
      topic.test(item.meaning) && item.refs.some(r => r.quote.replace(/\s+/g, " ").includes(text)))) summarizedDuties.add(text);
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
      linked[0].repeated = summarizedDuties.has(text);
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
      impact: "", priority: 0, refs, origin: "Pattern scan", repeated: summarizedDuties.has(text),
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
  const costs = facts.filter(row => row.category === "Money" && !row.unavailable && !hiddenFacts.has(row));
  const deadlines = facts.filter(row => row.category === "Deadlines" && terms.includes(row) && !row.unavailable && !hiddenFacts.has(row));
  if (differentDates && conflict === rent) {
    deadlines.unshift({ ...due[0], fact: { ...due[0].fact!, value: dates.join(" or "), condition: "The due dates disagree." },
      refs: due.flatMap(row => row.refs) });
  }
  const other = findings.filter(row => !priority.includes(row) && !row.unavailable &&
    !(row.title === "Giving notice" && row.refs.every(r => deadlines.some(d => d.refs.some(a => samePassage(a, r))))) &&
    (!row.fact || row.combined) && !responsibilities.includes(row) &&
    (row.refs.length > 0 || row.category === "Missing or unclear"));
  const overview = conflict?.priority === 5 ? conflict : undefined;
  const summary = overview ? [overview.meaning, overview.impact].filter(Boolean).join(" ") :
    rent && !rent.uncertain ? "Your rent is " + rent.fact!.value + " a month." : "";
  return { findings, priority, costs, deadlines, other, responsibilities, questions: prompts,
    overview, conflictNote, summary, unavailable };
}
