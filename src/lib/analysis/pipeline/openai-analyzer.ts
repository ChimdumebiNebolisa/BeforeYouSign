import { selectModelEvidence } from "@/lib/analysis/ground-model-claims";
import { ANALYSIS_LIMITS } from "@/lib/analysis/limits";
import { parseModelEvidenceIds } from "@/lib/analysis/model-candidate-schema";
import { requestLeaseEvidence } from "@/lib/analysis/openai-report";
import { buildRuleOnlyAnalysisResult } from "@/lib/analysis/pipeline/rule-only-analyzer";
import { aiReviewConfigured, reserveAiReview } from "@/lib/analysis/shared-admission";
import type { AnalysisEngine } from "@/lib/analysis/pipeline/types";
import { createEvidenceRegistry } from "@/lib/evidence/registry";

export function createOpenAiAnalyzer(): AnalysisEngine {
  return async ({ document, deterministic, allowAi, signal }) => {
    const registry = createEvidenceRegistry(document.documentId, document.pages);
    // The rule report appends citations to the registry. Send only the original chunks.
    const sourceCount = registry.chunks.length;
    const fallback = buildRuleOnlyAnalysisResult({ document, deterministic }, registry);
    if (!allowAi) return fallback;
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey || !aiReviewConfigured()) return { ...fallback, aiStatus: "unavailable" };
    if (!sourceCount) return { ...fallback, aiStatus: "no_excerpts" };
    if (sourceCount > ANALYSIS_LIMITS.maxEvidenceChunks) return { ...fallback, aiStatus: "request_size" };
    const evidenceCatalog = registry.chunks.slice(0, sourceCount).map(({ id, page, text }) => ({ id, page, text }));

    const result = await requestLeaseEvidence({
      apiKey,
      evidenceCatalog,
      reserve: reserveAiReview,
      signal,
    });
    if (!result.ok) return { ...fallback, aiStatus: result.failureStage };

    const ids = parseModelEvidenceIds(result.rawCandidate);
    if (!ids) return { ...fallback, aiStatus: "invalid_selection" };
    const aiEvidence = selectModelEvidence({
      ids,
      catalogIds: new Set(evidenceCatalog.map(({ id }) => id)),
      registry,
      pages: document.pages,
    });
    const groundingSummary = {
      materialClaims: ids.length,
      groundedClaims: aiEvidence.length,
      droppedClaims: ids.length - aiEvidence.length,
    };

    if (!aiEvidence.length) return { ...fallback, groundingSummary, aiStatus: "no_excerpts" };
    return { ...fallback, aiEvidence, groundingSummary, mode: "model_grounded", aiStatus: "excerpts_selected" };
  };
}
