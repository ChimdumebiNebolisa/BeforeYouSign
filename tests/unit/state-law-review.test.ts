import { describe, expect, it } from "vitest";

import { STATE_OPTIONS } from "@/lib/jurisdiction/states";
import { stateLawMarkdown } from "@/lib/legal-reference/state-law-markdown";
import { stateLawLaunchGaps } from "@/lib/legal-reference/state-law-model";
import { STATE_LAW_RECORDS } from "@/lib/legal-reference/state-law-records";
import { getStateLawCoverage, scanStateLaw } from "@/lib/legal-reference/state-law-review";

const now = Date.UTC(2026, 11, 16);
const page = (text: string) => [{ page: 2, text }];

describe("state-law review", () => {
  it("uses different late-fee timing rules for the same clause", () => {
    const pages = page("Landlord will charge a late fee after 3 full days after rent is due.");
    expect(scanStateLaw("TX", pages, now)).toEqual([]);
    expect(scanStateLaw("WA", pages, now)).toMatchObject([{ ruleId: "wa-late-fee-time", outcome: "potential_mismatch" }]);
  });

  it("flags an explicit New York dollar cap without treating a waived fee as charged", () => {
    const pages = page("The late fee is $75.");
    expect(scanStateLaw("NY", pages, now)).toContainEqual(expect.objectContaining({
      ruleId: "ny-late-fee-cap", outcome: "potential_mismatch",
    }));
    expect(scanStateLaw("NY", page("No late fee is charged on the due date."), now)
      .every(({ outcome }) => outcome !== "potential_mismatch")).toBe(true);
  });

  it("checks New Mexico's five-percent late-fee cap and asks about Tennessee's county coverage", () => {
    const pages = page("The late fee is 8% of monthly rent.");
    expect(scanStateLaw("NM", pages, now)).toContainEqual(expect.objectContaining({
      ruleId: "nm-late-fee-cap", outcome: "potential_mismatch",
    }));
    expect(scanStateLaw("TN", pages, now)).toContainEqual(expect.objectContaining({
      ruleId: "tn-covered-late-fee", outcome: "question_to_verify",
    }));
  });

  it("distinguishes an applicable deposit deadline from one with a missing condition", () => {
    const lease = "Terms. The security deposit will be returned within 45 calendar days after the tenant vacates and the tenant surrenders the premises.";
    const [california] = scanStateLaw("CA", page(lease), now);
    const [texas] = scanStateLaw("TX", page(lease), now);
    expect(california).toMatchObject({ outcome: "potential_mismatch", page: 2 });
    expect(texas).toMatchObject({ outcome: "question_to_verify", page: 2 });
    for (const finding of [california, texas]) {
      expect(lease.slice(finding!.startIndex, finding!.endIndex)).toBe(finding!.excerpt);
      expect(finding!.sources.every(({ url }) => url.startsWith("https://"))).toBe(true);
    }
    const withAddress = lease.replace("the premises.", "the premises and provides a written forwarding address.");
    expect(scanStateLaw("TX", page(withAddress), now)[0]?.outcome).toBe("potential_mismatch");
  });

  it("uses a question for a documented scope limit and for entry exceptions", () => {
    const pages = page("The landlord may enter for routine inspections with 12 hours written notice.");
    expect(scanStateLaw("AZ", pages, now)[0]?.outcome).toBe("potential_mismatch");
    expect(scanStateLaw("TX", pages, now)[0]?.outcome).toBe("question_to_verify");
    const showings = page("The landlord may enter for routine inspections and showings with 24 hours written notice.");
    expect(scanStateLaw("WA", showings, now)[0]?.outcome).toBe("question_to_verify");
    const emergency = page("The landlord may enter without notice in an emergency.");
    expect(scanStateLaw("AZ", emergency, now)[0]?.outcome).toBe("question_to_verify");
  });

  it("keeps Kentucky's local-adoption limits distinct from Oregon's statewide comparisons", () => {
    const pages = page("Landlord may shut off electricity to evict the tenant.");
    expect(scanStateLaw("OR", pages, now)[0]).toMatchObject({
      ruleId: "or-utility-shutoff", outcome: "potential_mismatch",
    });
    expect(scanStateLaw("KY", pages, now)[0]).toMatchObject({
      ruleId: "ky-shutoff-local-adoption", outcome: "question_to_verify",
    });
    expect(getStateLawCoverage("KY", now).find(({ topic }) => topic === "utility_shutoffs")?.status).toBe("scope_limited");
  });

  it("removes expired source findings and keeps unavailable topics explicit", () => {
    const later = Date.UTC(2027, 6, 1);
    const pages = page("Landlord will charge a late fee after 1 full day after rent is due.");
    expect(scanStateLaw("WA", pages, later)).toEqual([]);
    expect(getStateLawCoverage("WA", later).every(({ status }) => status === "unavailable")).toBe(true);
    expect(stateLawLaunchGaps(STATE_OPTIONS.map(({ code }) => code), STATE_LAW_RECORDS, later).missingTopics).toHaveLength(300);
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
