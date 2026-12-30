import { describe, expect, it } from "vitest";

import { STATE_OPTIONS } from "@/lib/jurisdiction/states";
import { stateLawMarkdown } from "@/lib/legal-reference/state-law-markdown";
import { stateLawLaunchGaps } from "@/lib/legal-reference/state-law-model";
import { STATE_LAW_RECORDS } from "@/lib/legal-reference/state-law-records";
import { getStateLawCoverage, scanStateLaw } from "@/lib/legal-reference/state-law-review";

const now = Date.UTC(2026, 11, 16);
const page = (text: string) => [{ page: 2, text }];

describe("state-law review", () => {
  it("keeps comparisons in Texas and gives other renters a general review", () => {
    const pages = page("A late fee applies immediately.");
    expect(scanStateLaw("TX", pages, now).some(f => f.outcome === "potential_mismatch")).toBe(true);
    for (const { code } of STATE_OPTIONS) {
      if (code === "TX") continue;
      expect(scanStateLaw(code, pages, now)).toEqual([]);
      expect(getStateLawCoverage(code, now)).toEqual([]);
    }
    expect(scanStateLaw("US", pages, now)).toEqual([]);
    expect(STATE_LAW_RECORDS.every(r => r.state === "TX")).toBe(true);
  });

  it("removes expired source findings and keeps unavailable topics explicit", () => {
    const later = Date.UTC(2027, 6, 1);
    const pages = page("Landlord will charge a late fee after 1 full day after rent is due.");
    expect(scanStateLaw("TX", pages, later)).toEqual([]);
    expect(getStateLawCoverage("TX", later).every(({ status }) => status === "unavailable")).toBe(true);
    expect(stateLawLaunchGaps(["TX"], STATE_LAW_RECORDS, later).missingTopics).toHaveLength(6);
  });

  it("keeps the official source and scope limit in Markdown", () => {
    const pages = page("The landlord may enter for routine inspections with 12 hours written notice.");
    const markdown = stateLawMarkdown("Texas", scanStateLaw("TX", pages, now), getStateLawCoverage("TX", now)).join("\n");
    expect(markdown).toContain("Question to verify");
    expect(markdown).toContain("p. 2");
    expect(markdown).toContain("https://sll.texas.gov/faqs/landlord-entry/");
    expect(markdown).toContain("State scope limit");
  });
});
