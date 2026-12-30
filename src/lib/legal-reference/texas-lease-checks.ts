import { stateLawRecordIsCurrent, type StateLawFinding } from "./state-law-model";
import { texas } from "./state-law-records";
import type { ExtractedTextPage } from "@/lib/pdf/extract-text";

const verifiedOn = "2026-12-30";
type Check = Pick<StateLawFinding, "topic" | "summary" | "question" | "sources"> & { pattern: RegExp };

// Only promote specific wording. The state scan still shows questions for ambiguous terms.
const checks: Check[] = [
  {
    topic: "lockouts",
    pattern: /\b(?:landlord|owner) (?:may|can|will)[:, ]+(?:without (?:further )?notice[:, ]+)?change (?:the )?(?:door )?locks? and (?:deny|refuse) (?:the )?(?:tenant|you) (?:entry|access)\b/i,
    summary: "The landlord says they can change the locks and keep you out. Texas usually requires a court process. Even the unpaid-rent exception has notice rules and gives you access to a new key.",
    question: "Will you remove the part that says you can lock me out?",
    sources: [texas("92.0081", "(b)–(i)"), texas("92.009")],
  },
  {
    topic: "personal_property",
    pattern: /\b(?:landlord|owner) (?:may|can|will)\b[^.]{0,180}\b(?:seize|take)(?: and sell)? (?:any|all)\b[^.]{0,110}\b(?:clothing|tools of (?:the )?trade|medicine|medical supplies)\b/i,
    summary: "The lease says the landlord can take your things. Texas protects items such as clothes, work tools and medicine from a landlord’s claim for unpaid rent.",
    question: "Will you remove the right to take protected belongings?",
    sources: [texas("54.042"), texas("54.044")],
  },
  {
    topic: "families",
    pattern: /\bno (?:child|children)(?: under (?:the age of )?\d+)? (?:may|can|shall) (?:live|reside|stay)\b/i,
    summary: "This rule bars children from living here. It may discriminate against families with children. Fair housing protections usually cover families with children under 18. Some housing is exempt.",
    question: "Will you remove the age limit for children living here?",
    sources: [texas("301.004"), texas("301.021")],
  },
  {
    topic: "assistance_animals",
    pattern: /\b(?:including (?:service (?:and|or) )?assistance animals?[, ]+without payment of|(?:service|assistance) animals? (?:require|are subject to)) .{0,100}\b(?:fee|rent)\b/i,
    summary: "This fee may discriminate against people with disabilities. If you need an assistance animal and fair housing rules require an exception, the landlord cannot charge a pet fee for that exception.",
    question: "Will you confirm in writing that pet charges do not apply to an approved assistance animal?",
    sources: [{ citation: "DOJ and HUD, Fair Housing Act accommodations, question 11",
      url: "https://www.justice.gov/crt/us-department-housing-and-urban-development" }],
  },
  {
    topic: "early_exit",
    pattern: /\btenant (?:may not|cannot|shall not) (?:terminate|end) (?:this |the )?lease early for any reason\b[^.]{0,160}\b(?:military|family violence|sexual (?:offense|assault)|stalking)\b/i,
    summary: "The lease says you can never leave early. Texas protects some renters facing family violence, certain sex crimes, stalking or military orders. You may need to give notice and show proof.",
    question: "Will you put the steps for leaving early for safety or military service in writing?",
    sources: [texas("92.016"), texas("92.0161"), texas("92.017"), texas("92.006", "(g)")],
  },
  {
    topic: "repairs",
    pattern: /\btenant (?:is responsible for|must pay for) all repairs\b[^.]{0,160}\b(?:whatever|regardless of) the cause\b/i,
    summary: "The lease puts every repair on you, even if you did nothing wrong. Texas limits when landlords can pass on their duty to fix health or safety problems. Notice and rent payments matter.",
    question: "Who pays if the heat or plumbing breaks and I did not cause it?",
    sources: [texas("92.006"), texas("92.052")],
  },
  {
    topic: "utility_shutoffs",
    pattern: /\bif any amount\b[^.]{0,65}\bunpaid, (?:the )?landlord may (?:disconnect|shut off)(?: or suspend)? any utility service\b/i,
    summary: "The lease says any unpaid bill could cost you power or water. Texas generally limits shutoffs by landlords. The type of service and the reason for the shutoff matter.",
    question: "Will you remove the rule that lets you shut off utilities for any unpaid bill?",
    sources: [texas("92.008"), texas("92.0091")],
  },
  {
    topic: "security_deposits",
    pattern: /\blandlord (?:will|shall) (?:refund|return) (?:any balance|the (?:security )?deposit) within (?:3[1-9]|[4-9]\d|\d{3}) days after surrender\b/i,
    summary: "The lease gives the landlord more than 30 days after you give back the home. Texas generally allows 30 days. The landlord can wait for your new address in writing.",
    question: "If I give you my new address in writing when I move out, when will you return my deposit?",
    sources: [texas("92.103"), texas("92.107")],
  },
];

export function texasLeaseChecks(pages: ExtractedTextPage[], now: number) {
  const findings: StateLawFinding[] = [];
  if (!stateLawRecordIsCurrent({ verifiedOn }, now)) return findings;
  for (const { pattern, ...rule } of checks) {
    for (const { text, page } of pages) {
      // Keep offsets in the original text, including line breaks and decimal points.
      const sentences = text.matchAll(/(?:[^.!?]|\.(?=\d))+(?:[.!?]|$)/g);
      for (const match of sentences) {
        const excerpt = match[0].trim();
        if (excerpt.length > 1200 || !pattern.test(excerpt.replace(/\s+/g, " "))) continue;
        if (/\b(?:except|unless|where permitted|as required by law|does not apply|do not apply|is prohibited|is not allowed)\b/i.test(excerpt)) continue;
        const startIndex = match.index + match[0].indexOf(excerpt);
        findings.push({ ...rule, state: "TX", verifiedOn, ruleId: "tx-specific-" + rule.topic,
          page, startIndex, endIndex: startIndex + excerpt.length, excerpt, outcome: "potential_mismatch" });
      }
    }
  }
  return findings;
}
