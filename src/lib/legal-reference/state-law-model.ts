import type { StateCode } from "@/lib/jurisdiction/states";

export const STATE_LAW_TOPICS = [
  { id: "security_deposits", label: "Security deposits" },
  { id: "late_fees", label: "Late fees" },
  { id: "repairs", label: "Repairs" },
  { id: "landlord_entry", label: "Landlord entry" },
  { id: "lockouts", label: "Lockouts" },
  { id: "utility_shutoffs", label: "Utility shutoffs" },
] as const;

export type StateLawTopic = (typeof STATE_LAW_TOPICS)[number]["id"];

// Additional Texas checks do not imply these topics are covered in every state.
const texasLabels = {
  personal_property: "Taking your belongings",
  families: "Children in the home",
  assistance_animals: "Fees for assistance animals",
  early_exit: "Leaving early for safety or military service",
};

export type StateLawSource = {
  citation: string;
  url: string;
};

export type StateLawCheck =
  | { kind: "deposit_deadline"; days: number; trigger: "vacating" | "surrender" | "termination" | "termination_and_vacating"; needsForwardingAddress?: true }
  | { kind: "deposit_cap"; monthsRent: number }
  | { kind: "late_fee_wait"; fullDays: number }
  | { kind: "late_fee_cap"; dollars?: number; rentPercent?: number }
  | { kind: "entry_notice"; hours: number; purpose?: "repair" | "routine_maintenance" }
  | { kind: "deposit_wear" | "repair_waiver" | "lockout" }
  | { kind: "utility_shutoff"; requiresEvictionPurpose?: true }
  | { kind: "question" };

type StateLawRecordBase = {
  id: string;
  state: StateCode;
  topic: StateLawTopic;
  sources: readonly [StateLawSource, ...StateLawSource[]];
  verifiedOn: string;
  verifiedBy: string;
  effectiveOn?: string;
  effectiveThrough?: string;
  summary: string;
  question: string;
};

export type StateLawRecord = StateLawRecordBase & (
  | { status: "rule"; check: StateLawCheck }
  | { status: "scope_limit" }
);

export type StateLawFinding = {
  ruleId: string;
  state: StateCode;
  topic: StateLawTopic | keyof typeof texasLabels;
  outcome: "potential_mismatch" | "question_to_verify";
  excerpt: string;
  page: number;
  startIndex: number;
  endIndex: number;
  evidenceId?: string;
  summary: string;
  question: string;
  sources: StateLawRecord["sources"];
  verifiedOn: string;
};

export type StateLawTopicCoverage = {
  topic: StateLawTopic;
  status: "rule_available" | "scope_limited" | "unavailable";
  limits: { summary: string; sources: StateLawRecord["sources"] }[];
};

export function stateLawTopicLabel(topic: StateLawFinding["topic"]): string {
  return STATE_LAW_TOPICS.find(({ id }) => id === topic)?.label ?? texasLabels[topic as keyof typeof texasLabels];
}

const DAY_MS = 86_400_000;
export const STATE_LAW_MAX_AGE_DAYS = 180;

export function parseStateLawDate(value: string): number {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return Number.NaN;
  const time = Date.parse(value);
  return Number.isFinite(time) && new Date(time).toISOString().slice(0, 10) === value ? time : Number.NaN;
}

export function stateLawRecordIsCurrent(record: Pick<StateLawRecord, "verifiedOn" | "effectiveOn" | "effectiveThrough">, now = Date.now()): boolean {
  const today = Math.floor(now / DAY_MS) * DAY_MS;
  const verified = parseStateLawDate(record.verifiedOn);
  return verified <= today && today - verified <= STATE_LAW_MAX_AGE_DAYS * DAY_MS &&
    (!record.effectiveOn || parseStateLawDate(record.effectiveOn) <= today) &&
    (!record.effectiveThrough || parseStateLawDate(record.effectiveThrough) >= today);
}

export function stateLawLaunchGaps(
  states: readonly StateCode[],
  records: readonly StateLawRecord[],
  now = Date.now(),
): { missingTopics: string[]; withoutComparison: StateCode[] } {
  const current = records.filter((record) => stateLawRecordIsCurrent(record, now));
  const covered = new Set(current.map(({ state, topic }) => `${state}:${topic}`));
  const comparable = new Set(current.flatMap((record) =>
    record.status === "rule" && record.check.kind !== "question" ? [record.state] : [],
  ));
  return {
    missingTopics: states.flatMap((state) => STATE_LAW_TOPICS
      .map(({ id }) => `${state}:${id}`)
      .filter((key) => !covered.has(key))),
    withoutComparison: states.filter((state) => !comparable.has(state)),
  };
}
