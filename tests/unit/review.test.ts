import { describe, expect, it } from "vitest";
import type { BeforeYouSignReport, ClauseInterpretation } from "@/lib/analysis/schema";
import { buildReview } from "@/lib/review";

const rent = "Monthly rent is $1,200.";
const deadline = "Provide 30 days of notice.";
const text = rent + " " + deadline;
function source(quote: string) {
  const startIndex = text.indexOf(quote);
  return { page: 1, quote, evidenceId: "ref-" + startIndex, startIndex,
    endIndex: startIndex + quote.length, supportStatus: "grounded" as const };
}
const rentRef = source(rent);
const noticeRef = source(deadline);
const base: BeforeYouSignReport = {
  riskLevel: "medium", riskReason: "Notice", summary: "Lease", disclaimer: "For education.",
  moneyAndFees: [{ label: "Monthly rent", value: "$1,200", evidence: [rentRef] }],
  deadlinesAndNotice: [{ label: "Move-out notice", value: "30 days", evidence: [noticeRef] }],
  whatYoureAgreeingTo: [], responsibilities: [], questionsToAsk: [], nextSteps: [],
  potentialRedFlags: [], missingOrUnclear: ["Some terms may still need clarification in the full lease document."],
};
const clause: ClauseInterpretation = {
  priority: "high", title: "Two commitments", meaning: "Check both.", impact: "Timing matters.",
  question: "How do I give notice?", evidence: [noticeRef, rentRef],
};
function model(report = base) {
  return buildReview({ report, extractedPages: [{ page: 1, text }], stateCode: "CA", texasRenterFindings: [] });
}
const review = { reviewed: 2, total: 3, incompletePages: [2], clauses: [clause] };

