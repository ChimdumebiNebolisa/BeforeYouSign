import { readFileSync } from "node:fs";
import { expect, it } from "vitest";

import { runDeterministicAnalysis } from "@/lib/analysis/pipeline/deterministic";
import { buildRuleOnlyFallbackReport } from "@/lib/analysis/fallback-report";
import { parseBeforeYouSignReportJson } from "@/lib/analysis/schema";
import { createEvidenceRegistry } from "@/lib/evidence/registry";
import { normalizeLeasePageText } from "@/lib/pdf/normalize";

function analyze(text: string) {
  const pages = [{ page: 1, text: normalizeLeasePageText(text) }];
  const { ruleBasedFindings, deterministicRisk } = runDeterministicAnalysis(pages);
  const evidenceRegistry = createEvidenceRegistry("test-document", pages);
  const report = buildRuleOnlyFallbackReport({
    documentId: "test-document", pages, ruleBasedFindings, deterministicRisk, evidenceRegistry,
  });
  const parsed = parseBeforeYouSignReportJson(report);
  expect(parsed).toEqual(report);
  for (const row of [...report.moneyAndFees, ...report.deadlinesAndNotice]) {
    expect(row.evidence?.length, row.label).toBeGreaterThan(0);
    for (const ref of row.evidence ?? []) {
      expect(ref.supportStatus).toBe("grounded");
      expect(evidenceRegistry.byId.get(ref.evidenceId!)).toMatchObject({
        page: ref.page, text: ref.quote, startIndex: ref.startIndex, endIndex: ref.endIndex,
      });
      expect(pages[0].text.slice(ref.startIndex, ref.endIndex)).toBe(ref.quote);
    }
  }
  return report;
}

it.each([
  "Parking is $80 per month.",
  "Weekly rent is $425.",
  "Rent is $425 per week.",
  "Rent increases by $80 next year.",
  "Rent is not to exceed $1,500.",
  "The security deposit of $500 is waived.",
  "The security deposit of one month's rent is waived.",
  "A pet security deposit of one month's rent applies.",
  "No security deposit of 150% of monthly rent is required.",
  "No security deposit is required, but a pet fee of $250 is due.",
  "A pet deposit of $300 applies.",
])("rejects unrelated amounts as base rent or deposit in %s", (text) => {
  const labels = analyze(text).moneyAndFees.map(row => row.label);
  expect(labels).not.toContain("Monthly rent");
  expect(labels).not.toContain("Security deposit");
});

it("keeps a waived deposit separate from the monthly amount", () => {
  const { moneyAndFees } = analyze("The security deposit is waived and monthly rent is $1,600.");
  expect(moneyAndFees).toMatchObject([{ label: "Monthly rent", value: "$1,600", timing: "recurring" }]);
});

it.each(["Pet rent", "Monthly pet rent", "Parking rent", "No rent"])("does not use %s as base rent due", (subject) => {
  expect(analyze(subject + " is due on the 5th of each month.").deadlinesAndNotice).toEqual([]);
});

it("ignores negated fees while preserving the due date for base rent", () => {
  const report = analyze("No administrative fees may apply. The monthly base rent is due on the 1st of each month.");
  expect(report.moneyAndFees).toEqual([]);
  expect(report.deadlinesAndNotice).toMatchObject([{ label: "Rent due", value: "1st of each month" }]);
});

it("associates the first amount with its deposit before a different charge", () => {
  const { moneyAndFees } = analyze("Security deposit is $1,000 and monthly rent is $1,600.");
  expect(moneyAndFees).toMatchObject([
    { label: "Monthly rent", value: "$1,600" },
    { label: "Security deposit", value: "$1,000" },
  ]);
  expect(moneyAndFees[1].evidence?.[0].quote).toBe("Security deposit is $1,000");
});

it.each(["150% of monthly rent", "150% of current monthly rent", "three weeks' rent", "one month's rent"])(
  "keeps the deposit formula %s alongside a competing dollar amount with both sources", (formula) => {
    const { moneyAndFees } = analyze("Security deposit is " + formula + ". Security deposit is $500.");
    expect(moneyAndFees).toMatchObject([{ label: "Security deposit", value: "Multiple amounts. Check the lease." }]);
    expect(moneyAndFees[0].evidence).toHaveLength(2);
  },
);

it("preserves conflicting amounts and both citations without assuming which one applies", () => {
  const { moneyAndFees } = analyze("Monthly rent is $900. Monthly rent is $950.");
  expect(moneyAndFees).toMatchObject([{ label: "Monthly rent", value: "Multiple amounts. Check the lease." }]);
  expect(moneyAndFees[0].evidence).toHaveLength(2);
});

