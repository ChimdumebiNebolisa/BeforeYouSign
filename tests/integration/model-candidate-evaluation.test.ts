import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { parseCandidates } from "@/lib/analysis/model-candidate-schema";

it("rejects provider-written claims from the former evaluation suite", () => {
  const fixtures = JSON.parse(readFileSync("evaluation/fixtures/model-candidates.json", "utf8")) as {
    id: string;
    claim: unknown;
  }[];
  expect(fixtures.length).toBeGreaterThan(0);
  for (const fixture of fixtures) {
    expect(parseCandidates({ claims: [fixture.claim] }), fixture.id).toBeNull();
  }
});
