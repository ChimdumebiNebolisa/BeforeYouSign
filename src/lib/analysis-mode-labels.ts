import type { AnalysisMode } from "@/lib/analysis/pipeline/types";

const ANALYSIS_MODE_LABELS: Record<
  AnalysisMode,
  { bannerTitle: string; exportLabel: string }
> = {
  ai_interpreted: {
    bannerTitle: "AI lease review",
    exportLabel: "AI lease review with source citations",
  },
  ai_partial: {
    bannerTitle: "Partial AI lease review",
    exportLabel: "Partial AI lease review",
  },
  model_grounded: {
    bannerTitle: "Rule-based summary with AI-selected excerpts",
    exportLabel: "Rule-based review with verified AI-selected excerpts",
  },
  rules_only: {
    bannerTitle: "Rule-based summary",
    exportLabel: "Rule-based only",
  },
};

export function analysisModeBannerTitle(mode: AnalysisMode): string {
  return ANALYSIS_MODE_LABELS[mode].bannerTitle;
}

export function formatAnalysisModeLabel(mode: AnalysisMode | undefined): string {
  if (!mode) return "Unknown";
  return ANALYSIS_MODE_LABELS[mode].exportLabel;
}