it("keeps the deposit formula without estimating its amount", () => {
  const { moneyAndFees } = analyze("Security deposit is 150% of the monthly rent and is due before move-in.");
  expect(moneyAndFees).toMatchObject([{ label: "Security deposit", value: "150% of the monthly rent" }]);
});

it("keeps separate charges in a single sentence, even when their amounts match", () => {
  const { moneyAndFees } = analyze("A parking fee of $25 per month and a pet fee of $25 per month apply.");
  expect(moneyAndFees.map(row => row.label).sort()).toEqual(["Parking fee", "Pet fee"]);
});

it("includes exact dates, due day, and open-ended charges from the standard sample", () => {
  const report = analyze(readFileSync("public/sample-leases/standard.txt", "utf8"));
  expect(report.deadlinesAndNotice).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: "Rent due", value: "1st day of each month" }),
    expect.objectContaining({ label: "Lease start", value: "August 1, 2026" }),
    expect.objectContaining({ label: "Lease end", value: "July 31, 2027" }),
  ]));
  expect(report.moneyAndFees).toContainEqual(expect.objectContaining({
    label: "Administrative fee", value: "Amount not specified",
  }));
  expect(report.moneyAndFees).toContainEqual(expect.objectContaining({
    label: "Daily late charge", value: "$15", timing: "conditional",
  }));
});

it("does not confuse a payment deadline or an effective date with the lease term", () => {
  const report = analyze("Signed on May 1, 2026. Late fee due by the 5th. Deposit due the 3rd.");
  expect(report.deadlinesAndNotice).toEqual([]);
});

it("keeps wrapped amounts, calendar dates, and the daily late charge cap in the fictional PDF", () => {
  const report = analyze([
    "The lease term shall begin at 12:00 p.m. on May 1, 2026, and shall end at 11:59 p.m. on April 30,",
    "2027, unless earlier terminated in accordance with this Agreement.",
    "Tenant shall pay monthly base rent in the amount of One Thousand Six Hundred Twenty-Five",
    "Dollars ($1,625.00).",
    "Rent is due in advance on the first (1st) calendar day of each month without demand.",
    "Tenant shall pay a security deposit in the amount of One",
    "Thousand Eight Hundred Dollars ($1,800.00).",
    "Landlord may enter with twenty-four (24) hours' notice for repairs.",
    "Tenant shall owe a late fee of $85.00, plus an additional $10.00 for each day thereafter that rent remains unpaid, not to exceed $185.00 total for that month's delinquency.",
  ].join("\n"));
  expect(report.moneyAndFees).toMatchObject([
    { label: "Monthly rent", value: "$1,625.00" },
    { label: "Security deposit", value: "$1,800.00" },
    { label: "Late fee", value: expect.stringMatching(/\$85\.00.*\$10\.00.*\$185\.00/) },
  ]);
  expect(report.deadlinesAndNotice).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: "Rent due", value: "first (1st) calendar day of each month" }),
    expect.objectContaining({ label: "Lease start", value: "May 1, 2026" }),
    expect.objectContaining({ label: "Lease end", value: "April 30, 2027" }),
    expect.objectContaining({ value: "twenty-four (24) hours" }),
  ]));
});

it("keeps distinct charges, limits and conditions beyond the fourth fee without duplicates", () => {
  const report = analyze(readFileSync("public/sample-leases/fee-heavy.txt", "utf8"));
  const { moneyAndFees } = report;
  for (const amount of ["$500", "$250", "$45"]) {
    expect(moneyAndFees.filter(row => row.value === amount)).toHaveLength(1);
  }
  expect(moneyAndFees).toEqual(expect.arrayContaining([
    expect.objectContaining({ label: "Marketing fee", timing: "conditional" }),
    expect.objectContaining({ label: "Late fee", value: "10% of the monthly rent, plus $25 for each additional day" }),
    expect.objectContaining({ label: "Administrative fee", value: "$250", timing: "one-time" }),
    expect.objectContaining({ label: "Pet fee", timing: "conditional", condition: expect.stringContaining("per approved pet") }),
    expect.objectContaining({ label: "Cleaning fee", value: "up to $350", timing: "conditional" }),
    expect.objectContaining({ label: "Utility billing fee", timing: "recurring" }),
  ]));
  expect(report.potentialRedFlags.map(flag => flag.title)).not.toContain("Open-ended fee terms need review");
});
