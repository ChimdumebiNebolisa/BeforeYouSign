import type { Candidate } from "@/lib/analysis/model-candidate-schema";

export type RiskLevel = "low" | "medium" | "high";

export type SupportStatus = "grounded" | "unknown" | "unsupported";

export type EvidenceRef = {
  section?: string;
  evidenceId?: string;
  page: number;
  quote: string;
  startIndex?: number;
  endIndex?: number;
  supportStatus?: SupportStatus;
};

export type FindingCategory =
  | "fees"
  | "renewal"
  | "notice"
  | "maintenance"
  | "utilities"
  | "guests"
  | "pets"
  | "subletting"
  | "termination"
  | "entry"
  | "other";

export type FindingSeverity = "minor" | "moderate" | "critical";

export type FindingProvenance = "deterministic" | "model";

export type Finding = {
  id: string;
  category: FindingCategory;
  title: string;
  severity: FindingSeverity;
  provenance?: FindingProvenance;
  explanation: string;
  whyItMatters: string;
  question?: string;
  evidence: EvidenceRef[];
};

export type ClauseInterpretation = Omit<Candidate, "refs"> & { evidence: EvidenceRef[]; warningId?: string };

export type ClauseReview = {
  clauses: ClauseInterpretation[];
  total: number;
  reviewed: number;
  incompletePages: number[];
};

export function rankedClauses(review: ClauseReview) {
  const order = { high: 0, medium: 1, routine: 2 };
  return [...review.clauses].sort((a, b) => order[a.priority] - order[b.priority]);
}

export type LeaseFact = {
  label: string;
  value: string;
  evidence?: EvidenceRef[];
  timing?: "recurring" | "one-time" | "conditional" | "unknown";
  condition?: string;
};

export type BeforeYouSignReport = {
  review?: ClauseReview;
  summary: string;
  whatYoureAgreeingTo: string[];
  riskLevel: RiskLevel;
  riskReason: string;
  moneyAndFees: LeaseFact[];
  deadlinesAndNotice: LeaseFact[];
  responsibilities: string[];
  potentialRedFlags: Finding[];
  questionsToAsk: string[];
  nextSteps: string[];
  missingOrUnclear: string[];
  disclaimer: string;
};

const FINDING_CATEGORIES = new Set<FindingCategory>([
  "fees",
  "renewal",
  "notice",
  "maintenance",
  "utilities",
  "guests",
  "pets",
  "subletting",
  "termination",
  "entry",
  "other",
]);

const SEVERITIES = new Set<FindingSeverity>(["minor", "moderate", "critical"]);
const FINDING_PROVENANCE = new Set<FindingProvenance>(["deterministic", "model"]);

function isNonEmptyString(v: unknown): v is string {
  return typeof v === "string" && v.trim().length > 0;
}
function isRiskLevel(v: unknown): v is RiskLevel {
  return v === "low" || v === "medium" || v === "high";
}

function parseEvidenceRef(v: unknown): EvidenceRef | null {
  if (!v || typeof v !== "object") {
    return null;
  }
  const o = v as Record<string, unknown>;
  if (typeof o.page !== "number" || o.page < 1 || !Number.isFinite(o.page)) {
    return null;
  }
  if (!isNonEmptyString(o.quote)) {
    return null;
  }
  const ref: EvidenceRef = { page: o.page, quote: o.quote.trim() };
  if (typeof o.section === "string") ref.section = o.section;
  if (typeof o.evidenceId === "string" && o.evidenceId.trim()) {
    ref.evidenceId = o.evidenceId.trim();
  }
  if (typeof o.startIndex === "number" && Number.isFinite(o.startIndex)) {
    ref.startIndex = o.startIndex;
  }
  if (typeof o.endIndex === "number" && Number.isFinite(o.endIndex)) {
    ref.endIndex = o.endIndex;
  }
  if (o.supportStatus === "grounded" || o.supportStatus === "unknown" || o.supportStatus === "unsupported") {
    ref.supportStatus = o.supportStatus;
  }
  return ref;
}