describe("review presentation", () => {
  it("keeps core facts and exact references in a mixed, partial review", () => {
    const data = model({ ...base, review });
    expect(data.costs).toEqual(model().costs);
    expect(data.deadlines).toEqual(model().deadlines);
    expect(data.priority[0]).toMatchObject({ category: "Other", refs: [noticeRef, rentRef] });
    expect(data.findings).toHaveLength(3);
    expect(data.questions[0].refs).toEqual(clause.evidence);
    expect(data.findings.some(item => item.category === "Missing or unclear")).toBe(false);
  });
  it("keeps different interpretations of a shared span and all sources for identical questions", () => {
    const clauses = [clause, { ...clause, title: "A different point" }, { ...clause, question: "What address?" }]
      .map((item, i) => ({ ...item, evidence: [i === 1 ? rentRef : noticeRef] }));
    const data = model({ ...base, review: { ...review, clauses } });
    expect(data.questions.map(q => q.text)).toEqual([clause.question, "What address?"]);
    expect(data.questions[0].refs).toEqual([noticeRef, rentRef]);
    expect(data.findings.map(item => item.category)).toEqual(["Deadlines", "Money", "Deadlines"]);
    expect(new Set(data.findings.map(item => item.id)).size).toBe(3);
  });
  it("does not promote unsupported terms, repeated fee rows or routine rent", () => {
    const data = model({ ...base, moneyAndFees: [...base.moneyAndFees, ...base.moneyAndFees],
      deadlinesAndNotice: [{ label: "Renewal notice", value: "90 days", evidence: [{ ...noticeRef, quote: "90 days" }] }] });
    expect(data.unavailable).toBe(true);
    expect(data.priority).toEqual([]);
    expect(data.findings).toHaveLength(2);
    expect(data.findings[1].refs).toEqual([]);
  });
  it("retains deterministic facts when only part of an interpretation verifies", () => {
    const mixed = { ...clause, evidence: [rentRef, { ...noticeRef, quote: "Incorrect text" }] };
    const data = model({ ...base, review: { ...review, clauses: [mixed] } });
    expect(data.findings[0]).toMatchObject({ category: "Other", unavailable: true, refs: [rentRef] });
    expect(data.findings[1]).toMatchObject({ title: "Monthly rent", refs: [rentRef] });
    expect(data.priority).toEqual([]);
    expect(data.questions).toEqual([]);
  });
  it("keeps an unrelated responsibility separate even if it cites the same span", () => {
    const data = model({ ...base, potentialRedFlags: [{ id: "repair", category: "maintenance",
      title: "Repairs", explanation: "Who pays", whyItMatters: "Costs", severity: "moderate",
      provenance: "deterministic", evidence: [rentRef] }] });
    expect(data.findings.map(row => row.category)).toEqual(["Money", "Deadlines", "Responsibilities"]);
    expect(data.findings[0].impact).not.toBe("Costs");
  });
  it("marks conflicting values and retains every occurrence for verification", () => {
    const data = model({ ...base, deadlinesAndNotice: [
      { label: "Rent due", value: "First", evidence: [rentRef] },
      { label: "Rent due", value: "Fifth", evidence: [noticeRef] },
    ] });
    expect(data.deadlines[0]).toMatchObject({ fact: { value: "1st or 5th" }, refs: [rentRef, noticeRef] });
    expect(data.findings).toHaveLength(1);
    expect(data.priority[0].meaning).toMatch(/1st.*5th/);
  });
  it("flags an unspecified charge as unclear without duplicating the row", () => {
    const data = model({ ...base, moneyAndFees: [{ label: "Pet fee", value: "Amount not specified", evidence: [rentRef] }] });
    expect(data.costs).toHaveLength(1);
    expect(data.costs[0]).toMatchObject({ category: "Money", uncertain: true });
  });
  it("combines renewal wording within the same passage without adding a second notice period", () => {
    const data = model({ ...base, deadlinesAndNotice: [
      { label: "Renewal notice", value: "30 days", evidence: [noticeRef] },
      { label: "Renewal notice", value: "Potential month-to-month renewal", evidence: [source("notice.")] },
    ] });
    expect([...data.costs, ...data.deadlines].map(row => row.fact?.value)).toEqual(["$1,200", "30 days"]);
    expect(data.findings).toHaveLength(2);
    expect(data.findings[1].refs).toHaveLength(2);
    expect(data.findings[1].meaning).toContain("month-to-month");
  });
  it("distinguishes general guidance without a citation from a rejected citation", () => {
    const data = model({ ...base, potentialRedFlags: [{ id: "guest", category: "guests",
      title: "Guest policy", explanation: "Check guest limits.", whyItMatters: "Ask before inviting guests.",
      severity: "minor", provenance: "deterministic", evidence: [] }] });
    expect(data.findings.at(-1)).toMatchObject({ unavailable: false, refs: [] });
    expect(data.unavailable).toBe(false);
  });
  it("recognizes entry without notice under another title while keeping a separate penalty", () => {
    const text = "Landlord may enter at any time without notice. Tenant must pay for a lost key.";
    const ref = { ...noticeRef, startIndex: 0, endIndex: text.length, quote: text };
    const flag = { id: "entry", category: "entry" as const, title: "Entry without warning", severity: "critical" as const,
      explanation: "Your landlord can come in without telling you.", whyItMatters: "They may enter while you’re out.", evidence: [ref] };
    const entry = { ...clause, title: "Landlord access", meaning: "Your landlord may enter without notice.", evidence: [ref] };
    const key = { ...entry, title: "Lost key", meaning: "You pay for a lost key." };
    const result = buildReview({ report: { ...base, moneyAndFees: [], deadlinesAndNotice: [], potentialRedFlags: [flag],
      review: { ...review, clauses: [entry, key] } }, extractedPages: [{ page: 1, text }], stateCode: "US", texasRenterFindings: [] });
    expect(result.priority.map(item => item.title)).toEqual(["Lost key", "Entry without warning"]);
    expect(result.priority[1].meaning).toBe(entry.meaning);
  });
  it("keeps the shorter warning when a matched rewrite adds extra wording", () => {
    const flag = { id: "risk", category: "other" as const, title: "Notice", severity: "critical" as const,
      explanation: "Give 30 days of notice.", whyItMatters: "Plan ahead.", evidence: [noticeRef] };
    const longer = { ...clause, warningId: "risk", evidence: [noticeRef],
      meaning: "The lease says you are required to give advance notice of 30 days.", impact: "" };
    const result = model({ ...base, potentialRedFlags: [flag], review: { ...review, clauses: [longer] } });
    expect(result.priority.map(item => item.meaning)).toEqual([flag.explanation]);
  });
  it("edits a verified warning while keeping a second risk in the same passage", () => {
    const flag = { id: "risk", category: "other" as const, title: "Original warning", severity: "critical" as const,
      explanation: "Original text", whyItMatters: "Original impact", evidence: [noticeRef] };
    const revision = { ...clause, warningId: "risk", title: "Reworded", evidence: [noticeRef], meaning: "Give notice.", impact: "" };
    const separate = { ...clause, title: "A separate risk", evidence: [noticeRef] };
    const result = model({ ...base, potentialRedFlags: [flag], review: { ...review, clauses: [
      revision, separate, { ...revision, priority: "routine" }, { ...revision, title: "Different source", evidence: [rentRef] },
    ] } });
    expect(result.priority.map(item => item.title)).toEqual(["A separate risk", "Different source", "Original warning"]);
    expect(result.priority.at(-1)).toMatchObject({ meaning: "Give notice.", impact: "", refs: [noticeRef] });
  });
});
