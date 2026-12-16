import type { StateLawRecord, StateLawSource } from "./state-law-model";

const verification = { verifiedOn: "2026-12-16", verifiedBy: "Codex" };

function texas(section: string, part = ""): StateLawSource {
  return {
    citation: `Texas Property Code § ${section}${part}`,
    url: `https://tcss.legis.texas.gov/docs/PR/htm/PR.92.htm#${section}`,
  };
}

function california(section: string, part = ""): StateLawSource {
  return {
    citation: `California Civil Code § ${section}${part}`,
    url: `https://leginfo.legislature.ca.gov/faces/codes_displaySection.xhtml?lawCode=CIV&sectionNum=${section}`,
  };
}

function arizona(section: string, part = ""): StateLawSource {
  return {
    citation: `Arizona Revised Statutes § 33-${section}${part}`,
    url: `https://www.azleg.gov/ars/33/0${section}.htm`,
  };
}

function washington(section: string, part = ""): StateLawSource {
  return {
    citation: `Revised Code of Washington § 59.18.${section}${part}`,
    url: `https://app.leg.wa.gov/RCW/default.aspx?cite=59.18.${section}`,
  };
}

function florida(section: string, part = ""): StateLawSource {
  return {
    citation: `Florida Statutes § 83.${section}${part}`,
    url: `https://www.flsenate.gov/Laws/Statutes/2026/83.${section}`,
  };
}

function newYork(law: string, section: string, citation: string): StateLawSource {
  return {
    citation: `New York ${citation}`,
    url: `https://www.nysenate.gov/legislation/laws/${law}/${section}`,
  };
}

function northCarolina(section: string, part = ""): StateLawSource {
  return {
    citation: `North Carolina General Statutes § 42-${section}${part}`,
    url: `https://www.ncleg.gov/EnactedLegislation/Statutes/HTML/BySection/Chapter_42/GS_42-${section}.html`,
  };
}

function virginia(section: string, article: number, part = ""): StateLawSource {
  return {
    citation: `Virginia Code § 55.1-${section}${part}`,
    url: `https://law.lis.virginia.gov/vacode/title55.1/chapter12/article${article}/section55.1-${section}/`,
  };
}

function oregon(section: string, part = ""): StateLawSource {
  return {
    citation: `Oregon Revised Statutes § 90.${section}${part}`,
    url: "https://www.oregonlegislature.gov/bills_laws/ors/ors090.html",
  };
}

function kentucky(section: string, statuteId: string): StateLawSource {
  return {
    citation: `Kentucky Revised Statutes § 383.${section}`,
    url: `https://apps.legislature.ky.gov/law/statutes/statute.aspx?id=${statuteId}`,
  };
}

const kentuckyLocalAdoption = kentucky("500", "35717");

