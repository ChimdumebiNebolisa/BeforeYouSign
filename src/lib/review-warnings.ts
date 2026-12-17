import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { getStateGuidanceStatus } from "@/lib/jurisdiction/states";
import { extractionWarning } from "@/lib/public-copy";

type ReviewStatus = Pick<AnalysisSuccessResponse, "report" | "stateCode"> &
  Partial<Pick<AnalysisSuccessResponse, "document" | "reportError" | "mode" | "aiStatus" |
    "stateGuidance" | "stateLawCoverage" | "stateLawFindings">>;

export function reviewWarnings(receipt: ReviewStatus, unavailable: boolean) {
  const { aiStatus, stateLawCoverage, report } = receipt;
  const warnings = [extractionWarning(receipt.document?.extraction), receipt.reportError];
  if (receipt.mode === "ai_partial" || aiStatus === "partial" || report?.review?.incompletePages.length) {
    const pages = report?.review?.incompletePages;
    warnings.push("Partial AI review. " +
      (pages?.length ? "Review gaps on pages " + pages.join(", ") + ". " : "") +
      "Check the original lease for missing terms.");
  } else if (aiStatus && aiStatus !== "interpreted" && aiStatus !== "excerpts_selected") {
    const reason = aiStatus === "capacity" ? "AI review is paused or has reached its limit." :
      aiStatus === "request_size" ? "This lease is too long for AI review." :
      aiStatus === "no_excerpts" ? "AI could not verify any interpretations." : "AI review is unavailable.";
    warnings.push(reason + " Your rule-based review is ready.");
  }
  if (unavailable) warnings.push("Some citations could not be verified. Check the original wording.");
  if (stateLawCoverage ? !stateLawCoverage.length || stateLawCoverage.some(item => item.status === "unavailable") :
    (receipt.stateGuidance ?? getStateGuidanceStatus(receipt.stateCode)) !== "supported") {
    warnings.push("Some state checks are unavailable. See Renter Protections for coverage.");
  }
  if (receipt.stateLawFindings?.some(item => item.outcome === "potential_mismatch")) {
    warnings.push("A lease term may differ from a state reference. Check Renter Protections.");
  }
  return warnings.filter((warning): warning is string => Boolean(warning));
}
