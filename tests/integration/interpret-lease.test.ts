import { describe, expect, it, vi } from "vitest";
import { createEvidenceRegistry, registerSpanEvidence } from "@/lib/evidence/registry";
import { createOpenAiAnalyzer } from "@/lib/analysis/pipeline/openai-analyzer";
import { runDeterministicAnalysis } from "@/lib/analysis/pipeline/deterministic";
import { parseBeforeYouSignReportJson } from "@/lib/analysis/schema";
import type { ReviewTask } from "@/lib/analysis/model-prompt";
import type { NormalizedDocument } from "@/lib/analysis/pipeline/types";

const request = vi.hoisted(() => vi.fn());
vi.mock("@/lib/analysis/openai-report", () => ({ requestLeaseEvidence: request }));
vi.mock("@/lib/analysis/shared-admission", () => ({ aiReviewConfigured: () => true, reserveAiReview: vi.fn() }));

async function run(texts: string[], ask: (task: ReviewTask) => unknown) {
  request.mockImplementation(async ({ task }) => ({ ok: true, rawCandidate: ask(task) }));
  const pages = texts.map((text, i) => ({ text, page: i + 1 }));
  const document: NormalizedDocument = {
    documentId: "registry", pages, extraction: { method: "embedded_text", pageCount: pages.length,
      totalChars: texts.join("").length, quality: 1, coverageStatus: "complete" },
  };
  vi.stubEnv("OPENAI_API_KEY", "test");
  try {
    return await createOpenAiAnalyzer()({ document, deterministic: runDeterministicAnalysis(pages, "NY"), allowAi: true });
  } finally {
    vi.unstubAllEnvs();
  }
}
const term = { refs: [1], priority: "high", title: "Monthly rent", meaning: "Rent is $900.",
  impact: "Set aside the monthly amount.", question: "How do I pay?" };

describe("AI interpretation and evidence", () => {
  it("reviews every passage in order through both passes, including repeated wording", async () => {
    const pages = Array.from({ length: 42 }, (_, i) => "Section " + (i + 1) + ". Monthly rent is $900.");
    const result = await run(pages, ({ targets, drafts }) => drafts
      ? { accepted: drafts.map((_, i) => i + 1), nonTerms: [] }
      : { clauses: targets.map((n) => ({ ...term, refs: [n] })) });
    expect(result.mode).toBe("ai_interpreted");
    const review = parseBeforeYouSignReportJson(result.report)?.review;
    expect(review?.reviewed).toBe(42);
    expect(review?.clauses.map(c => c.evidence[0]?.quote)).toEqual(pages);
    expect(review?.clauses.at(-1)?.evidence[0]?.section).toBe("42");
  });

  it("rejects invented costs and foreign citations and respects a verifier rejection", async () => {
    const result = await run(["Rent is $900.", "Landlord must pay for plumbing."], ({ drafts, focused }) => focused ? { clauses: [] } : drafts
      ? { accepted: [1], nonTerms: [] }
      : { clauses: [term, { ...term, meaning: "Rent is $800." }, { ...term, refs: [99] },
        { ...term, refs: [2], meaning: "You must pay for plumbing." }] });
    expect(result.mode).toBe("ai_partial");
    expect(result.groundingSummary?.droppedClaims).toBe(3);
    expect(result.report?.review?.incompletePages).toEqual([2]);
    expect(result.report?.review?.clauses).toHaveLength(1);
  });

  it("rechecks uncovered passages and verifies their meaning before adding them", async () => {
    const result = await run(["Rent is $900.", "Deposit must be returned within 14 days."],
      ({ drafts, focused }) => drafts ? { accepted: [1], nonTerms: [] } : {
        clauses: focused ? [{ ...term, title: "Deposit", refs: [2], meaning: "Return within 14 days." }] : [term],
      });
    expect(result.mode).toBe("ai_interpreted");
    expect(result.report?.review?.clauses.map(c => c.title)).toEqual(["Monthly rent", "Deposit"]);
  });

  it("rechecks an otherwise cited passage when the draft omits a deadline", async () => {
    const result = await run(["Allow ten days to cure, then give 30 days notice."],
      ({ drafts, focused }) => drafts ? { accepted: [1], nonTerms: [] } : { clauses: [{
        ...term, title: "Notice", meaning: focused ? "Allow ten days to cure, then give 30 days notice." : "Give 30 days notice.",
      }] });
    expect(result.report?.review?.clauses.some(c => c.meaning.includes("ten days"))).toBe(true);
    expect(result.report?.review?.reviewed).toBe(1);
  });

  it("preserves equivalent numeric deadlines but rejects a changed time unit", async () => {
    const result = await run(["Give ten days to cure. Then send notice within 30 days."],
      ({ drafts }) => drafts ? { accepted: [1, 2], nonTerms: [] } : { clauses: [
        { ...term, title: "Notice", meaning: "A 10-day cure window precedes the 30-day notice." },
        { ...term, title: "Incorrect", meaning: "A 10-month cure window applies." },
      ] });
    expect(result.report?.review?.clauses.map(c => c.title)).toEqual(["Notice"]);
    expect(result.report?.review?.reviewed).toBe(1);
  });

  it("ties an amended time limit to both pages without accepting unchecked drafts", async () => {
    const pages = ["Give 60 days notice.", "Amendment: give 30 days notice instead."];
    const proposed = { clauses: [{ ...term, meaning: "The amendment changes notice from 60 days to 30 days.", refs: [1, 2] }] };
    const result = await run(pages, ({ drafts }) => drafts ? { accepted: [1], nonTerms: [] } : proposed);
    expect(result.report?.review?.clauses[0]?.evidence.map(r => r.quote)).toEqual(pages);
    const rejected = await run(pages, ({ drafts }) => drafts ? {} : proposed);
    expect(rejected.mode).toBe("rules_only");
    expect(rejected.report?.review).toBeUndefined();
  });

  it("uses distinct IDs when spans start together but end in different places", () => {
    const registry = createEvidenceRegistry("test", []);
    const register = (text: string) => registerSpanEvidence(registry, {
      documentId: "test", page: 1, startIndex: 0, endIndex: text.length, text,
    });
    expect(register("Rent").evidenceId).not.toBe(register("Rent is $900").evidenceId);
  });

  it("keeps collection separate from a later condition on use of a deposit", async () => {
    const page = "The owner may collect a deposit. (Limits may apply.)\nb. When the family moves out, deductions are permitted for damage.";
    const result = await run([page], ({ drafts }) => drafts ? { accepted: [1, 2, 3], nonTerms: [] } : {
      clauses: [
        { ...term, refs: [1, 2], meaning: "When the family moves out, the owner may collect a deposit." },
        { ...term, refs: [1], meaning: "The owner may collect a deposit." },
        { ...term, refs: [2], meaning: "Deductions for damage are permitted at move-out." },
      ],
    });
    expect(result.report?.review?.clauses.map(c => c.evidence[0]?.quote)).toEqual(page.split("\n"));
    expect(result.groundingSummary?.droppedClaims).toBe(1);
  });
});
