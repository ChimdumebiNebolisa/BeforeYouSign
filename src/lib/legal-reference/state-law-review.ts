import { STATE_OPTIONS, type StateCode } from "@/lib/jurisdiction/states";
import { STATE_LAW_RECORDS } from "@/lib/legal-reference/state-law-records";
import {
  STATE_LAW_TOPICS,
  stateLawLaunchGaps,
  stateLawRecordIsCurrent,
  type StateLawFinding,
  type StateLawRecord,
  type StateLawTopic,
  type StateLawTopicCoverage,
} from "@/lib/legal-reference/state-law-model";
import type { ExtractedTextPage } from "@/lib/pdf/extract-text";

import { texasLeaseChecks } from "./texas-lease-checks";

const segmenter = new Intl.Segmenter("en-US", { granularity: "sentence" });
const topicPatterns: Record<StateLawTopic, RegExp> = {
  security_deposits: /\b(?:security|damage|refundable) deposit\b|\bdeposit\b.{0,60}\b(?:refunded|returned|deduct|retained)/i,
  late_fees: /\b(?:late (?:fees?|charges?|payment penalties)|fees? for late (?:rent|payment))\b/i,
  repairs: /\b(?:repairs?|habitability|habitable|maintenance)\b/i,
  landlord_entry: /\b(?:landlord|owner|manager|agent)\b.{0,100}\b(?:enter|right of entry|access|inspect)\b|\bnotice (?:of|before) entry\b/i,
  lockouts: /\b(?:lockouts?|lock (?:the )?(?:tenant|resident) out|chang(?:e|ing) (?:the )?locks|(?:remove|exclude) (?:the )?(?:tenant|resident))\b/i,
  utility_shutoffs: /\b(?:shut off|cut off|disconnect|interrupt|stop|terminate)\b.{0,80}\b(?:utilit(?:y|ies)|water|electricity|power|gas|heat|essential services?)\b|\butility shutoffs?\b/i,
};

type Rule = Extract<StateLawRecord, { status: "rule" }>;
type Outcome = StateLawFinding["outcome"];
const VERIFY: Outcome = "question_to_verify";
const MISMATCH: Outcome = "potential_mismatch";

