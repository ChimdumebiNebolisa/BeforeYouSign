import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { createRuleOnlyAnalyzer } from "@/lib/analysis/pipeline/rule-only-analyzer";
import { runAnalysisPipeline } from "@/lib/analysis/pipeline/run-analysis";
import { buildChecklistMarkdown } from "@/lib/checklist-export";
import { buildReportMarkdown } from "@/lib/report-export";

async function review(leaseText: string) {
  const { response } = await runAnalysisPipeline({
    request: new Request("http://localhost/api/analyze", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ stateCode: "TX", leaseText }),
    }),
    extractPdfTextPages: async () => { throw new Error("Expected pasted text"); },
    analyzer: createRuleOnlyAnalyzer(),
  });
  if (!response.ok || !response.report) throw new Error("Expected a report");
  return { ...response, report: response.report };
}

it("keeps each charge from the extra-charges sample once in the report and downloads", async () => {
  const result = await review(readFileSync("public/sample-leases/fee-heavy.txt", "utf8"));
  const fees = result.report.moneyAndFees.slice(2);
  expect(fees).toHaveLength(8);
  expect(result.feeSnippets).toHaveLength(8);
  expect(fees.map((row) => row.value)).toEqual(expect.arrayContaining([
    "$250", "$35 per month", "$75 per month", "$12 per month", "$45", "up to $350", "$500",
  ]));
  expect(fees.find((row) => row.label === "Late fee")?.value).toMatch(/10%.*\$25.*day/);
  expect(result.report.potentialRedFlags.map((flag) => flag.title).join(" ")).not.toContain("Open-ended");
  for (const build of [buildReportMarkdown, buildChecklistMarkdown]) {
    const markdown = build(result);
    for (const fee of fees) expect(markdown.split("**" + fee.label + ":** " + fee.value)).toHaveLength(2);
    expect(markdown).toContain("**Utility billing fee:** $12 per month");
  }
});

it("keeps adjacent amounts with their fee and excludes explicitly waived payments", async () => {
  const { report } = await review([
    "Tenant must pay a $25 application fee and a $50 cleaning fee.",
    "A late fee of $75 and a returned check fee of $35 apply.",
    "No pet fee of $50 is required. Security deposit of $1,500 is waived.",
  ].join(" "));
  const rows = report.moneyAndFees.map(({ label, value }) => [label, value]);
  expect(rows).toHaveLength(4);
  expect(rows).toEqual(expect.arrayContaining([
    ["Application fee", "$25"], ["Cleaning fee", "$50"],
    ["Late fee", "$75"], ["Returned payment fee", "$35"],
  ]));
});

it("separates ordinary rent, holdover rent, waived deposits and termination costs", async () => {
  const result = await review([
    "Base rent is $1,400. Holdover rent is $2,100 per month.",
    "Tenant is not required to pay a security deposit of $500.",
    "Early termination fee equals two months of base rent.",
  ].join(" "));
  const rows = result.report.moneyAndFees.map(({ label, value }) => [label, value]);
  expect(rows).toHaveLength(3);
  expect(rows).toEqual(expect.arrayContaining([
    ["Monthly rent", "$1,400"], ["Early termination fee", "two months of base rent"],
    ["Holdover rent", "$2,100 per month"],
  ]));
});

it.each(["one full calendar month", "one (1) calendar month", "2 months"])(
  "preserves a move-out period of %s and its citation", async (window) => {
    const result = await review("Tenant must provide written notice at least " + window + " before vacating.");
    expect(result.report.whatYoureAgreeingTo).toContain("Move-out notice: " + window);
    expect(result.report.deadlinesAndNotice[0].evidence?.[0].quote).toContain(window);
    for (const build of [buildReportMarkdown, buildChecklistMarkdown]) {
      expect(build(result)).toContain("**Move-out notice:** " + window);
    }
  },
);

it("separates move-out and entry windows in the same sentence", async () => {
  const { report } = await review(
    "Tenant must provide 30 days' notice before vacating and landlord must provide 24 hours' notice before entry.",
  );
  expect(report.deadlinesAndNotice.map(({ label, value }) => [label, value])).toEqual([
    ["Move-out notice", "30 days"], ["Entry notice", "24 hours"],
  ]);
  expect(report.deadlinesAndNotice[0].evidence?.[0].quote).not.toContain("24 hours");
  expect(report.potentialRedFlags.map((flag) => flag.title)).not.toContain("Renewal terms may limit flexibility");
});

it("recognizes automatic renewal without a repeated lease noun", async () => {
  const result = await review("The lease automatically renews unless the tenant provides 60 days' notice.");
  expect(result.deterministicRiskReasons).toContain("This lease may renew automatically unless notice is given.");
  expect(result.report.missingOrUnclear).not.toContain("Renewal terms were not clearly stated.");
  const negative = await review("The lease does not automatically renew.");
  expect(negative.deterministicRiskReasons).toEqual([]);
});

it("distinguishes a landlord repair duty and assigned utilities from unclear tenant duties", async () => {
  const result = await review(readFileSync("public/sample-leases/standard.txt", "utf8"));
  expect(result.deterministicRiskReasons).not.toContain("Maintenance language may assign major repairs to the tenant.");
  expect(result.deterministicRiskReasons).not.toContain("Utility responsibilities are not clearly split.");
  expect(result.report.whatYoureAgreeingTo).toContain("Move-out notice: 60 days");
});

it("resolves every registered span even when a Texas citation starts at the same offset", async () => {
  const result = await review("Security deposit of $850 will be returned within 30 days of move-out.");
  const rows = [...result.report.moneyAndFees, ...result.report.potentialRedFlags];
  for (const row of rows) {
    for (const ref of row.evidence ?? []) {
      expect(result.evidenceIndex?.[ref.evidenceId!]).toMatchObject({
        quote: ref.quote, startIndex: ref.startIndex, endIndex: ref.endIndex, page: ref.page,
      });
    }
  }
});

it("keeps exact source spans for long Texas clauses, including text after a line break", async () => {
  const result = await review(readFileSync("public/sample-leases/standard.txt", "utf8"));
  expect(result.texasRenterFindings.length).toBeGreaterThan(0);
  for (const finding of result.texasRenterFindings) {
    expect(result.evidenceIndex?.[finding.evidenceId!]?.quote).toBe(finding.leaseQuote);
    expect(result.extractedPages[0].text.slice(finding.startIndex, finding.endIndex)).toBe(finding.leaseQuote);
  }
});
