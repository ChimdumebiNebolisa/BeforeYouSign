import type { StateLawRecord, StateLawSource } from "./state-law-model";

const verification = { verifiedOn: "2026-12-16", verifiedBy: "Codex" };

export function texas(section: string, part = ""): StateLawSource {
  return {
    citation: `Texas Property Code § ${section}${part}`,
    url: `https://tcss.legis.texas.gov/resources/PR/htm/PR.${section.split(".")[0]}.htm#${section}`,
  };
}

// Non-Texas research is archived in Git at 9a76844, under this same path.
export const STATE_LAW_RECORDS: readonly StateLawRecord[] = [
  {
    id: "tx-deposit-return", state: "TX", topic: "security_deposits", status: "rule", ...verification,
    sources: [texas("92.103", "(a)"), texas("92.107")],
    check: { kind: "deposit_deadline", days: 30, trigger: "surrender", needsForwardingAddress: true },
    summary: "Texas generally gives the landlord 30 days after you give back the home to return your deposit. They can wait for your new address in writing.",
    question: "When will I get my deposit back if I give you my new address in writing?",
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
    summary: "Texas says rent must still be unpaid two full days after it was due before the landlord can collect a late fee. The fee must be in the lease and reasonable. Building size and actual costs can matter.",
    question: "What is the first day you can charge a late fee, and how much could I owe?",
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
    summary: "In Texas, your lease usually sets the rules for landlord visits. Repairs and emergencies can be different.",
    question: "How much warning will I get before a visit?",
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
];