function compareClause(rule: Rule, text: string): Outcome | null {
  const { check } = rule;
  const clause = text.toLowerCase().replace(/\s+/g, " ");
  if (check.kind === "question" || rule.effectiveOn ||
    /\b(?:unless|except|subject to|where permitted|as permitted|as required by law|not|never|cannot|no late fee)\b/.test(clause)) {
    return VERIFY;
  }

  switch (check.kind) {
    case "deposit_deadline": {
      if (!/\b(?:return|returned|refund|refunded)\b/.test(clause)) return null;
      const deadline = clause.match(/\b(?:return(?:ed)?|refund(?:ed)?)\b.{0,60}\bwithin (\d{1,3}) (?:calendar )?days? after\b/);
      const trigger = {
        vacating: /\b(?:tenant vacates|vacating the (?:premises|dwelling))\b/,
        surrender: /\b(?:tenant surrenders|surrender of (?:the )?(?:premises|possession))\b/,
        termination: /\b(?:termination of (?:the )?(?:tenancy|rental agreement|lease)|(?:the )?(?:tenancy|rental agreement|lease) ends)\b/,
        termination_and_vacating: /\b(?:termination|lease ends)\b.*\b(?:tenant vacates|vacating)\b|\bvacat(?:es|ing)\b.*\btermination\b/,
      }[check.trigger];
      if (!deadline || !trigger.test(clause.slice(deadline.index)) ||
        (check.needsForwardingAddress && !/\b(?:provides|gives) (?:a |the )?written forwarding address\b/.test(clause))) return VERIFY;
      return Number(deadline[1]) > check.days ? MISMATCH : null;
    }
    case "deposit_cap": {
      if (/\b(?:voluntary|voluntarily|prepaid rent|advance payment)\b/.test(clause)) return VERIFY;
      const amount = clause.match(/\b(?:must pay|shall pay|requires?) (?:a |an )?(?:refundable )?security deposit (?:of |equal to )(\d+(?:\.\d+)?) months?'? rent\b/);
      return amount ? Number(amount[1]) > check.monthsRent ? MISMATCH : null : VERIFY;
    }
    case "late_fee_wait": {
      if (/\blate (?:fee|charge) (?:applies|is charged|is due|will be charged)\s+(?:immediately|on the due date|on the day rent is due)\b/.test(clause)) return MISMATCH;
      const fullDays = clause.match(/\bafter (\d{1,3}) full days (?:after (?:the )?(?:rent )?due date|past (?:the )?(?:rent )?due date|after rent is due)\b/);
      if (fullDays) return Number(fullDays[1]) < check.fullDays ? MISMATCH : null;
      const days = clause.match(/\b(\d{1,3}) (?:calendar )?days? after rent is due\b/);
      return days && Number(days[1]) < check.fullDays ? MISMATCH : VERIFY;
    }
    case "late_fee_cap": {
      const dollars = clause.match(/\blate (?:fee|charge) (?:of|is|shall be) \$([\d,]+(?:\.\d{2})?)(?![\d,]|\.\d)/);
      const percent = clause.match(/\blate (?:fee|charge) (?:of|is|shall be) (\d+(?:\.\d+)?)\s?% of (?:the )?(?:monthly |periodic )?rent\b/);
      if ((dollars?.[1] && check.dollars !== undefined && Number(dollars[1].replaceAll(",", "")) > check.dollars) ||
        (percent?.[1] && check.rentPercent !== undefined && Number(percent[1]) > check.rentPercent)) return MISMATCH;
      return VERIFY;
    }
    case "entry_notice": {
      const purpose = check.purpose === "repair" ? /\b(?:routine|non[- ]emergency) repairs?\b/
        : check.purpose === "routine_maintenance" ? /\broutine maintenance\b/
          : /\b(?:routine|non[- ]emergency) (?:entry|inspections?)\b/;
      if (!purpose.test(clause) ||
        /\b(?:consent|tenant request|at the tenant.s request|abandonment|showings?|exhibit|impracticable)\b/.test(clause)) return VERIFY;
      if (/\bwithout (?:any |prior |written )?notice\b/.test(clause)) return MISMATCH;
      const interval = clause.match(/\b(\d{1,3}) (hours?|days?)'? (?:written |advance )?notice\b/);
      if (!interval) return VERIFY;
      const hours = Number(interval[1]) * (interval[2]?.startsWith("day") ? 24 : 1);
      // A clause expressed in hours can straddle calendar days. Keep that boundary conditional.
      if (check.hours === 48 && interval[2]?.startsWith("hour") && hours > 24 && hours < 48) return VERIFY;
      return hours < check.hours ? MISMATCH : null;
    }
    case "deposit_wear":
      return /\b(?:landlord|owner) (?:may|will|shall) (?:deduct|withhold) .{0,35}\b(?:ordinary|normal) wear and tear\b.{0,35}\b(?:from|against) (?:the )?(?:security )?deposit\b/.test(clause) ? MISMATCH : null;
    case "repair_waiver":
      return /^tenant (?:hereby )?waives? (?:the )?landlord.s duty to (?:keep (?:the )?(?:premises|dwelling|unit) habitable|make (?:all )?repairs (?:required|necessary) for habitability)\b/.test(clause) ? MISMATCH : VERIFY;
    case "lockout":
      return /\b(?:to evict|to remove|to force .{0,15} to vacate|for nonpayment of rent)\b/.test(clause) &&
        /\bwithout (?:a |any )?(?:court order|judicial process)\b/.test(clause) ? MISMATCH : VERIFY;
    case "utility_shutoff":
      return /\b(?:landlord|owner|manager) (?:may|will|shall)\b.{0,30}\b(?:shut off|cut off|disconnect|interrupt|terminate)\b/.test(clause) &&
        (/\b(?:to evict|to force .{0,18} to vacate)\b/.test(clause) ||
          (!check.requiresEvictionPurpose && /\bfor nonpayment of rent\b/.test(clause))) &&
        !/\b(?:emergency|repairs?|construction|safety)\b/.test(clause) ? MISMATCH : VERIFY;
  }
}

function currentRecords(state: StateCode, now: number): StateLawRecord[] {
  return STATE_LAW_RECORDS.filter((record) => record.state === state && stateLawRecordIsCurrent(record, now));
}

export function getStateLawCoverage(state: StateCode, now = Date.now()): StateLawTopicCoverage[] {
  const records = currentRecords(state, now);
  return STATE_LAW_TOPICS.map(({ id: topic }) => {
    const limits = records.flatMap((record) => record.topic === topic && record.status === "scope_limit"
      ? [{ summary: record.summary, sources: record.sources }]
      : []);
    return {
      topic,
      status: records.some((record) => record.topic === topic && record.status === "rule")
        ? "rule_available"
        : limits.length ? "scope_limited" : "unavailable",
      limits,
    };
  });
}

export function stateLawReadyForPublicLaunch(now = Date.now()): boolean {
  const { missingTopics, withoutComparison } = stateLawLaunchGaps(
    STATE_OPTIONS.map(({ code }) => code), STATE_LAW_RECORDS, now,
  );
  return missingTopics.length === 0 && withoutComparison.length === 0;
}

export function scanStateLaw(state: StateCode, pages: ExtractedTextPage[], now = Date.now()): StateLawFinding[] {
  const records = currentRecords(state, now);
  if (!records.length) return [];
  const alerts = state === "TX" ? texasLeaseChecks(pages, now) : [];
  const byTopic = new Map<StateLawTopic, StateLawFinding[]>();

  for (const page of pages) {
    for (const { segment, index } of segmenter.segment(page.text)) {
      const excerpt = segment.trim();
      if (!excerpt || excerpt.length > 1_200) continue;
      const startIndex = index + segment.length - segment.trimStart().length;
      const normalized = excerpt.replace(/\s+/g, " ");
      if (/^(?:\d+\.\s*)?(?:condition,? )?(?:maintenance and repairs|repairs|landlord access|security deposit|late fees?|utilities)\s*:?$/i.test(normalized)) continue;
      for (const record of records) {
        if (record.topic === "repairs" && /\brepair (?:charges?|fees?)\b/i.test(normalized) &&
          !/\b(?:responsible|perform|make|maintain)\b/i.test(normalized)) continue;
        if (!topicPatterns[record.topic].test(normalized)) continue;
        const outcome = record.status === "scope_limit" ? VERIFY : compareClause(record, normalized);
        if (!outcome) continue;
        const findings = byTopic.get(record.topic) ?? [];
        const duplicate = findings.findIndex((finding) => finding.page === page.page && finding.startIndex === startIndex);
        const finding = {
          ruleId: record.id, state, topic: record.topic, outcome, excerpt, page: page.page,
          startIndex, endIndex: startIndex + excerpt.length,
          summary: record.summary, question: record.question, sources: record.sources, verifiedOn: record.verifiedOn,
        } satisfies StateLawFinding;
        if (duplicate === -1) findings.push(finding);
        else if (outcome === MISMATCH) {
          if (findings[duplicate]?.outcome === MISMATCH) findings.push(finding);
          else findings[duplicate] = finding;
        }
        byTopic.set(record.topic, findings);
      }
    }
  }

  return alerts.concat([...byTopic.values()].flatMap((findings) => findings
    .sort((a, b) => Number(b.outcome === MISMATCH) - Number(a.outcome === MISMATCH))
    .filter((finding, index) => finding.outcome === MISMATCH || index < 2)).filter(f => !alerts.some(a => a.topic === f.topic && f.outcome !== MISMATCH)));
}