function parseFinding(v: unknown): Finding | null {
  if (!v || typeof v !== "object") {
    return null;
  }
  const o = v as Record<string, unknown>;
  if (!isNonEmptyString(o.id)) return null;
  if (!FINDING_CATEGORIES.has(o.category as FindingCategory)) return null;
  if (!isNonEmptyString(o.title)) return null;
  if (!SEVERITIES.has(o.severity as FindingSeverity)) return null;
  if (o.provenance !== undefined && !FINDING_PROVENANCE.has(o.provenance as FindingProvenance)) return null;
  if (!isNonEmptyString(o.explanation)) return null;
  if (!isNonEmptyString(o.whyItMatters)) return null;
  if (!Array.isArray(o.evidence)) return null;
  const evidence: EvidenceRef[] = [];
  for (let i = 0; i < o.evidence.length; i++) {
    const ref = parseEvidenceRef(o.evidence[i]);
    if (!ref) return null;
    evidence.push(ref);
  }
  return {
    id: o.id.trim(),
    category: o.category as FindingCategory,
    title: o.title.trim(),
    severity: o.severity as FindingSeverity,
    ...(o.provenance ? { provenance: o.provenance as FindingProvenance } : {}),
    explanation: o.explanation.trim(),
    whyItMatters: o.whyItMatters.trim(),
    ...(isNonEmptyString(o.question) ? { question: o.question.trim() } : {}),
    evidence,
  };
}
function parseLabeledRows(v: unknown): LeaseFact[] | null {
  if (!Array.isArray(v)) return null;
  const out: LeaseFact[] = [];
  for (let i = 0; i < v.length; i++) {
    const row = v[i];
    if (!row || typeof row !== "object") return null;
    const o = row as Record<string, unknown>;
    if (!isNonEmptyString(o.label) || !isNonEmptyString(o.value)) return null;
    const item: LeaseFact = {
      label: o.label.trim(),
      value: o.value.trim(),
    };
    if (o.timing !== undefined) {
      if (o.timing !== "recurring" && o.timing !== "one-time" &&
        o.timing !== "conditional" && o.timing !== "unknown") return null;
      item.timing = o.timing;
    }
    if (o.condition !== undefined) {
      if (!isNonEmptyString(o.condition)) return null;
      item.condition = o.condition.trim();
    }
    if (o.evidence !== undefined) {
      if (!Array.isArray(o.evidence)) return null;
      const ev: EvidenceRef[] = [];
      for (let j = 0; j < o.evidence.length; j++) {
        const ref = parseEvidenceRef(o.evidence[j]);
        if (!ref) return null;
        ev.push(ref);
      }
      item.evidence = ev;
    }
    out.push(item);
  }
  return out;
}

function parseStringArray(v: unknown, allowEmpty = true): string[] | null {
  if (!Array.isArray(v)) return null;
  const out: string[] = [];
  for (let i = 0; i < v.length; i++) {
    if (!isNonEmptyString(v[i])) return null;
    out.push((v[i] as string).trim());
  }
  if (!allowEmpty && out.length === 0) return null;
  return out;
}

function parseReview(raw: unknown): ClauseReview | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  if (!Array.isArray(r.clauses) || !r.clauses.length || typeof r.total !== "number" ||
    typeof r.reviewed !== "number" || !Array.isArray(r.incompletePages) ||
    !r.incompletePages.every(Number.isSafeInteger)) return null;
  const clauses: ClauseInterpretation[] = [];
  for (const c of r.clauses) {
    if (!c || !["high", "medium", "routine"].includes(c.priority) ||
      ![c.title, c.meaning].every(isNonEmptyString) || typeof c.impact !== "string" || typeof c.question !== "string" ||
      !Array.isArray(c.evidence) || !c.evidence.length) return null;
    const evidence: EvidenceRef[] = [];
    for (const entry of c.evidence) {
      const ref = parseEvidenceRef(entry);
      if (!ref || ref.supportStatus !== "grounded" || !ref.evidenceId ||
        ref.startIndex === undefined || ref.endIndex === undefined) return null;
      evidence.push(ref);
    }
    clauses.push({ ...c, evidence });
  }
  return { clauses, total: r.total, reviewed: r.reviewed, incompletePages: r.incompletePages };
}

export function parseBeforeYouSignReportJson(raw: unknown): BeforeYouSignReport | null {
  if (!raw || typeof raw !== "object") {
    return null;
  }
  const o = raw as Record<string, unknown>;

  if (!isNonEmptyString(o.summary)) return null;
  const whatYoureAgreeingTo = parseStringArray(o.whatYoureAgreeingTo, true);
  if (!whatYoureAgreeingTo) return null;
  if (!isRiskLevel(o.riskLevel)) return null;
  if (!isNonEmptyString(o.riskReason)) return null;

  const moneyAndFees = parseLabeledRows(o.moneyAndFees);
  if (!moneyAndFees) return null;
  const deadlinesAndNotice = parseLabeledRows(o.deadlinesAndNotice);
  if (!deadlinesAndNotice) return null;

  const responsibilities = parseStringArray(o.responsibilities, true);
  if (!responsibilities) return null;

  if (!Array.isArray(o.potentialRedFlags)) return null;
  const potentialRedFlags: Finding[] = [];
  for (let i = 0; i < o.potentialRedFlags.length; i++) {
    const f = parseFinding(o.potentialRedFlags[i]);
    if (!f) return null;
    potentialRedFlags.push(f);
  }

  const questionsToAsk = parseStringArray(o.questionsToAsk, true);
  if (!questionsToAsk) return null;
  const nextSteps = parseStringArray(o.nextSteps, true);
  if (!nextSteps) return null;

  const missingOrUnclear = parseStringArray(o.missingOrUnclear, true);
  if (!missingOrUnclear) return null;
  if (!isNonEmptyString(o.disclaimer)) return null;
  const review = parseReview(o.review);
  if (o.review !== undefined && !review) return null;

  return {
    ...(review ? { review } : {}),
    summary: o.summary.trim(),
    whatYoureAgreeingTo,
    riskLevel: o.riskLevel,
    riskReason: o.riskReason.trim(),
    moneyAndFees,
    deadlinesAndNotice,
    responsibilities,
    potentialRedFlags,
    questionsToAsk,
    nextSteps,
    missingOrUnclear,
    disclaimer: o.disclaimer.trim(),
  };
}
