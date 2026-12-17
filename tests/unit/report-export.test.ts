import { describe, expect, it } from "vitest";

import { buildChecklistMarkdown } from "@/lib/checklist-export";
import { buildReportMarkdown } from "@/lib/report-export";
import type { BeforeYouSignReport } from "@/lib/analysis/schema";
import type { TexasRenterFinding } from "@/lib/legal-reference/texas-renter-scan";

function texasFinding(overrides: Partial<TexasRenterFinding> & Pick<TexasRenterFinding, "id" | "topic">): TexasRenterFinding {
  return {
    topicLabel: "Topic",
    page: 1,
    leaseQuote: "Sample lease language.",
    explanation: "Educational context only.",
    questionToAsk: "What does this clause mean?",
    contextAvailable: true,
    ...overrides,
  };
}

const minimalReport: BeforeYouSignReport = {
  summary: "Sample lease with rent and deposit terms.",
  whatYoureAgreeingTo: ["Pay monthly rent"],
  riskLevel: "medium",
  riskReason: "Late fee language may increase cost.",
      moneyAndFees: [
        {
          label: "Monthly rent",
          value: "$1,450",
          evidence: [
            {
              page: 1,
              quote: "Monthly rent is $1,450",
              evidenceId: "ev-test-1",
              startIndex: 0,
              endIndex: 22,
              supportStatus: "grounded",
            },
          ],
        },
      ],
  deadlinesAndNotice: [],
  responsibilities: ["Replace HVAC filters"],
  potentialRedFlags: [],
  questionsToAsk: ["When is rent due?"],
  nextSteps: ["Review payment method"],
  missingOrUnclear: [],
  disclaimer: "Educational information only. Not legal advice.",
};

