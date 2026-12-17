import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { runDeterministicAnalysis } from "@/lib/analysis/pipeline/deterministic";
import { createOpenAiAnalyzer } from "@/lib/analysis/pipeline/openai-analyzer";
import type { NormalizedDocument } from "@/lib/analysis/pipeline/types";

const { requestLeaseEvidence, aiReviewConfigured } = vi.hoisted(() => ({
  requestLeaseEvidence: vi.fn(),
  aiReviewConfigured: vi.fn(),
}));

vi.mock("@/lib/analysis/openai-report", () => ({ requestLeaseEvidence }));
vi.mock("@/lib/analysis/shared-admission", () => ({ aiReviewConfigured, reserveAiReview: vi.fn() }));

const quote = "The landlord reimburses tenants for approved plumbing repairs unless a tenant caused the damage.";
const document: NormalizedDocument = {
  documentId: "openai-analyzer-test",
  pages: [{ page: 1, text: quote }],
  extraction: {
    method: "pasted_text", pageCount: 1, totalChars: quote.length, quality: 1, coverageStatus: "complete",
  },
};
const deterministic = runDeterministicAnalysis(document.pages, "TX");

describe("createOpenAiAnalyzer", () => {
  beforeEach(() => {
    vi.stubEnv("OPENAI_API_KEY", "test-key");
    requestLeaseEvidence.mockReset();
    aiReviewConfigured.mockReturnValue(true);
  });
  afterEach(() => vi.unstubAllEnvs());

  it("keeps the rule-only report when AI is unavailable or the visitor declined it", async () => {
    const analyze = createOpenAiAnalyzer();
    for (const allowAi of [undefined, false]) {
      expect(await analyze({ document, deterministic, allowAi })).toMatchObject({ mode: "rules_only" });
    }
    aiReviewConfigured.mockReturnValueOnce(false);
    expect(await analyze({ document, deterministic, allowAi: true })).toMatchObject({
      mode: "rules_only", aiStatus: "unavailable",
    });
    expect(requestLeaseEvidence).not.toHaveBeenCalled();
  });

  it("does not silently review just the first 500 excerpts", async () => {
    const text = (quote + "\n\n").repeat(501);
    const pages = [{ page: 1, text }];
    requestLeaseEvidence.mockResolvedValue({ ok: true, rawCandidate: { evidenceIds: [] } });
    const result = await createOpenAiAnalyzer()({
      document: { ...document, pages }, deterministic: runDeterministicAnalysis(pages, "TX"), allowAi: true,
    });
    expect(requestLeaseEvidence).not.toHaveBeenCalled();
    expect(result).toMatchObject({ mode: "rules_only", aiStatus: "request_size" });
    expect(result.report).toBeTruthy();
  });

  it("publishes an exact lease excerpt while keeping the deterministic report and score", async () => {
    requestLeaseEvidence.mockImplementation(async (request) => ({
      ok: true,
      rawCandidate: { evidenceIds: [request.evidenceCatalog[0].id] },
    }));
    const analyze = createOpenAiAnalyzer();
    const fallback = await analyze({ document, deterministic });
    const selected = await analyze({ document, deterministic, allowAi: true });
    expect(selected.mode).toBe("model_grounded");
    expect(selected.report).toEqual(fallback.report);
    expect(selected.aiEvidence).toMatchObject([{ quote, page: 1 }]);
  });

  it("keeps rule-based results on exhausted budget, provider errors, and reversed claims", async () => {
    const analyze = () => createOpenAiAnalyzer()({ document, deterministic, allowAi: true });
    for (const failureStage of ["capacity", "network"]) {
      requestLeaseEvidence.mockResolvedValueOnce({ ok: false, failureStage });
      expect(await analyze()).toMatchObject({ mode: "rules_only", aiStatus: failureStage });
    }
    requestLeaseEvidence.mockImplementationOnce(async (request) => ({
      ok: true,
      rawCandidate: { evidenceIds: [request.evidenceCatalog[0].id], explanation: "Tenant reimburses landlord." },
    }));
    const report = await analyze();
    expect(report).toMatchObject({ mode: "rules_only", aiStatus: "invalid_selection" });
    expect(report.aiEvidence).toBeUndefined();
    expect(JSON.stringify(report.report)).not.toContain("Tenant reimburses landlord.");
  });
});
