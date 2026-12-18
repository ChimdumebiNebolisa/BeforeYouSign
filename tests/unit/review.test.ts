import { describe, expect, it } from "vitest";
import type { BeforeYouSignReport, ClauseInterpretation } from "@/lib/analysis/schema";
import { buildReview, matchesFilter } from "@/lib/review";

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
    expect(data.keyFacts).toEqual(model().keyFacts);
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
    expect(data.priority.map(row => row.title)).toEqual(["Move-out notice"]);
    expect(data.questions[0].refs).toEqual([]);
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
    expect(data.keyFacts[1]).toMatchObject({ fact: { value: "Multiple values. Check the lease." }, refs: [rentRef, noticeRef] });
    expect(data.findings).toHaveLength(3);
  });
  it("offers unspecified charges in both relevant filters without duplicating the row", () => {
    const data = model({ ...base, moneyAndFees: [{ label: "Pet fee", value: "Amount not specified", evidence: [rentRef] }] });
    expect(data.findings.filter(row => matchesFilter(row, "Missing or unclear"))).toEqual([data.findings[0]]);
    expect(data.findings.filter(row => matchesFilter(row, "Money"))).toEqual([data.findings[0]]);
  });
  it("combines renewal wording within the same passage without adding a second notice period", () => {
    const data = model({ ...base, deadlinesAndNotice: [
      { label: "Renewal notice", value: "30 days", evidence: [noticeRef] },
      { label: "Renewal notice", value: "Potential month-to-month renewal", evidence: [source("notice.")] },
    ] });
    expect(data.keyFacts.map(row => row.fact?.value)).toEqual(["$1,200", "30 days"]);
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
});