describe("buildReportMarkdown", () => {
  it("exports reviewed clauses with questions, exact sources and coverage gaps", () => {
    const ref = minimalReport.moneyAndFees[0]!.evidence![0]!;
    const clause = { title: "Monthly payment", priority: "high" as const, meaning: "Pay rent.",
      impact: "Budget for rent.", question: "Which payment methods?", evidence: [{ ...ref, section: "2" }, ref] };
    const report = { ...minimalReport, review: {
      total: 2, reviewed: 1, incompletePages: [2], clauses: [clause, { ...clause, question: "" }],
    } };
    const md = buildReportMarkdown({ report, texasRenterFindings: [], mode: "ai_partial" });
    expect(md).toContain("Page 1 · Section 2");
    expect(md).toContain("Which payment methods?");
    expect(md).toContain("Review gaps on pages 2");
    report.review.incompletePages = [];
    expect(buildReportMarkdown({ report, texasRenterFindings: [] })).not.toContain("Review gaps");
  });
  it("includes disclaimer, mode, and summary sections", () => {
    const md = buildReportMarkdown({
      report: minimalReport,
      texasRenterFindings: [],
      fileName: "sample-lease.txt",
      mode: "rules_only",
      deterministicRiskBand: "medium",
      deterministicRiskReasons: ["Late fee detected"],
    });

    expect(md).toContain("Educational information only");
    expect(md).toContain("Rule-based only");
    expect(md).toContain("## Summary");
    expect(md).toContain("sample-lease.txt");
    expect(md).toContain("ev-test-1");
    expect(md).toContain("Late fee detected");
  });

  it("keeps complete AI excerpts literal and limits the checklist to rule-based material", () => {
    const longQuote = "Read this clause:\n```\n<img src=https://example.invalid/pixel>\n\nThe landlord is responsible unless the tenant caused damage.";
    const aiEvidence = [
      { page: 1, quote: longQuote, evidenceId: "ev-ai-1", startIndex: 0, endIndex: longQuote.length, supportStatus: "grounded" as const },
      { page: 2, quote: "Another excerpt.", evidenceId: "ev-ai-2", startIndex: 0, endIndex: 16, supportStatus: "grounded" as const },
      { page: 3, quote: "Unsupported excerpt.", evidenceId: "ev-unsupported", supportStatus: "unsupported" as const },
    ];
    const input = { report: minimalReport, texasRenterFindings: [], aiEvidence };
    const report = buildReportMarkdown(input);
    expect(report).toContain("````\n" + longQuote + "\n````");
    expect(report).toContain("```\nAnother excerpt.\n```");
    expect(report).not.toContain("Unsupported excerpt.");
    expect(buildChecklistMarkdown(input)).not.toContain("AI-selected lease excerpts");
  });

  it("carries source freshness into both Markdown files", () => {
    const input = {
      report: minimalReport,
      texasRenterFindings: [texasFinding({
        id: "tx-1", topic: "repairs", sourceReviewedAt: "2026-06-10",
        sourceFreshnessWarning: "This source may need to be checked for updates.",
      })],
    };
    for (const markdown of [buildReportMarkdown(input), buildChecklistMarkdown(input)]) {
      expect(markdown).toContain("Source last reviewed: 2026-06-10");
      expect(markdown).toContain("This source may need to be checked for updates.");
    }
  });

  it("labels rule-based mode correctly", () => {
    const md = buildReportMarkdown({
      report: minimalReport,
      texasRenterFindings: [],
      mode: "rules_only",
    });
    expect(md).toContain("Rule-based only");
  });

  it("includes Texas renter findings and omits empty evidence from export", () => {
    const md = buildReportMarkdown({
      report: {
        ...minimalReport,
        moneyAndFees: [
          {
            label: "Fee",
            value: "$10",
            evidence: [{ page: 1, quote: "ungrounded", supportStatus: "unknown" }],
          },
        ],
      },
      texasRenterFindings: [
        texasFinding({
          id: "tx-1",
          topic: "securityDeposit",
          topicLabel: "Security deposits",
          questionToAsk: "Is the deposit refundable?",
          page: 2,
          leaseQuote: "Deposit *shall* be returned [within 30 days].",
          sourceUrl: "https://example.com",
          sourceTitle: "Example [source]",
        }),
      ],
    });
    expect(md).toContain("Security deposits");
    expect(md).toContain("Example \\[source\\]");
    expect(md).toContain("Deposit \\*shall\\* be returned \\[within 30 days\\]");
    expect(md).not.toContain("ungrounded");
  });

  it("exports optional sections, grounded evidence, and empty placeholders", () => {
    const md = buildReportMarkdown({
      report: {
        ...minimalReport,
        deadlinesAndNotice: [
          {
            label: "Notice period",
            value: "30 days",
            evidence: [
              {
                page: 1,
                quote: "Thirty days written notice required",
                evidenceId: "ev-deadline",
                startIndex: 0,
                endIndex: 33,
                supportStatus: "grounded",
              },
            ],
          },
        ],
        potentialRedFlags: [
          {
            id: "flag-renewal",
            category: "renewal",
            title: "Automatic renewal",
            severity: "moderate",
            provenance: "deterministic",
            explanation: "Lease renews unless you opt out.",
            whyItMatters: "You may stay longer than planned.",
            evidence: [
              {
                page: 1,
                quote: "Lease automatically renews",
                evidenceId: "ev-flag",
                startIndex: 0,
                endIndex: 24,
                supportStatus: "grounded",
              },
            ],
          },
        ],
        missingOrUnclear: [],
      },
      texasRenterFindings: [
        texasFinding({
          id: "tx-2",
          topic: "repairs",
          topicLabel: "Repairs",
          questionToAsk: "Who handles emergency repairs?",
          leaseQuote: "Landlord shall maintain premises.",
          sourceUrl: "https://example.org/texas",
        }),
      ],
      mode: "rules_only",
    });

    expect(md).toContain("Rule-based only");
    expect(md).toContain("ev-deadline");
    expect(md).toContain("Automatic renewal");
    expect(md).toContain("Moderate attention");
    expect(md).not.toContain("(moderate)");
    expect(md).toContain("Origin: Pattern scan");
    expect(md).toContain("Why it matters:");
    expect(md).toContain("https://example.org/texas");
    expect(md).toContain("None listed in this report.");
    expect(md).not.toContain("undefined");
  });

  it("lists missing or unclear items when present", () => {
    const md = buildReportMarkdown({
      report: {
        ...minimalReport,
        missingOrUnclear: ["Pet policy not specified"],
      },
      texasRenterFindings: [],
    });
    expect(md).toContain("Pet policy not specified");
  });

  it("handles optional export fields without leaking undefined values", () => {
    const md = buildReportMarkdown({
      report: {
        ...minimalReport,
        summary: null as unknown as string,
        potentialRedFlags: [
          {
            id: "flag-optional",
            category: "fees",
            title: "Fee language",
            severity: "minor",
            explanation: "",
            whyItMatters: "",
            evidence: [
              { page: 1, quote: "Fee language appears here.", supportStatus: "grounded" },
            ],
          },
        ],
      },
      deterministicRiskBand: "low",
      texasRenterFindings: [
        texasFinding({ id: "tx-optional", topic: "lateFees", sourceUrl: undefined }),
      ],
    });

    expect(md).not.toContain("undefined");
    expect(md).toContain("Pattern scan hint: Lower attention");
  });

  it("labels non-Texas exports as general-only review", () => {
    const md = buildReportMarkdown({
      report: minimalReport,
      texasRenterFindings: [],
      stateCode: "CA",
      stateGuidance: "general_only",
    });

    expect(md).toContain("## State-specific guidance");
    expect(md).toContain("not currently available for California");
    expect(md).not.toContain("Texas renter check");
  });
});

describe("buildChecklistMarkdown", () => {
  it("exports red-flag provenance", () => {
    const md = buildChecklistMarkdown({
      report: {
        ...minimalReport,
        potentialRedFlags: [
          {
            id: "flag-fee",
            category: "fees",
            title: "Late fee",
            severity: "moderate",
            provenance: "deterministic",
            explanation: "A late fee appears in the lease.",
            whyItMatters: "It may add cost.",
            evidence: [],
          },
        ],
      },
      texasRenterFindings: [],
    });

    expect(md).toContain("Origin: Pattern scan");
  });
});
