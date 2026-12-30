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
import { computeDeterministicLeaseRisk } from "@/lib/analysis/scoring";
import { scanTexasRenterTopics } from "@/lib/legal-reference/texas-renter-scan";
import { getStateLawCoverage, scanStateLaw } from "@/lib/legal-reference/state-law-review";
import type { DeterministicAnalysis } from "@/lib/analysis/pipeline/types";
import type { StateCode } from "@/lib/jurisdiction/states";
import type { ExtractedTextPage } from "@/lib/pdf/extract-text";

export function runDeterministicAnalysis(
  pages: ExtractedTextPage[],
  stateCode: StateCode = "TX",
): DeterministicAnalysis {
  const rentSnippets = findRentSnippets(pages);
  const depositSnippets = findDepositSnippets(pages);
  const feeSnippets = findFeeSnippets(pages);
  const noticeSnippets = findNoticeSnippets(pages);
  const renewalSnippets = findRenewalSnippets(pages);
  const maintenanceSnippets = findMaintenanceSnippets(pages);
  const utilitiesSnippets = findUtilitiesSnippets(pages);
  const ruleBasedFindings = buildRuleBasedFindings({
    rent: rentSnippets,
    deposit: depositSnippets,
    fees: feeSnippets,
    notice: noticeSnippets,
    renewal: renewalSnippets,
    maintenance: maintenanceSnippets,
    utilities: utilitiesSnippets,
  });
  const unclearLeasePhrases = findUnclearLeasePhrases(pages);
  const now = Date.now();
  const texasRenterFindings = stateCode === "TX" ? scanTexasRenterTopics(pages, now) : [];
  const stateLawCoverage = getStateLawCoverage(stateCode, now);
  const stateLawFindings = scanStateLaw(stateCode, pages, now);
  const fullLeaseText = pages.map((p) => p.text).join("\n\n");
  const deterministicRisk = computeDeterministicLeaseRisk({
    fullText: fullLeaseText,
    findings: ruleBasedFindings,
    unclearPhrases: unclearLeasePhrases,
  });

  const missingDisclosures: string[] = [];
  if (stateCode === "TX" && stateLawCoverage.some(item => item.status === "rule_available") && pages.length && /\b(?:residential lease|premises|dwelling|residence)\b/i.test(fullLeaseText) &&
    /\b(?:lease term|term begins|term of (?:this |the )?lease)\b/i.test(fullLeaseText)) {
    if (!/\bflood(?:ing|plain|s|ed)?\b/i.test(fullLeaseText)) {
      missingDisclosures.push("I couldn’t find a flood notice here. Ask for a copy. It may come separately, and some short stays are exempt (Texas Property Code § 92.0135).");
    }
    if (!/\b(?:owner|holder of (?:record )?title|landlord)[’'s]*\s*(?:name and |mailing |street |business )*address\b|\b(?:owner|landlord)\b[^\n.]{0,75}\b(?:p\.?o\.? box|\d+ [a-z][a-z ]+ (?:street|st|drive|dr|road|rd|lane|ln|avenue|ave))\b/i.test(fullLeaseText)) {
      missingDisclosures.push("I couldn’t confirm the owner’s name and mailing address here. Ask where to find them. They may be posted or provided separately (Texas Property Code § 92.201).");
    }
  }

  return {
    missingDisclosures,
    rentSnippets,
    depositSnippets,
    feeSnippets,
    noticeSnippets,
    renewalSnippets,
    maintenanceSnippets,
    utilitiesSnippets,
    ruleBasedFindings,
    unclearLeasePhrases,
    texasRenterFindings,
    stateLawCoverage,
    stateLawFindings,
    deterministicRisk,
    fullLeaseText,
  };
}
