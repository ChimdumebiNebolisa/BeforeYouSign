import { readFileSync } from "node:fs";
import path from "node:path";

import { describe, expect, it } from "vitest";

import {
  buildRuleBasedFindings,
  findDepositSnippets,
  findFeeSnippets,
  findMaintenanceSnippets,
  findNoticeSnippets,
  findRenewalSnippets,
  findRentSnippets,
  findUnclearLeasePhrases,
  findUtilitiesSnippets,
} from "@/lib/analysis/rules";
import { normalizeLeasePageText } from "@/lib/pdf/normalize";

const standardLease = normalizeLeasePageText(
  readFileSync(path.join(process.cwd(), "public/sample-leases/standard.txt"), "utf8"),
);
const standardPages = [{ page: 1, text: standardLease }];

describe("findRentSnippets", () => {
  it("finds monthly rent in standard lease", () => {
    const hits = findRentSnippets(standardPages);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /\$1,425/.test(h.quote))).toBe(true);
  });

  it("returns empty for unrelated text", () => {
    expect(findRentSnippets([{ page: 1, text: "No money mentioned here." }])).toEqual([]);
  });

  it("does not classify a recurring fee as base rent", () => {
    expect(
      findRentSnippets([{ page: 1, text: "Parking fee is $50 per month." }]),
    ).toEqual([]);
  });

  it("does not capture a semicolon-separated late fee as rent", () => {
    const pages = [
      {
        page: 1,
        text: "Rent is due on the first day of each month; a $75 late fee applies after the fifth.",
      },
    ];

    expect(findRentSnippets(pages)).toEqual([]);
  });

  it("does not mistake a one-time rent credit for the recurring rent amount", () => {
    expect(
      findRentSnippets([
        {
          page: 1,
          text: "A one-time rent credit of $500 will be applied to the first month's balance.",
        },
      ]),
    ).toEqual([]);
  });

  it("uses the monthly installment instead of an explicitly annual rent rate", () => {
    expect(
      findRentSnippets([
        {
          page: 1,
          text: "The annual base rent is $24,000 per year, payable in monthly installments of $2,000.",
        },
        {
          page: 2,
          text: "Annual rent is $24,000 per year.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "monthly installments of $2,000",
      },
    ]);
  });

  it("finds base rent described as a monthly rental", () => {
    expect(
      findRentSnippets([
        {
          page: 1,
          text: "Tenant shall pay monthly rental of $1,650 upon commencement of the lease.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "monthly rental of $1,650",
      },
    ]);
  });
});

