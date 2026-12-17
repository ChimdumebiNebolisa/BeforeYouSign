import { interpretLease } from "@/lib/analysis/interpret-lease";
import { buildRuleOnlyAnalysisResult } from "@/lib/analysis/pipeline/rule-only-analyzer";
import { aiReviewConfigured, reserveAiReview } from "@/lib/analysis/shared-admission";
import type { AnalysisEngine } from "@/lib/analysis/pipeline/types";
import { createEvidenceRegistry } from "@/lib/evidence/registry";
import { rankedClauses } from "@/lib/analysis/schema";

export function createOpenAiAnalyzer(): AnalysisEngine {
  return async ({ document, deterministic, allowAi, signal, progress }) => {
    const registry = createEvidenceRegistry(document.documentId, document.pages);
    // Capture only original passages before the rule report adds its own citations.
    const catalog = registry.chunks.map(({ id, page, text }) => ({ id, page, text }));
    const fallback = buildRuleOnlyAnalysisResult({ document, deterministic }, registry);
    if (!allowAi || !fallback.report) return fallback;
    const apiKey = process.env.OPENAI_API_KEY?.trim();
    if (!apiKey || !aiReviewConfigured()) return { ...fallback, aiStatus: "unavailable" };
    if (!catalog.length) return { ...fallback, aiStatus: "no_excerpts" };

    const { review, failure, groundingSummary } = await interpretLease({
      apiKey, document, registry, catalog, signal, progress, reserve: reserveAiReview,
    });
    if (!review.clauses.length) {
      return { ...fallback, groundingSummary, aiStatus: failure ?? "no_excerpts" };
    }
    const partial = Boolean(failure || review.incompletePages.length || groundingSummary.droppedClaims ||
      (document.extraction.method === "embedded_text" && document.extraction.coverageStatus !== "complete"));
    const priorities = rankedClauses(review);
    const questions = priorities.map((c) => c.question.trim()).filter(Boolean);
    return {
      ...fallback,
      report: {
        ...fallback.report,
        review,
        questionsToAsk: questions.length ? [...new Set(questions)] : fallback.report.questionsToAsk,
      },
      groundingSummary,
      mode: partial ? "ai_partial" : "ai_interpreted",
      aiStatus: partial ? "partial" : "interpreted",
    };
  };
}
