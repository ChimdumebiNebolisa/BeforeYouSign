import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { getStateGuidanceStatus } from "@/lib/jurisdiction/states";
import { extractionWarning } from "@/lib/public-copy";

type ReviewStatus = Pick<AnalysisSuccessResponse, "report" | "stateCode"> &
  Partial<Pick<AnalysisSuccessResponse, "document" | "groundingSummary" | "reportError" | "mode" | "aiStatus" |
    "stateGuidance" | "stateLawCoverage" | "stateLawFindings">>;

export function reviewWarnings(receipt: ReviewStatus, unavailable: boolean) {
  const { aiStatus, stateLawCoverage, report } = receipt;
  const warnings = [extractionWarning(receipt.document?.extraction), receipt.reportError];
  if (receipt.mode === "ai_partial" || aiStatus === "partial" || report?.review?.incompletePages.length) {
    const pages = report?.review?.incompletePages;
    const gaps = receipt.groundingSummary?.coverage?.filter(c => c.status === "unresolved");
    warnings.push(gaps?.length ? "We couldn’t verify " + gaps.map(g => g.name + " (page " + g.page + ")").join(", ") + ". Check the original wording." :
      "Partial AI review. " +
      (pages?.length ? "We couldn’t verify everything on " + (pages.length === 1 ? "page " : "pages ") + pages.join(", ") + ". " : "") +
      "Check the original lease.");
  } else if (aiStatus && aiStatus !== "interpreted" && aiStatus !== "excerpts_selected") {
    const reason = aiStatus === "capacity" ? "AI review is paused or has reached its limit." :
      aiStatus === "request_size" ? "This lease is too long for AI review." :
      aiStatus === "no_excerpts" ? "AI could not verify any interpretations." : "AI review is unavailable.";
    warnings.push(reason + " The built-in checks still ran.");
  }
  if (unavailable) warnings.push("Some citations could not be verified. Check the original wording.");
  if (receipt.stateCode === "TX" && (stateLawCoverage ? !stateLawCoverage.length || stateLawCoverage.some(item => item.status === "unavailable") :
    (receipt.stateGuidance ?? getStateGuidanceStatus(receipt.stateCode)) !== "supported")) {
    warnings.push("Some state checks are unavailable. See the full report for details.");
  }
  return warnings.filter((warning): warning is string => Boolean(warning));
}
