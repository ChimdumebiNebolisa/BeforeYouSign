import { describe, expect, it } from "vitest";

import { selectModelEvidence } from "@/lib/analysis/ground-model-claims";
import { createEvidenceRegistry } from "@/lib/evidence/registry";

describe("selectModelEvidence", () => {
  const quote = "The landlord reimburses tenants for plumbing repairs unless a tenant caused the damage.";
  const pages = [{ page: 1, text: "Residential lease agreement for the rental unit.\n\n" + quote }];
  const registry = createEvidenceRegistry("lease-document", pages);
  const [cover, clause] = registry.chunks;
  const catalogIds = new Set([clause!.id]);

  it("publishes only unique exact spans from the sent catalog with the full exception", () => {
    expect(selectModelEvidence({
      ids: ["foreign-id", cover!.id, clause!.id, clause!.id],
      registry,
      catalogIds,
      pages,
    })).toEqual([{
      evidenceId: clause!.id,
      page: 1,
      quote,
      startIndex: pages[0]!.text.indexOf(quote),
      endIndex: pages[0]!.text.length,
      supportStatus: "grounded",
    }]);
  });

  it("drops an ID when the recorded span differs from the current page", () => {
    expect(selectModelEvidence({
      ids: [clause!.id],
      registry,
      catalogIds,
      pages: [{ page: 1, text: pages[0]!.text.replace("landlord", "resident") }],
    })).toEqual([]);
  });
});
