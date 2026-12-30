import { interpretLease } from "@/lib/analysis/interpret-lease";
import { buildRuleOnlyAnalysisResult } from "@/lib/analysis/pipeline/rule-only-analyzer";
import { aiReviewConfigured, reserveAiReview } from "@/lib/analysis/shared-admission";
import type { AnalysisEngine } from "@/lib/analysis/pipeline/types";
import { createEvidenceRegistry } from "@/lib/evidence/registry";
import { buildReview, samePassage } from "@/lib/review";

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

    const baseline = buildReview({
      report: fallback.report, stateCode: fallback.stateLawFindings?.[0]?.state ?? "US",
      extractedPages: document.pages, evidenceIndex: fallback.evidenceIndex,
      texasRenterFindings: fallback.texasRenterFindings ?? [], stateLawFindings: fallback.stateLawFindings,
    });
    const warnings = [...baseline.priority, ...baseline.costs.filter(i => i.uncertain && !baseline.priority.includes(i))].map(({ id, title, meaning, refs }) => ({
      id, title, meaning, refs: registry.chunks.slice(0, catalog.length).flatMap((chunk, index) =>
        refs.some(ref => samePassage(ref, chunk)) ? [index + 1] : []),
    })).filter(item => item.refs.length);
    const { review, failure, groundingSummary } = await interpretLease({
      apiKey, document, registry, catalog, warnings, signal, progress, reserve: reserveAiReview,
    });
    if (!review.clauses.length) {
      return { ...fallback, groundingSummary, aiStatus: failure ?? "no_excerpts" };
    }
    const partial = Boolean(failure || review.incompletePages.length ||
      (document.extraction.method === "embedded_text" && document.extraction.coverageStatus !== "complete"));
    return {
      ...fallback,
      report: {
        ...fallback.report,
        review,
      },
      groundingSummary,
      mode: partial ? "ai_partial" : "ai_interpreted",
      aiStatus: partial ? "partial" : "interpreted",
    };
  };
}
