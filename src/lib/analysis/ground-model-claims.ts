import { hydrateEvidence } from "@/lib/evidence/registry";
import type { EvidenceRegistry, GroundedEvidenceRef } from "@/lib/evidence/types";
import type { ExtractedTextPage } from "@/lib/pdf/extract-text";

export function selectModelEvidence(input: {
  ids: string[];
  catalogIds: ReadonlySet<string>;
  registry: EvidenceRegistry;
  pages: ExtractedTextPage[];
}): GroundedEvidenceRef[] {
  const textByPage = new Map(input.pages.map((page) => [page.page, page.text]));
  const evidence: GroundedEvidenceRef[] = [];
  for (const id of new Set(input.ids)) {
    if (!input.catalogIds.has(id)) continue;
    const source = hydrateEvidence(input.registry, id);
    if (!source || source.startIndex === undefined || source.endIndex === undefined) continue;
    const text = textByPage.get(source.page);
    if (text?.slice(source.startIndex, source.endIndex) === source.quote) evidence.push(source);
  }
  return evidence;
}
