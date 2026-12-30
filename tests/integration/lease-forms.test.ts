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
  it("keeps visits and landlord termination out of renewal deadlines", () => {
    const report = review(
      "Landlord may enter with 24 hours' notice for maintenance, inspections, or showing the unit after notice of non-renewal.",
      "Landlord notice to terminate month-to-month tenancy: Landlord will provide no less than 30 days where permitted.",
    );
    expect(report.deadlinesAndNotice).toEqual(expect.arrayContaining([
      expect.objectContaining({ label: "Entry notice", value: "24 hours" }),
      expect.objectContaining({ label: "Termination notice", value: "30 days" }),
    ]));
    expect(report.deadlinesAndNotice.some(row => row.label === "Renewal notice")).toBe(false);
  });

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

  it("includes concrete costs and later deadlines in source order without losing exact source spans", () => {
    const pages = Array.from({ length: 21 }, (_, i) => ({ page: i + 1, text: "General provision number " + i + "." }));
    pages[5].text = "Page 6 of 21 form HUD-100\nLate fee: $8.";
    pages[18].text = "Give written notice at least 60 days before any change.";
    const registry = createEvidenceRegistry("forms", pages);
    const catalog = registry.chunks.map(({ id, page, text }) => ({ id, page, text }));
    const request = buildLeaseEvidenceRequest(catalog, { targets: [6, 19] });
    const entries = JSON.parse(request.input.split("original text]:\n")[1]!);
    expect(entries).toEqual(catalog.map((e, i) => [i + 1, e.page, e.text]));
    expect(catalog[5]?.text).toBe("Late fee: $8.");
    for (const entry of catalog) {
      const chunk = registry.byId.get(entry.id)!;
      expect(pages[entry.page - 1]!.text.slice(chunk.startIndex, chunk.endIndex)).toBe(entry.text);
    }
  });
});
