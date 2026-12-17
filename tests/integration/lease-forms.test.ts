import { describe, expect, it } from "vitest";

import { runDeterministicAnalysis } from "@/lib/analysis/pipeline/deterministic";
import { buildRuleOnlyAnalysisResult } from "@/lib/analysis/pipeline/rule-only-analyzer";
import { buildLeaseEvidenceRequest } from "@/lib/analysis/openai-report";
import { createEvidenceRegistry } from "@/lib/evidence/registry";

function review(...texts: string[]) {
  const pages = texts.map((text, index) => ({ page: index + 1, text }));
  const deterministic = runDeterministicAnalysis(pages, "PA");
  return buildRuleOnlyAnalysisResult({
    document: {
      documentId: "forms", pages,
      extraction: {
        method: "embedded_text", pageCount: pages.length, totalChars: texts.join("").length,
        quality: 1, coverageStatus: "complete",
      },
    },
    deterministic,
  }).report!;
}

describe("multi-page residential forms", () => {
  it("keeps a capped late fee and a daily charge out of the blank rent field", () => {
    const terms = "If we have not received rent, we may charge a late fee, not to exceed $8 for this period. " +
      "We may also charge a fee of $2 per day while the rent remains unpaid.";
    const report = review("Monthly rent: $________", terms);
    expect(report.moneyAndFees).toMatchObject([
      { label: "Late fee", value: "not to exceed $8" },
      { label: "Late fee", value: "$2 per day" },
    ]);
    expect(review(terms, "Monthly rent is $950.").moneyAndFees[0]).toMatchObject({
      label: "Monthly rent", value: "$950",
    });
  });

  it("retains distinct notices across pages and omits standalone renewal headings", () => {
    const report = review(
      "Renewal of Agreement\nThe contract is automatically renewed for successive terms.",
      "Give 30 days’ advance written notice of an increase in the tenant’s rent.",
      "Send written notice of the proposed rules at least 30 days before enforcement.",
      "Tenant gives 30 days’ written notice before moving from the unit.",
      "The tenant must receive the notice at least 60 days before the effective date of the change.",
      "Give notice at least 30 days before the proposed change will begin.",
    );
    expect(report.deadlinesAndNotice.map(({ label, value }) => [label, value])).toEqual(expect.arrayContaining([
      ["Rent increase notice", "30 days"], ["Move-out notice", "30 days"],
      ["Notice requirement", "60 days"],
    ]));
    expect(report.deadlinesAndNotice.filter(({ label }) => label === "Renewal Terms")).toHaveLength(1);
    expect(report.deadlinesAndNotice.filter(({ value }) => value === "30 days")).toHaveLength(4);
    expect(report.potentialRedFlags.find(({ category }) => category === "notice")?.title).not.toMatch(/renewal/i);
  });

  it("differentiates a notice to vacate from a tenant move-out deadline", () => {
    const report = review("The owner must deliver a notice to vacate at least 90 days before the effective date.");
    expect(report.deadlinesAndNotice).toMatchObject([{ label: "Notice to vacate", value: "90 days" }]);
  });

  it("distinguishes regular entry from shorter showing notice", () => {
    const report = review("Give two-day notice of intent to enter the apartment. " +
      "Give one day's notice of intent to enter to show the dwelling to prospective buyers.");
    expect(report.deadlinesAndNotice).toMatchObject([
      { label: "Entry notice", value: "two-day" },
      { label: "Showing notice", value: "one day" },
    ]);
    expect(report.potentialRedFlags[0]).toMatchObject({ category: "entry", evidence: [{ page: 1 }] });
  });

  it("does not report confidentiality requirements or table headings as upkeep or utility duties", () => {
    const report = review("The landlord shall maintain in strict confidence all records.\nUtilities and appliances");
    expect(report.potentialRedFlags).toEqual([]);
  });

  it("prioritizes concrete costs and later deadlines without losing exact source spans", () => {
    const pages = Array.from({ length: 21 }, (_, i) => ({ page: i + 1, text: "General provision number " + i + "." }));
    pages[5].text = "Page 6 of 21 form HUD-100\nLate fee: $8.";
    pages[18].text = "Give written notice at least 60 days before any change.";
    const registry = createEvidenceRegistry("forms", pages);
    const catalog = registry.chunks.map(({ id, page, text }) => ({ id, page, text }));
    const request = buildLeaseEvidenceRequest(catalog);
    const entries = JSON.parse(request.input.split("EVIDENCE_CATALOG:\n")[1]!) as typeof catalog;
    expect(entries).toHaveLength(pages.length);
    expect(entries.slice(0, 2).map(({ page }) => page)).toEqual([6, 19]);
    expect(request.input.split("EVIDENCE_CATALOG:")[0]).toContain(JSON.stringify(entries.slice(0, 2).map(({ id }) => id)));
    expect(entries[0]?.text).toBe("Late fee: $8.");
    for (const entry of entries) {
      const chunk = registry.byId.get(entry.id)!;
      expect(pages[entry.page - 1]!.text.slice(chunk.startIndex, chunk.endIndex)).toBe(entry.text);
    }
  });
});
