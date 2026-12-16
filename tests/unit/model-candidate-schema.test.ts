import { describe, expect, it } from "vitest";

import { parseModelEvidenceIds } from "@/lib/analysis/model-candidate-schema";

describe("parseModelEvidenceIds", () => {
  it("accepts only an ID array, including an empty selection", () => {
    expect(parseModelEvidenceIds({ evidenceIds: ["ev-1"] })).toEqual(["ev-1"]);
    expect(parseModelEvidenceIds({ evidenceIds: [] })).toEqual([]);
  });

  it("rejects claims, unexpected fields, malformed IDs, and oversized selections", () => {
    expect(parseModelEvidenceIds({ claims: [{ evidenceId: "ev-1", explanation: "Tenant pays." }] })).toBeNull();
    expect(parseModelEvidenceIds({ evidenceIds: ["ev-1"], explanation: "Tenant pays." })).toBeNull();
    expect(parseModelEvidenceIds({ evidenceIds: ["unsafe.invalid"] })).toBeNull();
    expect(parseModelEvidenceIds({ evidenceIds: [false] })).toBeNull();
    expect(parseModelEvidenceIds({ evidenceIds: Array(17).fill("ev-1") })).toBeNull();
  });
});