describe("findDepositSnippets", () => {
  it("finds security deposit in standard lease", () => {
    const hits = findDepositSnippets(standardPages);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /security deposit/i.test(h.quote))).toBe(true);
  });

  it("finds a deposit set as one month's rent", () => {
    const hits = findDepositSnippets([
      {
        page: 1,
        text: "The security deposit equals one month's rent and is due before move-in.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      page: 1,
      quote: "security deposit equals one month's rent and is due before move-in",
    });
  });

  it("finds a security-deposit return deadline when the amount is stated elsewhere", () => {
    const hits = findDepositSnippets([
      {
        page: 1,
        text: "After Tenant surrenders possession, Landlord shall return the security deposit within 30 days.",
      },
      {
        page: 2,
        text: "The security deposit will be refunded within 30 days after move-out.",
      },
    ]);

    expect(hits).toEqual([
      {
        page: 1,
        quote: "return the security deposit within 30 days",
      },
      {
        page: 2,
        quote: "security deposit will be refunded within 30 days",
      },
    ]);
  });

  it("finds a security deposit expressed as one and one-half months of rent", () => {
    expect(
      findDepositSnippets([
        {
          page: 1,
          text: "The security deposit is equal to one and one-half months' rent.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "security deposit is equal to one and one-half months' rent",
      },
    ]);
  });

  it("finds a security deposit expressed as one and a half months of rent", () => {
    expect(
      findDepositSnippets([
        {
          page: 1,
          text: "The security deposit is equal to one and a half months' rent.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "security deposit is equal to one and a half months' rent",
      },
    ]);
  });

  it("finds a security deposit expressed as a percentage of monthly rent", () => {
    expect(
      findDepositSnippets([
        {
          page: 1,
          text: "The security deposit is 150% of the monthly rent and is due before move-in.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "security deposit is 150% of the monthly rent and is due before move-in",
      },
    ]);
  });

  it("finds a security deposit expressed as two weeks' rent", () => {
    expect(
      findDepositSnippets([
        {
          page: 1,
          text: "The security deposit is equal to two (2) weeks' rent.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "security deposit is equal to two (2) weeks' rent",
      },
    ]);
  });

  it("finds a deposit deadline stated with a word number and parenthetical numeral", () => {
    const hits = findDepositSnippets([
      {
        page: 1,
        text: "The security deposit will be returned within thirty (30) days after Tenant surrenders possession.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("returned within thirty (30) days");
  });

  it("finds a deposit return deadline phrased as no later than", () => {
    const hits = findDepositSnippets([
      {
        page: 1,
        text: "Landlord shall refund the security deposit no later than thirty (30) days after Tenant surrenders possession.",
      },
    ]);

    expect(hits).toEqual([
      {
        page: 1,
        quote: "refund the security deposit no later than thirty (30) days",
      },
    ]);
  });

  it("finds a no-later-than deadline when the deposit is the grammatical subject", () => {
    expect(
      findDepositSnippets([
        {
          page: 1,
          text: "The security deposit will be returned no later than thirty (30) days after move-out.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "security deposit will be returned no later than thirty (30) days",
      },
    ]);
  });
});

describe("findFeeSnippets", () => {
  it("finds late fee in standard lease", () => {
    const hits = findFeeSnippets(standardPages);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /late fee/i.test(h.quote))).toBe(true);
  });

  it("treats recurring pet rent as a pet fee rather than base rent", () => {
    const pages = [
      {
        page: 1,
        text: "Pet rent of $35 per approved pet per month is due with the monthly rent.",
      },
    ];

    expect(findFeeSnippets(pages)).toHaveLength(1);
    expect(findFeeSnippets(pages)[0]).toMatchObject({
      page: 1,
      quote: "Pet rent of $35 per approved pet per month is due with the monthly rent",
    });
    expect(findRentSnippets(pages)).toEqual([]);
  });

  it("finds a required monthly amenity fee stated after its label", () => {
    const hits = findFeeSnippets([
      {
        page: 1,
        text: "Residents shall pay a mandatory amenity fee of $35 per month in addition to base rent.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("amenity fee of $35 per month");
  });

  it("finds a recurring service charge stated separately from base rent", () => {
    expect(
      findFeeSnippets([
        {
          page: 1,
          text: "A monthly service charge of $18 per month applies.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "monthly service charge of $18 per month",
      },
    ]);
  });

  it("finds a convenience fee when its dollar amount precedes the label", () => {
    expect(
      findFeeSnippets([
        {
          page: 1,
          text: "A $4.95 convenience fee applies to each credit-card rent payment.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "$4.95 convenience fee applies to each credit-card rent payment",
      },
    ]);
  });

  it("finds a rent penalty described as a charge on unpaid rent", () => {
    const hits = findFeeSnippets([
      {
        page: 1,
        text: "Unpaid rent will incur a charge equal to 10% of the monthly rent.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("charge equal to 10%");
  });

  it("finds a daily assessment for rent that remains unpaid", () => {
    const pages = [
      {
        page: 1,
        text: "An assessment of $10 per day applies while monthly rent remains unpaid after the fifth day.",
      },
    ];

    expect(findFeeSnippets(pages)).toEqual([
      {
        page: 1,
        quote: "assessment of $10 per day applies while monthly rent remains unpaid after the fifth day",
      },
    ]);
    expect(findRentSnippets(pages)).toEqual([]);
  });

  it("finds remaining rent accelerated after a tenant default", () => {
    const text = "If Tenant defaults under this Lease, Landlord may declare all rent for the remainder of the term immediately due and payable.";
    const hits = findFeeSnippets([{ page: 1, text }]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("all rent for the remainder of the term immediately due and payable");
    expect(
      findFeeSnippets([
        { page: 1, text: "Monthly rent remains due throughout the remainder of the lease term." },
      ]),
    ).toEqual([]);
  });

  it("does not treat an unrelated per-day penalty as a rent fee", () => {
    expect(
      findFeeSnippets([
        {
          page: 1,
          text: "A $10 per day penalty applies if the tenant returns the keys late.",
        },
      ]),
    ).toEqual([]);
  });

  it("finds an early-termination fee stated as a multiple of monthly rent", () => {
    const hits = findFeeSnippets([
      {
        page: 1,
        text: "Tenant may terminate early upon payment of an early termination fee equal to two months' rent.",
      },
    ]);

    expect(hits).toEqual([
      {
        page: 1,
        quote: "early termination fee equal to two months' rent",
      },
    ]);
  });

  it("finds a late-payment penalty when the clause does not call it a fee or late charge", () => {
    const hits = findFeeSnippets([
      {
        page: 1,
        text: "If Tenant's rental payment is not received within five calendar days after the due date, Tenant must pay a late payment penalty of $75.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("late payment penalty of $75");
  });

  it("finds a late-payment penalty when the amount precedes its label", () => {
    const hits = findFeeSnippets([
      {
        page: 1,
        text: "Tenant must pay a $75 late-payment penalty for a late rental payment.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("$75 late-payment penalty");
  });

  it("finds a late fee expressed as a written percentage with a parenthetical numeral", () => {
    const hits = findFeeSnippets([
      {
        page: 1,
        text: "Rent not received by the end of the grace period will incur a late fee equal to five (5) percent of the past-due rent.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toBe(
      "late fee equal to five (5) percent of the past-due rent",
    );
  });

  it("finds a renewal charge that is not labeled as a fee", () => {
    const hits = findFeeSnippets([
      {
        page: 1,
        text: "Tenant must pay a renewal charge of $200 if Tenant elects to renew.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("renewal charge of $200");
  });

  it("finds a renewal charge when the amount comes first", () => {
    const hits = findFeeSnippets([
      {
        page: 1,
        text: "Tenant owes $200 as a renewal charge if Tenant elects to renew.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("$200 as a renewal charge");
  });
});

describe("findNoticeSnippets", () => {
  it("finds notice period in standard lease", () => {
    const hits = findNoticeSnippets(standardPages);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /60 days/i.test(h.quote))).toBe(true);
  });

  it("finds a move-out deadline written with words and parenthetical numerals", () => {
    const hits = findNoticeSnippets([
      {
        page: 1,
        text: "Tenant shall provide at least sixty (60) days prior written notice of intent to vacate.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      page: 1,
      quote: "sixty (60) days prior written notice of intent to vacate",
    });
  });

  it("finds a parenthetical deadline that follows written notice", () => {
    const hits = findNoticeSnippets([
      {
        page: 1,
        text: "Tenant must provide written notice at least thirty (30) calendar days before the end of the lease term.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      page: 1,
      quote: "written notice at least thirty (30) calendar days",
    });
  });

  it("finds hyphenated hourly notice with a typographic apostrophe", () => {
    const hits = findNoticeSnippets([
      {
        page: 1,
        text: "Landlord must provide at least 24-hours’ written notice before entering the Premises.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("24-hours’ written notice");
  });

  it("finds an entry deadline phrased as advance notice", () => {
    const hits = findNoticeSnippets([
      {
        page: 1,
        text: "Landlord may enter the unit after providing at least 24 hours' advance notice.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("24 hours' advance notice");
  });

  it("finds written notification deadlines phrased with notify rather than notice", () => {
    const hits = findNoticeSnippets([
      {
        page: 1,
        text: "Resident must notify management in writing no fewer than 60 days before the lease expiration date to avoid automatic renewal.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("notify management in writing no fewer than 60 days before");
  });

  it("finds a move-out deadline expressed as one full calendar month's written notice", () => {
    const hits = findNoticeSnippets([
      {
        page: 1,
        text: "Tenant must provide written notice at least one full calendar month before vacating.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("written notice at least one full calendar month");
  });

  it("finds a word-number calendar-month notice deadline before the notice term", () => {
    const hits = findNoticeSnippets([
      {
        page: 1,
        text: "Tenant must give one (1) calendar month's written notice before vacating.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("one (1) calendar month's written notice");
  });
});

describe("findRenewalSnippets", () => {
  it("finds automatic renewal in standard lease", () => {
    const hits = findRenewalSnippets(standardPages);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /automatic renewal/i.test(h.quote))).toBe(true);
  });

  it("finds auto-renewal for successive plural terms", () => {
    const hits = findRenewalSnippets([
      {
        page: 1,
        text: "This Lease will auto-renew for successive one-year terms unless either party gives written notice of non-renewal.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      page: 1,
      quote: "auto-renew for successive one-year terms",
    });
  });
});

describe("findMaintenanceSnippets", () => {
  it("finds maintenance language in standard lease", () => {
    const hits = findMaintenanceSnippets(standardPages);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /maintenance/i.test(h.quote))).toBe(true);
  });

  it("does not flag an ordinary-wear-and-tear return-condition exception", () => {
    const pages = [
      {
        page: 1,
        text: "Tenant shall return the Premises in clean condition, ordinary wear and tear excepted.",
      },
    ];

    expect(findMaintenanceSnippets(pages)).toEqual([]);
  });

  it("finds tenant obligations to replace HVAC filters", () => {
    const hits = findMaintenanceSnippets([
      {
        page: 1,
        text: "Tenant shall replace the HVAC air filters every 60 days and keep proof of replacement upon request.",
      },
    ]);

    expect(hits).toEqual([
      {
        page: 1,
        quote: "Tenant shall replace the HVAC air filters every 60 days and keep proof of replacement upon request",
      },
    ]);
  });

  it("finds pest-control responsibilities assigned to the tenant", () => {
    const hits = findMaintenanceSnippets([
      {
        page: 1,
        text: "Tenant is responsible for all pest control and extermination services during the lease.",
      },
    ]);

    expect(hits).toEqual([
      {
        page: 1,
        quote: "Tenant is responsible for all pest control and extermination services during the lease",
      },
    ]);
  });

  it("finds pest-control responsibility when the clause names the service first", () => {
    expect(
      findMaintenanceSnippets([
        {
          page: 1,
          text: "Pest control and extermination are the tenant's responsibility during the lease.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "Pest control and extermination are the tenant's responsibility during the lease",
      },
    ]);
  });
});

describe("findUtilitiesSnippets", () => {
  it("finds utilities language in standard lease", () => {
    const hits = findUtilitiesSnippets(standardPages);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /utilities/i.test(h.quote))).toBe(true);
  });

  it("finds tenant-paid electricity when the lease uses electricity instead of electric", () => {
    expect(
      findUtilitiesSnippets([
        {
          page: 1,
          text: "Tenant is responsible for electricity service during the lease.",
        },
      ]),
    ).toEqual([
      {
        page: 1,
        quote: "Tenant is responsible for electricity",
      },
    ]);
  });
});

describe("findUnclearLeasePhrases", () => {
  it("finds open-ended fee language", () => {
    const hits = findUnclearLeasePhrases(standardPages);
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.some((h) => /discretion/i.test(h.quote))).toBe(true);
  });

  it("flags renewal rent tied to an unspecified market rate", () => {
    const hits = findUnclearLeasePhrases([
      {
        page: 1,
        text: "If Tenant renews, monthly rent will be adjusted to the then-current market rate.",
      },
    ]);

    expect(hits).toEqual([
      {
        page: 1,
        quote: "monthly rent will be adjusted to the then-current market rate",
      },
    ]);
  });

  it("finds fees imposed at management's sole discretion", () => {
    const hits = findUnclearLeasePhrases([
      {
        page: 1,
        text: "Management may impose additional administrative fees at its sole discretion.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      page: 1,
      quote: "its sole discretion",
    });
  });

  it("finds fees with amounts determined by management", () => {
    const hits = findUnclearLeasePhrases([
      {
        page: 1,
        text: "Management may impose additional fees in amounts determined by Management from time to time.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]).toMatchObject({
      page: 1,
      quote: "fees in amounts determined by Management from time to time",
    });
  });

  it("flags charges controlled by a fee schedule that may be revised", () => {
    const hits = findUnclearLeasePhrases([
      {
        page: 1,
        text: "Tenant shall pay charges listed in Management's current fee schedule, which may be revised from time to time.",
      },
    ]);

    expect(hits).toHaveLength(1);
    expect(hits[0]?.quote).toContain("fee schedule, which may be revised");
  });

  it("returns empty for clear text", () => {
    expect(findUnclearLeasePhrases([{ page: 1, text: "Rent is $1,200 due on the 1st." }])).toEqual([]);
  });
});

describe("buildRuleBasedFindings", () => {
  it("aggregates all snippet groups", () => {
    const findings = buildRuleBasedFindings({
      rent: findRentSnippets(standardPages),
      deposit: findDepositSnippets(standardPages),
      fees: findFeeSnippets(standardPages),
      notice: findNoticeSnippets(standardPages),
      renewal: findRenewalSnippets(standardPages),
      maintenance: findMaintenanceSnippets(standardPages),
      utilities: findUtilitiesSnippets(standardPages),
    });
    expect(findings.length).toBeGreaterThan(5);
    expect(findings.every((f) => f.page >= 1 && f.quote.length > 0)).toBe(true);
  });
});

describe("deduplication", () => {
  it("characterization: does not dedupe identical page+quote matches at snippet level", () => {
    const text = "Rent is $1,200 per month. Rent is $1,200 per month.";
    const pages = [{ page: 1, text }];
    const hits = findRentSnippets(pages);
    expect(hits.length).toBe(2);
  });
});