export const STATE_LAW_RECORDS: readonly StateLawRecord[] = [
  {
    id: "tx-deposit-return", state: "TX", topic: "security_deposits", status: "rule", ...verification,
    sources: [texas("92.103", "(a)"), texas("92.107")],
    check: { kind: "deposit_deadline", days: 30, trigger: "surrender", needsForwardingAddress: true },
    summary: "Texas sets a 30-day period after surrender for returning the security deposit, subject to the requirement to give the landlord a written forwarding address.",
    question: "When does the lease say the refund is due if you give a written forwarding address when you surrender the premises?",
  },
  {
    id: "tx-deposit-wear", state: "TX", topic: "security_deposits", status: "rule", ...verification,
    sources: [texas("92.104", "(a)–(b)")], check: { kind: "deposit_wear" },
    summary: "Texas allows deductions for amounts the tenant is legally liable for. Normal wear and tear is excluded.",
    question: "Does this clause distinguish damage from normal wear and tear?",
  },
  {
    id: "tx-late-fee-time", state: "TX", topic: "late_fees", status: "rule", ...verification,
    sources: [texas("92.019", "(a)–(a-1)")], check: { kind: "late_fee_wait", fullDays: 2 },
    summary: "Texas requires written lease notice of a reasonable late fee and two full days of unpaid rent after the original due date. The statute uses different reasonableness benchmarks by building size and allows certain costs above them.",
    question: "How many full days must pass before the fee is charged, and what is the basis for the amount?",
  },
  {
    id: "tx-repair-duty", state: "TX", topic: "repairs", status: "rule", ...verification,
    sources: [texas("92.052", "(a)–(b)"), texas("92.006")], check: { kind: "question" },
    summary: "The repair duty in this provision depends on notice, rent status, and the type and cause of the condition. The statute includes limits on waiving or transferring duties.",
    question: "How does this provision handle repair requests for health or safety conditions and any notice the tenant must give?",
  },
  {
    id: "tx-landlord-entry-scope", state: "TX", topic: "landlord_entry", status: "scope_limit", ...verification,
    sources: [{ citation: "Texas State Law Library, Landlord Entry", url: "https://sll.texas.gov/faqs/landlord-entry/" }],
    summary: "Texas's State Law Library explains that entry terms generally come from the lease and that emergency and repair circumstances may matter.",
    question: "What reasons, hours, and advance notice does the lease set for ordinary visits?",
  },
  {
    id: "tx-lockout-conditions", state: "TX", topic: "lockouts", status: "rule", ...verification,
    sources: [texas("92.0081", "(b)–(i)"), texas("92.009")], check: { kind: "question" },
    summary: "Texas generally requires judicial process to exclude a tenant. It has a limited delinquent-rent lock-change provision with notice and key-access requirements.",
    question: "Does the clause address the required written notices and access to a replacement key even if rent remains unpaid?",
  },
  {
    id: "tx-landlord-utility-shutoff", state: "TX", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [texas("92.008", "(a)–(b)"), texas("92.0091")], check: { kind: "utility_shutoff" },
    summary: "Texas generally bars landlord-caused utility interruptions, with exceptions such as genuine repairs, construction, or an emergency. How the service is supplied matters.",
    question: "Who provides the service and what reason would the landlord rely on to interrupt it?",
  },
  {
    id: "ca-deposit-return", state: "CA", topic: "security_deposits", status: "rule", ...verification,
    sources: [california("1950.5", "(h)(1)")], check: { kind: "deposit_deadline", days: 21, trigger: "vacating" },
    summary: "California generally requires an itemized statement and any remaining security deposit within 21 calendar days after the tenant vacates.",
    question: "Does the refund and itemized accounting deadline run from the date you vacate?",
  },
  {
    id: "ca-deposit-deductions", state: "CA", topic: "security_deposits", status: "rule", ...verification,
    sources: [california("1950.5", "(e)(2)")], check: { kind: "deposit_wear" },
    summary: "California limits deposit deductions and excludes ordinary wear, pre-existing conditions, and certain cleaning charges.",
    question: "How will the landlord distinguish existing conditions, ordinary wear, and damage chargeable to the tenant?",
  },
  {
    id: "ca-deposit-cap", state: "CA", topic: "security_deposits", status: "rule", ...verification,
    sources: [california("1950.5", "(c)")], check: { kind: "question" },
    summary: "California generally limits security to one month's rent. A qualifying small landlord can use a different limit, with restrictions including an exception for service members.",
    question: "If the lease asks for more than one month's rent as security, what statutory exception applies and what facts support it?",
  },
  {
    id: "ca-late-fee-damages", state: "CA", topic: "late_fees", status: "rule", ...verification,
    sources: [california("1671", "(c)(2), (d)")], check: { kind: "question" },
    summary: "California treats agreed damages in a residential lease differently from general commercial contracts. Whether an agreed damages amount can apply depends on the difficulty of fixing actual damage.",
    question: "If this late fee is a preset damages charge, what makes actual loss difficult to calculate and what supports the amount?",
  },
  {
    id: "ca-repair-waiver", state: "CA", topic: "repairs", status: "rule", ...verification,
    sources: [california("1941.1"), california("1942.1")], check: { kind: "question" },
    summary: "California limits waiver of rights about untenantable conditions. A specific repair or maintenance agreement given in consideration for rent is treated separately.",
    question: "Is the clause assigning specific agreed work or asking you to waive rights for an untenantable condition?",
  },
  {
    id: "ca-entry-notice", state: "CA", topic: "landlord_entry", status: "rule", ...verification,
    sources: [california("1954", "(a), (d), (e)")], check: { kind: "question" },
    summary: "California limits reasons for entry. It generally treats 24 hours as presumptively reasonable notice, with separate rules for mail, showings, emergencies, and certain agreements.",
    question: "What is the purpose of entry, how will notice be delivered, and which exception would permit a shorter notice?",
  },
  {
    id: "ca-lockout-to-end-occupancy", state: "CA", topic: "lockouts", status: "rule", ...verification,
    sources: [california("789.3", "(b)")], check: { kind: "lockout" },
    summary: "California prohibits a landlord from deliberately denying reasonable access to end a covered residential occupancy. Lawful eviction by the appropriate authorities is separate.",
    question: "Does this clause permit the landlord to change the locks to end occupancy without a court-authorized eviction?",
  },
  {
    id: "ca-utility-shutoff-to-end-occupancy", state: "CA", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [california("789.3", "(a)")], check: { kind: "utility_shutoff", requiresEvictionPurpose: true },
    summary: "California bars a landlord from willfully interrupting utilities with the intent to end a residential occupancy.",
    question: "Does the clause allow the landlord to interrupt utilities to make you leave?",
  },
  {
    id: "az-deposit-cap", state: "AZ", topic: "security_deposits", status: "rule", ...verification,
    sources: [arizona("1321", "(A)")], check: { kind: "deposit_cap", monthsRent: 1.5 },
    summary: "Arizona limits security demanded or received, including prepaid rent, to one and one-half months' rent. A voluntary advance payment is treated separately.",
    question: "Is the amount required as security, or is part of it a voluntary advance rent payment?",
  },
  {
    id: "az-deposit-return-and-accounting", state: "AZ", topic: "security_deposits", status: "rule", ...verification,
    sources: [arizona("1321", "(D)")], check: { kind: "question" },
    summary: "Arizona requires an itemized list and any balance within 14 days, excluding weekends and legal holidays, after termination, delivery of possession, and the tenant's demand.",
    question: "Have all three conditions happened, and is the clause counting the same days as the statute?",
  },
  {
    id: "az-late-fee-reinstatement", state: "AZ", topic: "late_fees", status: "rule", ...verification,
    sources: [arizona("1368", "(B)")], check: { kind: "question" },
    summary: "Arizona's reinstatement rule refers to reasonable late fees stated in a written lease. The separate nonpayment notice period is part of the eviction process.",
    question: "Where does the written lease specify the fee and what supports its amount?",
  },
  {
    id: "az-repair-waiver", state: "AZ", topic: "repairs", status: "rule", ...verification,
    sources: [arizona("1324", "(A), (C), (D)")], check: { kind: "repair_waiver" },
    summary: "Arizona requires the landlord to keep the unit fit and habitable and limits how specified repair or maintenance tasks can be assigned to a tenant.",
    question: "Is this a specific agreed maintenance task or a waiver of the landlord's duty to keep the home habitable?",
  },
  {
    id: "az-entry-notice", state: "AZ", topic: "landlord_entry", status: "rule", ...verification,
    sources: [arizona("1343", "(A)–(E)")], check: { kind: "entry_notice", hours: 48 },
    summary: "Arizona ordinarily calls for two days' notice and entry at reasonable times. Emergency, impracticability, and certain tenant service requests can change this.",
    question: "Is this routine landlord-initiated entry, or did you request the service or agree to a different time?",
  },
  {
    id: "az-self-help-lockout", state: "AZ", topic: "lockouts", status: "rule", ...verification,
    sources: [arizona("1374"), arizona("1367")], check: { kind: "lockout" },
    summary: "Arizona restricts taking possession by forcible removal and provides remedies for unlawful exclusion. Abandonment, surrender, and other statutory procedures matter.",
    question: "Is the landlord seeking possession through the court, and does the clause assume the home was abandoned or surrendered?",
  },
  {
    id: "az-utility-interruption", state: "AZ", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [arizona("1374"), arizona("1367"), arizona("1368", "(D)")], check: { kind: "utility_shutoff" },
    summary: "Arizona restricts using utility interruptions to take possession. A separate provision allows certain landlord-supplied service to end after a writ has been executed.",
    question: "Is the interruption being threatened before a writ of restitution has been executed?",
  },
  {
    id: "wa-deposit-return", state: "WA", topic: "security_deposits", status: "rule", ...verification,
    sources: [washington("280", "(1)")], check: { kind: "deposit_deadline", days: 30, trigger: "termination_and_vacating" },
    summary: "Washington normally requires the refund due and documentation of any retention within 30 days after both termination and vacating. Abandonment has a different trigger.",
    question: "Does the lease count from both termination and vacating, and when would a different trigger apply?",
  },
  {
    id: "wa-deposit-wear", state: "WA", topic: "security_deposits", status: "rule", ...verification,
    sources: [washington("280", "(1)")], check: { kind: "deposit_wear" },
    summary: "Washington excludes ordinary wear resulting from normal use from damage deductions.",
    question: "How does the lease distinguish damage from ordinary use?",
  },
  {
    id: "wa-late-fee-time", state: "WA", topic: "late_fees", status: "rule", ...verification,
    sources: [washington("170", "(2)")], check: { kind: "late_fee_wait", fullDays: 5 },
    summary: "Washington bars late fees for rent paid within five days after the due date.",
    question: "Does the fee apply to rent paid within the five days following its due date?",
  },
  {
    id: "wa-landlord-repairs", state: "WA", topic: "repairs", status: "rule", ...verification,
    sources: [washington("060"), washington("070")], check: { kind: "question" },
    summary: "Washington sets landlord habitability duties, including certain repairs. The time to begin corrective action depends on notice and the problem.",
    question: "Which condition is involved and when will the landlord receive written notice?",
  },
  {
    id: "wa-entry-notice", state: "WA", topic: "landlord_entry", status: "rule", ...verification,
    sources: [washington("150", "(5)–(6)")], check: { kind: "entry_notice", hours: 48 },
    summary: "Washington generally requires at least two days' written notice for ordinary entry. Showings, emergencies, and impracticability have different treatment.",
    question: "Is this a routine visit, a showing, or an emergency or impracticable situation?",
  },
  {
    id: "wa-court-order-lockout", state: "WA", topic: "lockouts", status: "rule", ...verification,
    sources: [washington("290", "(1)")], check: { kind: "lockout" },
    summary: "Washington requires an authorizing court order for a landlord to remove or exclude a tenant.",
    question: "Does the lockout provision require a court order?",
  },
  {
    id: "wa-utility-interruption", state: "WA", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [washington("300")], check: { kind: "utility_shutoff" },
    summary: "Washington prohibits a landlord from intentionally ending utilities. A reasonable interruption for necessary repairs is an exception.",
    question: "Is a shutoff for necessary repairs or being used to enforce rent payment?",
  },

  {
    id: "fl-deposit-return-and-claims", state: "FL", topic: "security_deposits", status: "rule", ...verification,
    sources: [florida("49", "(3)")], check: { kind: "question" },
    summary: "Florida distinguishes a return with no claim, which is generally due within 15 days of lease termination, from a claimed deduction, which generally requires notice within 30 days.",
    question: "Does the landlord intend to claim a deduction, and which notice or refund deadline does the lease use?",
  },
  {
    id: "fl-repair-duty", state: "FL", topic: "repairs", status: "rule", ...verification,
    sources: [florida("51", "(1)–(2)")], check: { kind: "question" },
    summary: "Florida sets maintenance duties for covered rentals. The building type matters because certain duties can be modified in writing for a single-family home or duplex.",
    question: "Which maintenance duties does this term assign, and is the property a single-family home, duplex, or other unit?",
  },
  {
    id: "fl-repair-entry-notice", state: "FL", topic: "landlord_entry", status: "rule", ...verification,
    sources: [florida("53", "(2)")], check: { kind: "entry_notice", hours: 24, purpose: "repair" },
    summary: "Florida generally requires at least 24 hours' notice for entry to make repairs at a reasonable time. Protection or preservation of the property and other statutory situations are handled separately.",
    question: "Is the proposed entry an ordinary repair visit or does a separate statutory circumstance apply?",
  },
  {
    id: "fl-lockout", state: "FL", topic: "lockouts", status: "rule", ...verification,
    sources: [florida("67", "(2), (5)")], check: { kind: "lockout" },
    summary: "Florida prohibits a landlord from denying reasonable access to a covered dwelling, including by changing locks.",
    question: "Does the clause allow a landlord to deny access rather than use the legal process?",
  },
  {
    id: "fl-utility-shutoff", state: "FL", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [florida("67", "(1)")], check: { kind: "utility_shutoff" },
    summary: "Florida prohibits a landlord from causing interruption of utilities furnished to the tenant of a covered dwelling, regardless of who controls or pays for the service.",
    question: "Would the clause permit the landlord to interrupt a furnished service for unpaid rent?",
  },
  {
    id: "nc-deposit-return-and-deductions", state: "NC", topic: "security_deposits", status: "rule", ...verification,
    sources: [northCarolina("51"), northCarolina("52")], check: { kind: "question" },
    summary: "North Carolina generally requires a deposit accounting within 30 days of termination and delivery of possession. If the amount is still undetermined it calls for an interim statement by 30 days and a final accounting by 60 days.",
    question: "Does the term distinguish a final refund from a pending claim, and are deductions among those the statute permits?",
  },
  {
    id: "nc-late-fee-time", state: "NC", topic: "late_fees", status: "rule", ...verification,
    sources: [northCarolina("46", "(a)–(b)")], check: { kind: "late_fee_wait", fullDays: 5 },
    summary: "When the lease fixes a due date, North Carolina generally allows a late fee beginning on the fifth calendar day after it. Amount and frequency depend on the payment period and other statutory limits.",
    question: "When is the fee imposed, and is it calculated using the correct rent and payment period?",
  },
  {
    id: "nc-habitability-repairs", state: "NC", topic: "repairs", status: "rule", ...verification,
    sources: [northCarolina("42", "(a)")], check: { kind: "question" },
    summary: "North Carolina requires a landlord to keep the premises fit and habitable and sets duties for facilities the landlord supplied. Notice requirements vary with the condition.",
    question: "Who must repair the condition, and what notice will the landlord receive?",
  },
  {
    id: "nc-judicial-ejectment", state: "NC", topic: "lockouts", status: "rule", ...verification,
    sources: [northCarolina("25.6")], check: { kind: "lockout" },
    summary: "North Carolina requires the statutory ejectment process for removing a residential tenant.",
    question: "Does this term allow the landlord to change locks or remove the tenant without that process?",
  },
  {
    id: "ny-deposit-rent-regulation", state: "NY", topic: "security_deposits", status: "rule", ...verification,
    sources: [newYork("GOB", "7-108", "General Obligations Law § 7-108(1-a)"), {
      citation: "New York Attorney General, Residential Tenants’ Rights Guide",
      url: "https://ag.ny.gov/publications/residential-tenants-rights-guide",
    }], check: { kind: "question" },
    summary: "New York generally caps the deposit at one month's rent. For covered non-rent-regulated units, the return and itemization are generally due within 14 days of vacating. Rent regulation can change the deadline.",
    question: "Is this unit rent regulated, and what refund, itemization, and deduction rules would apply to it?",
  },
  {
    id: "ny-late-fee-wait", state: "NY", topic: "late_fees", status: "rule", ...verification,
    sources: [newYork("RPP", "238-A", "Real Property Law § 238-a(2)")],
    check: { kind: "late_fee_wait", fullDays: 5 },
    summary: "For covered residential rentals, New York allows late charges only after rent has remained unpaid for five days. The law also caps the charge.",
    question: "What is the first date the landlord could charge the fee under this term?",
  },
  {
    id: "ny-late-fee-cap", state: "NY", topic: "late_fees", status: "rule", ...verification,
    sources: [newYork("RPP", "238-A", "Real Property Law § 238-a(2)–(3)")],
    check: { kind: "late_fee_cap", dollars: 50, rentPercent: 5 },
    summary: "For covered New York residential rentals, the late-fee ceiling is the lesser of $50 and 5% of the monthly rent. The law identifies a cooperative exception.",
    question: "What would the fee be in dollars at your monthly rent, and is the tenancy covered by this limit?",
  },
  {
    id: "ny-habitability", state: "NY", topic: "repairs", status: "rule", ...verification,
    sources: [newYork("RPP", "235-B", "Real Property Law § 235-b(1)–(2)")], check: { kind: "repair_waiver" },
    summary: "New York implies a warranty of habitability in residential rentals and prohibits lease terms waiving or modifying those rights.",
    question: "Is the term allocating ordinary maintenance or asking you to waive the warranty of habitability?",
  },
  {
    id: "ny-ordinary-entry", state: "NY", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "New York Attorney General, Residential Tenants’ Rights Guide, Right to Privacy", url: "https://ag.ny.gov/publications/residential-tenants-rights-guide" }],
    check: { kind: "question" },
    summary: "The New York Attorney General describes reasonable advance notice, reasonable timing, and consent for ordinary entry. It distinguishes an emergency or court-authorized entry.",
    question: "What ordinary purpose, notice, and consent does the clause require before entry?",
  },
  {
    id: "ny-unlawful-lockout", state: "NY", topic: "lockouts", status: "rule", ...verification,
    sources: [newYork("RPA", "768", "Real Property Actions and Proceedings Law § 768")], check: { kind: "lockout" },
    summary: "New York protects covered lawful occupants against eviction outside the authorized court or government process, including denial of access by changing locks.",
    question: "If this provision allows a lock change to remove an occupant, what court or government authority would permit it?",
  },
  {
    id: "ny-essential-services", state: "NY", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [newYork("RPA", "768", "Real Property Actions and Proceedings Law § 768")],
    check: { kind: "utility_shutoff", requiresEvictionPurpose: true },
    summary: "New York's unlawful eviction law protects covered occupants against cutting off essential services to make them leave.",
    question: "Is the landlord interrupting an essential service to end the occupancy?",
  },
  {
    id: "va-security-deposit-return", state: "VA", topic: "security_deposits", status: "rule", ...verification,
    sources: [virginia("1226", 2)], check: { kind: "question" },
    summary: "Virginia ordinarily requires itemization and any refund within 45 days of the later of termination and vacating. Forwarding-address, certain utility claims, and contractor estimates can affect the handling.",
    question: "Which date occurs later, and does a statutory exception affect the refund or accounting?",
  },
  {
    id: "va-deposit-wear", state: "VA", topic: "security_deposits", status: "rule", ...verification,
    sources: [virginia("1226", 2, "(A)")], check: { kind: "deposit_wear" },
    summary: "Virginia excludes reasonable wear and tear when calculating damage deducted from a residential security deposit.",
    question: "Does the lease distinguish reasonable wear from tenant-caused damage?",
  },
  {
    id: "va-late-fee", state: "VA", topic: "late_fees", status: "rule", ...verification,
    sources: [virginia("1204", 1, "(E)")], check: { kind: "late_fee_cap", rentPercent: 10 },
    summary: "Virginia requires late charges to be in the written lease and caps them at the lesser of 10% of the periodic rent and 10% of the remaining balance.",
    question: "What are the periodic rent and unpaid balance used to calculate the lower limit?",
  },
  {
    id: "va-repairs", state: "VA", topic: "repairs", status: "rule", ...verification,
    sources: [virginia("1220", 2, "(A), (D)")], check: { kind: "question" },
    summary: "Virginia imposes habitability and maintenance duties. Certain specified maintenance tasks may be assigned to the tenant by written agreement subject to statutory conditions.",
    question: "Does this clause specify a permitted responsibility or broadly shift the landlord's habitability duties?",
  },
  {
    id: "va-routine-maintenance-entry", state: "VA", topic: "landlord_entry", status: "rule", ...verification,
    sources: [virginia("1229", 3, "(A)(4)")], check: { kind: "entry_notice", hours: 72, purpose: "routine_maintenance" },
    summary: "Virginia generally requires at least 72 hours' notice of routine maintenance the tenant did not request, with separate treatment for impractical or emergency circumstances.",
    question: "Was maintenance requested by the tenant, and does the notice specify when maintenance can occur?",
  },
  {
    id: "va-unlawful-exclusion", state: "VA", topic: "lockouts", status: "rule", ...verification,
    sources: [virginia("1243.1", 4, "(A)")], check: { kind: "lockout" },
    summary: "Virginia provides a remedy for willful, unlawful landlord exclusion without authority from the court.",
    question: "Does the clause require court authority before excluding the tenant?",
  },
  {
    id: "va-essential-services-interruption", state: "VA", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [virginia("1243.1", 4, "(A)")], check: { kind: "utility_shutoff" },
    summary: "Virginia provides a remedy where a landlord willfully interrupts an essential service to a tenant without court authority.",
    question: "Who would interrupt the service, and would the landlord have court authority?",
  },
  {
    id: "ma-deposit-cap", state: "MA", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Massachusetts General Laws ch. 186, § 15B(1)(b), (4)", url: "https://malegislature.gov/Laws/GeneralLaws/PartII/TitleI/Chapter186/Section15B" }],
    check: { kind: "deposit_cap", monthsRent: 1 },
    summary: "Massachusetts caps the security deposit at one month's rent. The deposit or balance is generally due within 30 days of the end of tenancy, subject to permitted deductions.",
    question: "Is the amount identified as security separate from rent in advance, and what would be deducted at the end of the lease?",
  },
  {
    id: "ma-deposit-wear", state: "MA", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Massachusetts General Laws ch. 186, § 15B(4)", url: "https://malegislature.gov/Laws/GeneralLaws/PartII/TitleI/Chapter186/Section15B" }],
    check: { kind: "deposit_wear" },
    summary: "Massachusetts excludes reasonable wear and tear from repair deductions and requires itemization and support for damage claims.",
    question: "Which deductions are for damage rather than ordinary use, and will they be itemized?",
  },
  {
    id: "ma-late-fee-wait", state: "MA", topic: "late_fees", status: "rule", ...verification,
    sources: [{ citation: "Massachusetts General Laws ch. 186, § 15B(1)(c)", url: "https://malegislature.gov/Laws/GeneralLaws/PartII/TitleI/Chapter186/Section15B" }],
    check: { kind: "late_fee_wait", fullDays: 30 },
    summary: "Massachusetts bars a lease from imposing a late-rent penalty or interest until 30 days after the rent was due.",
    question: "How many days after the due date does this penalty first apply?",
  },
  {
    id: "ma-unsafe-condition-repair", state: "MA", topic: "repairs", status: "rule", ...verification,
    sources: [{ citation: "Massachusetts General Laws ch. 186, § 19", url: "https://malegislature.gov/Laws/GeneralLaws/PartII/TitleI/Chapter186/Section19" }],
    check: { kind: "question" },
    summary: "Massachusetts requires reasonable care to correct certain unsafe conditions after written notice, subject to exceptions such as some owner-occupied properties and tenant-caused conditions.",
    question: "Is the property owner-occupied, who caused the condition, and what written notice is required?",
  },
  {
    id: "ma-entry-purposes", state: "MA", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "Massachusetts General Laws ch. 186, § 15B(1)(a)", url: "https://malegislature.gov/Laws/GeneralLaws/PartII/TitleI/Chapter186/Section15B" }],
    check: { kind: "question" },
    summary: "Massachusetts limits the purposes for which a residential lease can authorize entry. Inspection, repairs, and showings are listed, with additional statutory exceptions.",
    question: "What purpose is the landlord claiming, and does the lease distinguish ordinary entry from statutory exceptions?",
  },
  {
    id: "ma-lockout", state: "MA", topic: "lockouts", status: "rule", ...verification,
    sources: [{ citation: "Massachusetts General Laws ch. 186, § 14", url: "https://malegislature.gov/Laws/GeneralLaws/PartII/TitleI/Chapter186/Section14" }],
    check: { kind: "lockout" },
    summary: "Massachusetts prohibits regaining possession by force outside judicial process.",
    question: "Does the term permit a lockout without the judicial process?",
  },
  {
    id: "ma-essential-services", state: "MA", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [{ citation: "Massachusetts General Laws ch. 186, § 14", url: "https://malegislature.gov/Laws/GeneralLaws/PartII/TitleI/Chapter186/Section14" }],
    check: { kind: "utility_shutoff" },
    summary: "Massachusetts restricts willful and intentional landlord interference with services that the landlord is required to provide.",
    question: "Which services must the landlord furnish under the lease or law, and why would they be interrupted?",
  },
  {
    id: "me-deposit-return", state: "ME", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Maine Revised Statutes tit. 14, § 6033", url: "https://www.legislature.maine.gov/statutes/14/title14sec6033.html" }, { citation: "Maine Revised Statutes tit. 14, § 6037", url: "https://www.legislature.maine.gov/statutes/14/title14sec6037.html" }],
    check: { kind: "question" },
    summary: "Maine caps the deposit-return period stated in a covered written rental agreement at 30 days. A tenancy at will has a different deadline. The chapter also limits the amount of a deposit.",
    question: "Is this a written lease or a tenancy at will, and what date does the clause use to start the refund period?",
  },
  {
    id: "me-late-fee-wait", state: "ME", topic: "late_fees", status: "rule", ...verification,
    sources: [{ citation: "Maine Revised Statutes tit. 14, § 6028(1), (3)", url: "https://www.legislature.maine.gov/statutes/14/title14sec6028.html" }],
    check: { kind: "late_fee_wait", fullDays: 15 },
    summary: "Maine treats payment as late after a 15-day period from the due date. A written disclosure at the start of the agreement is required for a late-rent penalty, which is limited to 4% of one month's rent.",
    question: "Was the late-fee provision disclosed at the start of the rental, and how long does the tenant have to pay before it applies?",
  },
  {
    id: "me-habitability", state: "ME", topic: "repairs", status: "rule", ...verification,
    sources: [{ citation: "Maine Revised Statutes tit. 14, § 6021(2)–(5)", url: "https://www.legislature.maine.gov/statutes/14/title14sec6021.html" }],
    check: { kind: "question" },
    summary: "Maine provides a warranty of fitness for habitation and limits waivers. A written agreement accepting a specific condition in return for fair consideration is treated separately.",
    question: "Which condition is involved, what notice was given, and does the clause identify a specific condition and consideration?",
  },
  {
    id: "me-entry-notice", state: "ME", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "Maine Revised Statutes tit. 14, § 6025(1)–(2)", url: "https://www.legislature.maine.gov/statutes/14/title14sec6025.html" }],
    check: { kind: "question" },
    summary: "Maine requires reasonable entry notice and reasonable times in ordinary circumstances. Twenty-four hours is a rebuttable presumption, with exceptions for emergencies or impracticability.",
    question: "Is the visit ordinary entry or an exception, and why is the notice period reasonable?",
  },
  {
    id: "me-lockout", state: "ME", topic: "lockouts", status: "rule", ...verification,
    sources: [{ citation: "Maine Revised Statutes tit. 14, § 6014(1)(B)", url: "https://www.legislature.maine.gov/statutes/14/title14sec6014.html" }],
    check: { kind: "lockout" },
    summary: "Maine prohibits a landlord from deliberately denying possession or access outside proper judicial process.",
    question: "Does this provision authorize a lockout outside the judicial process?",
  },
  {
    id: "me-utility-interruption", state: "ME", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [{ citation: "Maine Revised Statutes tit. 14, § 6014(1)(A)", url: "https://www.legislature.maine.gov/statutes/14/title14sec6014.html" }],
    check: { kind: "utility_shutoff" },
    summary: "Maine bars willful landlord interruption of furnished utilities, apart from temporary interruptions necessary for actual repairs or an emergency.",
    question: "What would justify the interruption, and is it limited to the time required for repair or emergency?",
  },
  {
    id: "mn-deposit-return", state: "MN", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Minnesota Statutes § 504B.178, subd. 3", url: "https://www.revisor.mn.gov/statutes/cite/504B.178" }],
    check: { kind: "question" },
    summary: "Minnesota generally requires return or a written explanation within three weeks of termination after the tenant provides mailing or delivery instructions. A qualifying condemnation has a different timeline.",
    question: "Has the landlord received mailing or delivery instructions, and does the usual or condemnation timeline apply?",
  },
  {
    id: "mn-deposit-wear", state: "MN", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Minnesota Statutes § 504B.178, subd. 3(b)", url: "https://www.revisor.mn.gov/statutes/cite/504B.178" }],
    check: { kind: "deposit_wear" },
    summary: "Minnesota excludes ordinary wear and tear from amounts withheld to restore the rental to its prior condition.",
    question: "Which listed deductions are for damage as opposed to ordinary wear and tear?",
  },
  {
    id: "mn-late-fee-cap", state: "MN", topic: "late_fees", status: "rule", ...verification,
    sources: [{ citation: "Minnesota Statutes § 504B.177", url: "https://www.revisor.mn.gov/statutes/cite/504B.177" }],
    check: { kind: "late_fee_cap", rentPercent: 8 },
    summary: "Minnesota generally caps a written late fee at 8% of the overdue rent payment. Conflicting federal subsidy rules and the tenant's share of subsidized rent can affect the calculation.",
    question: "How much rent is actually overdue, and do any housing assistance rules apply?",
  },
  {
    id: "mn-habitability-waiver", state: "MN", topic: "repairs", status: "rule", ...verification,
    sources: [{ citation: "Minnesota Statutes § 504B.161, subds. 1–2", url: "https://www.revisor.mn.gov/statutes/cite/504B.161" }],
    check: { kind: "repair_waiver" },
    summary: "Minnesota imposes repair and habitability obligations and limits waiver. Specified tenant maintenance can be agreed to in a conspicuous writing with adequate consideration.",
    question: "Is the clause assigning specific tasks for consideration or broadly waiving the landlord's habitability obligations?",
  },
  {
    id: "mn-entry-notice", state: "MN", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "Minnesota Statutes § 504B.211, subds. 2–4", url: "https://www.revisor.mn.gov/statutes/cite/504B.211" }],
    check: { kind: "entry_notice", hours: 24 },
    summary: "Minnesota ordinarily requires a reasonable business purpose and a good-faith effort to provide at least 24 hours' notice. The tenant can allow shorter notice and statutory exceptions may apply.",
    question: "Did the tenant agree to shorter notice, or was entry for a qualifying emergency or other statutory exception?",
  },
  {
    id: "mn-lockout", state: "MN", topic: "lockouts", status: "rule", ...verification,
    sources: [{ citation: "Minnesota Statutes § 504B.225", url: "https://www.revisor.mn.gov/statutes/cite/504B.225" }],
    check: { kind: "lockout" },
    summary: "Minnesota prohibits intentional unlawful removal or exclusion by a landlord or someone acting for the landlord.",
    question: "Does the term authorize exclusion without the applicable judicial process?",
  },
  {
    id: "mn-utility-interruption", state: "MN", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [{ citation: "Minnesota Statutes § 504B.221", url: "https://www.revisor.mn.gov/statutes/cite/504B.221" }, { citation: "Minnesota Statutes § 504B.225", url: "https://www.revisor.mn.gov/statutes/cite/504B.225" }],
    check: { kind: "utility_shutoff" },
    summary: "Minnesota provides remedies for certain landlord-caused interruptions of electricity, heat, gas, or water and for shutoffs intended to force a tenant out.",
    question: "Is the landlord causing the interruption as a rent or eviction measure, or does a repair or safety exception apply?",
  },
  {
    id: "ar-deposit-return", state: "AR", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Arkansas Attorney General, Landlord and Tenant Rights", url: "https://arkansasag.gov/divisions/public-protection/homes/landlord-and-tenant-rights/" }],
    check: { kind: "question" },
    summary: "Arkansas's Attorney General describes a 60-day return and itemization rule for rentals covered by the state's security deposit law. It also describes a property-count limit on the law's scope.",
    question: "Does this rental qualify for the state security deposit rules, and when after vacating will the refund and itemization be sent?",
  },
  {
    id: "de-deposit-return", state: "DE", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "25 Delaware Code § 5514(e)–(f)", url: "https://delcode.delaware.gov/title25/c055/index.html#5514" }],
    check: { kind: "question" },
    summary: "Delaware generally requires a refund and any deductions statement within 20 days after termination or expiration of the agreement. Other provisions address delivery and forwarding addresses.",
    question: "Does the lease use a different deadline for sending the accounting and any remaining deposit?",
  },
  {
    id: "hi-deposit-return", state: "HI", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Hawaii Revised Statutes § 521-44(c)", url: "https://data.capitol.hawaii.gov/hrscurrent/Vol12_Ch0501-0588/HRS0521/HRS_0521-0044.htm" }],
    check: { kind: "deposit_deadline", days: 14, trigger: "termination" },
    summary: "Hawaii generally requires return of the remaining deposit and disclosure of authorized deductions within 14 days after the rental agreement terminates.",
    question: "Does the date in the lease run from termination of the rental agreement?",
  },
  {
    id: "id-deposit-return", state: "ID", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Idaho Code § 6-321(2)", url: "https://legislature.idaho.gov/statutesrules/idstat/Title6/T6CH3/SECT6-321/" }],
    check: { kind: "deposit_deadline", days: 30, trigger: "surrender" },
    summary: "Idaho uses a 21-day refund period if the agreement sets no time, with an outside deadline of 30 days after surrender. A partial refund calls for a signed itemization.",
    question: "Does the lease specify a refund period within the outside limit after surrender?",
  },
  {
    id: "ks-deposit-return", state: "KS", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Kansas Statutes § 58-2550(b)", url: "https://www.ksrevisor.gov/statutes/chapters/ch58/058_025_0050.html" }],
    check: { kind: "question" },
    summary: "Kansas sets a 30-day outside limit tied to termination, delivery of possession, and demand, with a shorter period tied to the landlord’s determination of certain deductions.",
    question: "When were possession delivered and the deposit demanded, and what deductions does the landlord claim?",
  },
  {
    id: "md-deposit-return", state: "MD", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Maryland Real Property § 8-203(e)–(h)", url: "https://mgaleg.maryland.gov/mgawebsite/Laws/StatuteText?article=grp&section=8-203&enactments=false" }],
    check: { kind: "question" },
    summary: "Maryland ordinarily requires return of the deposit, less authorized deductions and with applicable interest, within 45 days of the end of the tenancy. Special circumstances can change the process.",
    question: "Does the 45-day period apply to how the tenancy will end, and which deductions and interest would be included?",
  },
  {
    id: "mi-deposit-return", state: "MI", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Michigan Compiled Laws § 554.609(1)–(2)", url: "https://legislature.mi.gov/Laws/MCL?objectName=mcl-554-609" }],
    check: { kind: "question" },
    summary: "When the landlord claims damages or another obligation against the security deposit, Michigan ordinarily requires mailing the itemized notice and any remaining balance within 30 days of the termination of occupancy.",
    question: "How will the landlord send the deductions notice and refund after you end occupancy?",
  },
  {
    id: "mt-deposit-return", state: "MT", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Montana Code Annotated § 70-25-202", url: "https://mca.legmt.gov/bills/mca/title_0700/chapter_0250/part_0020/section_0020/0700-0250-0020-0020.html" }],
    check: { kind: "question" },
    summary: "Montana provides a shorter 10-day refund timeline where no deductions are needed and the tenant can show utilities are paid. The accounting rule treats claimed deductions differently.",
    question: "Does the lease account for the shorter deadline when rent and utilities are paid and there are no damages or cleaning charges?",
  },
  {
    id: "nv-deposit-return", state: "NV", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Nevada Revised Statutes § 118A.242(4)", url: "https://www.leg.state.nv.us/NRS/NRS-118A.html#NRS118ASec242" }],
    check: { kind: "deposit_deadline", days: 30, trigger: "termination" },
    summary: "Nevada generally requires itemization and return of any remaining security deposit within 30 days after termination of the tenancy.",
    question: "Does the lease use termination of the tenancy as the trigger for refund and accounting?",
  },
  {
    id: "nh-deposit-return", state: "NH", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "New Hampshire Revised Statutes § 540-A:7(I)", url: "https://gc.nh.gov/rsa/html/LV/540-A/540-A-7.htm" }],
    check: { kind: "question" },
    summary: "For a rental covered by this provision, New Hampshire generally requires return of the deposit with any interest due within 30 days of termination. The statute provides exceptions.",
    question: "Is the rental covered by this chapter and does any statutory exception change the refund procedure?",
  },
  {
    id: "oh-deposit-return", state: "OH", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Ohio Revised Code § 5321.16(B)", url: "https://codes.ohio.gov/ohio-revised-code/section-5321.16" }],
    check: { kind: "question" },
    summary: "Ohio requires an itemized accounting and the amount due within 30 days after termination and delivery of possession. The tenant must supply a forwarding or new address in writing.",
    question: "When will the landlord receive your written mailing address and when will you return possession?",
  },
  {
    id: "ok-deposit-return", state: "OK", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Oklahoma Statutes tit. 41, § 115(B)", url: "https://www.oklegislature.gov/OK_Statutes/CompleteTitles/os41.rtf" }],
    check: { kind: "question" },
    summary: "Oklahoma's 45-day return period uses termination of the tenancy, delivery of possession, and the tenant's written demand. A different timeline governs when the demand must be made.",
    question: "When will you deliver possession and submit a written demand for the deposit?",
  },
  {
    id: "ri-deposit-return", state: "RI", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Rhode Island General Laws § 34-18-19(b)", url: "https://webserver.rilegislature.gov/Statutes/TITLE34/34-18/34-18-19.htm" }],
    check: { kind: "question" },
    summary: "Rhode Island sets a 20-day deadline after the latest of tenancy termination, delivery of possession, and receipt of the tenant's forwarding address.",
    question: "Which of termination, return of possession, and providing a forwarding address will happen last?",
  },
  {
    id: "sc-deposit-return", state: "SC", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "South Carolina Code § 27-40-410(a)", url: "https://www.scstatehouse.gov/code/t27c040" }],
    check: { kind: "question" },
    summary: "South Carolina ties its 30-day deadline for itemized deductions and any amount due to termination, delivery of possession, and the tenant's demand. A written forwarding address also matters.",
    question: "Does the clause account for the demand and written forwarding address after moving out?",
  },
  {
    id: "ut-deposit-return", state: "UT", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Utah Code § 57-17-3, Laws of Utah 2025 ch. 275", url: "https://le.utah.gov/Session/2025/bills/enrolled/HB0480.xml" }],
    check: { kind: "question" },
    summary: "Utah's enacted deposit disposition provision generally requires delivery or mailing of the balance and any itemized deductions within 30 days after the renter vacates and returns possession.",
    question: "Does the refund period run after both vacating and returning possession?",
  },
  {
    id: "vt-deposit-return", state: "VT", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "9 Vermont Statutes § 4461(c)–(d)", url: "https://legislature.vermont.gov/statutes/section/09/137/04461" }],
    check: { kind: "question" },
    summary: "Vermont generally uses a 14-day deposit return period after a specified vacancy or abandonment trigger, with a different period for some seasonal rentals that are not primary residences.",
    question: "Is the home your primary residence, and which event starts the period for the deposit statement and refund?",
  },
  {
    id: "wi-deposit-return", state: "WI", topic: "security_deposits", status: "rule", ...verification,
    sources: [{ citation: "Wisconsin Statutes § 704.28(4)", url: "https://docs.legis.wisconsin.gov/statutes/statutes/704/28" }],
    check: { kind: "question" },
    summary: "Wisconsin generally requires a deposit disposition within 21 days. The starting event depends on when the tenant vacates or the premises are re-rented.",
    question: "Which statutory event applies to when you plan to vacate or return possession?",
  },
  {
    id: "de-entry-notice", state: "DE", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "25 Delaware Code § 5509(b)", url: "https://delcode.delaware.gov/title25/c055/index.html#5509" }],
    check: { kind: "entry_notice", hours: 48 },
    summary: "Delaware generally requires 48 hours' notice and entry during specified hours. Emergency, tenant-requested repairs, and certain signed showing waivers can change when notice is needed.",
    question: "Does the clause concern routine entry, or one of the situations that changes the notice requirement?",
  },
  {
    id: "hi-late-fee-terms", state: "HI", topic: "late_fees", status: "rule", ...verification,
    sources: [{ citation: "Hawaii Revised Statutes § 521-21(f)", url: "https://data.capitol.hawaii.gov/hrscurrent/Vol12_Ch0501-0588/HRS0521/HRS_0521-0021.htm" }],
    check: { kind: "late_fee_cap", rentPercent: 8 },
    summary: "When a lease provides a late charge, Hawaii caps it at 8% of the rent due.",
    question: "What rent is due, and how does the lease calculate the charge?",
  },
  {
    id: "hi-entry-notice", state: "HI", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "Hawaii Revised Statutes § 521-53(b)–(c)", url: "https://data.capitol.hawaii.gov/hrscurrent/Vol12_Ch0501-0588/HRS0521/HRS_0521-0053.htm" }],
    check: { kind: "entry_notice", hours: 48 },
    summary: "Hawaii normally requires two days' notice and entry during reasonable hours. There are exceptions for emergencies, impracticability, and certain other grounds.",
    question: "Does an exception apply, and how much notice would the landlord give for a routine inspection?",
  },
  {
    id: "id-late-fee-terms", state: "ID", topic: "late_fees", status: "rule", ...verification,
    sources: [{ citation: "Idaho Code § 55-305", url: "https://legislature.idaho.gov/statutesrules/idstat/Title55/T55CH3/SECT55-305/" }],
    check: { kind: "question" },
    summary: "Idaho requires residential fees, including late-rent fees, to be reasonable and limits charges to amounts agreed in the rental agreement unless otherwise allowed by the statute.",
    question: "Where is the fee agreed in writing and how was the amount determined?",
  },
  {
    id: "md-entry-notice", state: "MD", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "Maryland Real Property § 8-221", url: "https://mgaleg.maryland.gov/mgawebsite/Laws/StatuteText?article=grp&section=8-221&enactments=false" }],
    check: { kind: "entry_notice", hours: 24 },
    summary: "Maryland generally calls for at least 24 hours' written notice with the date, approximate time, and purpose of entry. The section includes rules for consent and certain exceptions.",
    question: "How is notice delivered, and does the visit fall under an emergency or another exception?",
  },
  {
    id: "mt-entry-notice", state: "MT", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "Montana Code Annotated § 70-24-312(3)", url: "https://mca.legmt.gov/bills/mca/title_0700/chapter_0240/part_0030/section_0120/0700-0240-0030-0120.html" }],
    check: { kind: "entry_notice", hours: 24 },
    summary: "Montana ordinarily requires at least 24 hours' notice and entry at reasonable times, with exceptions for an emergency or impracticability.",
    question: "Does this clause describe routine entry and the notice that applies outside those exceptions?",
  },
  {
    id: "ne-entry-notice", state: "NE", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "Nebraska Revised Statutes § 76-1423(3)", url: "https://nebraskalegislature.gov/laws/statutes.php?statute=76-1423" }],
    check: { kind: "entry_notice", hours: 24 },
    summary: "Nebraska normally requires 24 hours' written notice to the individual unit with the purpose and an anticipated time range. Emergency or impracticability may alter that requirement.",
    question: "Would the landlord give written notice to your unit with a purpose and time range?",
  },
  {
    id: "nv-late-fee-terms", state: "NV", topic: "late_fees", status: "rule", ...verification,
    sources: [{ citation: "Nevada Revised Statutes § 118A.210(4)", url: "https://www.leg.state.nv.us/NRS/NRS-118A.html#NRS118ASec210" }],
    check: { kind: "late_fee_cap", rentPercent: 5 },
    summary: "Nevada caps a covered late fee at 5% of the periodic rent. A tenancy longer than week to week also has a minimum three-calendar-day wait.",
    question: "What is the rental period and how do the rent due date and periodic rent affect the charge?",
  },
  {
    id: "ri-entry-notice", state: "RI", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "Rhode Island General Laws § 34-18-26(c)–(d)", url: "https://webserver.rilegislature.gov/Statutes/TITLE34/34-18/34-18-26.htm" }],
    check: { kind: "entry_notice", hours: 48 },
    summary: "Rhode Island ordinarily requires at least two days' notice and entry at reasonable times, with exceptions including emergencies or impracticability.",
    question: "What notice would the landlord give for routine entry outside an exception?",
  },
  {
    id: "sc-entry-notice", state: "SC", topic: "landlord_entry", status: "rule", ...verification,
    sources: [{ citation: "South Carolina Code § 27-40-530(c)–(d)", url: "https://www.scstatehouse.gov/code/t27c040#27-40-530" }],
    check: { kind: "entry_notice", hours: 24 },
    summary: "South Carolina generally requires at least 24 hours' notice before landlord entry at reasonable times. The statute gives separate conditions for certain types of entry.",
    question: "What is the purpose of entry and which portion of the statute would control the notice?",
  },
  {
    id: "or-deposit-return", state: "OR", topic: "security_deposits", status: "rule", ...verification,
    sources: [oregon("300", "(12)–(15)")], check: { kind: "question" },
    summary: "Oregon generally requires the landlord to account for deductions and return the remaining deposit within 31 days once the tenancy ends and the tenant returns possession. Some tenancies and statutory termination paths have different rules.",
    question: "When would the tenancy end and possession return to the landlord under this clause?",
  },
  {
    id: "or-late-fee-timing", state: "OR", topic: "late_fees", status: "rule", ...verification,
    sources: [oregon("260", "(1)–(2)")], check: { kind: "question" },
    summary: "Oregon permits a late charge when rent remains unpaid by the fourth day of the rental period and the written agreement states the required timing, type, and amount. The statute sets different limits for different charge types.",
    question: "Which day of the rental period triggers the charge, and is it a flat, daily, or five-day charge?",
  },
  {
    id: "or-repair-habitability", state: "OR", topic: "repairs", status: "rule", ...verification,
    sources: [{ citation: "Oregon Revised Statutes § 90.320, as amended by 2026 Oregon Laws ch. 23 § 6", url: "https://olis.oregonlegislature.gov/liz/2026R1/Downloads/MeasureDocument/SB1523/Enrolled#page=8" }],
    check: { kind: "repair_waiver" },
    summary: "Oregon generally requires the landlord to maintain a habitable dwelling. An agreement assigning specified repairs to the tenant requires a written agreement and other conditions, including disclosed terms and adequate consideration.",
    question: "Does this clause assign specific work on stated terms or shift the general duty to keep the dwelling habitable?",
  },
  {
    id: "or-entry-notice", state: "OR", topic: "landlord_entry", status: "rule", ...verification,
    sources: [oregon("322", "(1)")], check: { kind: "question" },
    summary: "Oregon ordinarily requires 24 hours' actual notice and entry at a reasonable time. Emergencies, written repair requests, and agreements about specific entries can change the rules.",
    question: "What purpose and notice apply, and does one of the exceptions cover the planned entry?",
  },
  {
    id: "or-lockout-conditions", state: "OR", topic: "lockouts", status: "rule", ...verification,
    sources: [oregon("375"), oregon("435"), oregon("440")], check: { kind: "question" },
    summary: "Oregon limits how a landlord can take possession. The statute provides remedies for unlawful exclusion and has distinct provisions for abandonment, surrender, and certain group recovery homes.",
    question: "What process would the landlord use to recover possession and is the property subject to a statutory exception?",
  },
  {
    id: "or-utility-shutoff", state: "OR", topic: "utility_shutoffs", status: "rule", ...verification,
    sources: [oregon("435"), oregon("375")], check: { kind: "utility_shutoff", requiresEvictionPurpose: true },
    summary: "Oregon generally prohibits a landlord from recovering a dwelling by deliberately interrupting essential services. The statute also provides remedies for willful deprivation of essential services.",
    question: "Would the landlord interrupt an essential service to make you leave, and what reason does the clause give?",
  },
  {
    id: "ky-deposit-local-adoption", state: "KY", topic: "security_deposits", status: "scope_limit", ...verification,
    sources: [kentuckyLocalAdoption, kentucky("580", "35733")],
    summary: "Kentucky authorizes local adoption of its Uniform Residential Landlord and Tenant Act. The Act's separate-account and inspection rules for security deposits depend on local coverage.",
    question: "Has the local government adopted the Act, and where would the landlord hold the deposit?",
  },
  {
    id: "ky-repairs-local-adoption", state: "KY", topic: "repairs", status: "scope_limit", ...verification,
    sources: [kentuckyLocalAdoption, kentucky("595", "35736")],
    summary: "The Act's habitability and repair-assignment rules depend on local adoption. The Act sets different conditions for assigning work in single-family and other dwellings.",
    question: "Has the local government adopted the Act, and which repairs does the lease assign to you?",
  },
  {
    id: "ky-entry-local-adoption", state: "KY", topic: "landlord_entry", status: "scope_limit", ...verification,
    sources: [kentuckyLocalAdoption, kentucky("615", "35740")],
    summary: "The Act ordinarily requires two days' notice and entry at reasonable times, subject to exceptions. That provision depends on local adoption.",
    question: "Has the local government adopted the Act, and what advance notice would the landlord give for ordinary access?",
  },
  {
    id: "ky-lockout-local-adoption", state: "KY", topic: "lockouts", status: "scope_limit", ...verification,
    sources: [kentuckyLocalAdoption, kentucky("655", "35748"), kentucky("690", "35755")],
    summary: "The Act limits how landlords may recover a dwelling and provides remedies for unlawful exclusion where it has been adopted locally.",
    question: "Has the local government adopted the Act, and what process does the lease require before access is denied?",
  },
  {
    id: "ky-shutoff-local-adoption", state: "KY", topic: "utility_shutoffs", status: "scope_limit", ...verification,
    sources: [kentuckyLocalAdoption, kentucky("655", "35748"), kentucky("690", "35755")],
    summary: "Where adopted locally, the Act bars certain deliberate interruptions of essential utilities and provides remedies for affected tenants.",
    question: "Has the local government adopted the Act, and why would the landlord interrupt the service?",
  },
];
