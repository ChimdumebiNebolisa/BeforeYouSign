import { describe, expect, it } from "vitest";
import { parseCandidates, parseVerification } from "@/lib/analysis/model-candidate-schema";

describe("interpretation contract", () => {
  const term = { refs: [1, 2], title: "Rent", priority: "high", meaning: "Pay rent.", impact: "Plan a payment.", question: "" };
  it("accepts a multi-source explanation and independent verification", () => {
    expect(parseCandidates({ clauses: [term] })).toEqual([term]);
    expect(parseVerification({ accepted: [1], nonTerms: [] })).toBeTruthy();
  });
  it("rejects fabricated citations, extra fields, empty or malformed claims", () => {
    for (const invalid of [{ refs: [0] }, { refs: ["1"] }, { refs: [] }, { quote: "a" }, { meaning: "" }, { priority: "certain" }]) {
      expect(parseCandidates({ clauses: [{ ...term, ...invalid }] })).toBeNull();
    }
    expect(parseCandidates({ evidenceIds: ["ev-1"] })).toBeNull();
    expect(parseVerification({ accepted: [1.2], nonTerms: [] })).toBeNull();
  });
  it("accepts a plain explanation without an impact field and validates warning matches", () => {
    const draft = { refs: [1], title: "Deposit", priority: "high", meaning: "You could lose the deposit.", question: "" };
    expect(parseCandidates({ clauses: [draft] })).toEqual([{ ...draft, impact: "" }]);
    expect(parseVerification({ accepted: [1], nonTerms: [], sameIssue: [{ draft: 1, warning: -1 }] })).toBeNull();
  });
});
