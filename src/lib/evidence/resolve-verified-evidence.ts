import { isClickableGroundedEvidence, type ClickableGroundedEvidence } from "@/lib/analysis/evidence-click";
import type { EvidenceRef } from "@/lib/analysis/schema";
import { lookupEvidenceHighlight, type EvidenceIndex } from "@/lib/evidence/index";

/** An exact citation must identify the same occurrence in every available source. */
export function resolveVerifiedEvidence(
  ref: EvidenceRef | undefined,
  pages: readonly { page: number; text: string }[],
  evidenceIndex?: EvidenceIndex,
): ClickableGroundedEvidence | null {
  if (!isClickableGroundedEvidence(ref)) return null;
  const { page, startIndex, endIndex, quote, evidenceId } = ref;
  if (
    !Number.isSafeInteger(page) || page < 1 ||
    !Number.isSafeInteger(startIndex) || startIndex < 0 ||
    !Number.isSafeInteger(endIndex) || typeof quote !== "string" || !quote.trim() || !evidenceId.trim()
  ) return null;

  const text = pages.find((entry) => entry.page === page)?.text;
  if (!text || endIndex > text.length || text.slice(startIndex, endIndex) !== quote) return null;

  // Older reports may omit the index. Never disregard a conflicting registry entry.
  if (evidenceIndex) {
    const indexed = lookupEvidenceHighlight(evidenceIndex, evidenceId);
    if (!indexed || indexed.page !== page || indexed.startIndex !== startIndex ||
        indexed.endIndex !== endIndex || indexed.quote !== quote) return null;
  }

  return ref;
}
