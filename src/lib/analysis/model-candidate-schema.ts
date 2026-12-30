export const priorities = ["high", "medium", "routine"] as const;

export type Candidate = {
  refs: number[];
  priority: typeof priorities[number];
  title: string;
  meaning: string;
  impact: string;
  question: string;
};

const indexes = { type: "array", items: { type: "integer", minimum: 1 } };
const prose = { type: "string" };

export const interpretationSchema = {
  type: "object", additionalProperties: false,
  properties: {
    clauses: {
      type: "array", maxItems: 72,
      items: {
        type: "object", additionalProperties: false,
        properties: {
          refs: { ...indexes, minItems: 1, maxItems: 16 },
          priority: { type: "string", enum: priorities },
          title: prose, meaning: prose, question: prose,
        },
        required: ["refs", "priority", "title", "meaning", "question"],
      },
    },
  },
  required: ["clauses"],
};

export const verificationSchema = {
  type: "object", additionalProperties: false,
  properties: {
    accepted: indexes, nonTerms: indexes,
    sameIssue: {
      type: "array", items: {
        type: "object", additionalProperties: false,
        properties: { draft: { type: "integer", minimum: 1 }, warning: { type: "integer", minimum: 1 } },
        required: ["draft", "warning"],
      },
    },
  },
  required: ["accepted", "nonTerms", "sameIssue"],
};

function validIndexes(value: unknown): value is number[] {
  return Array.isArray(value) && value.every((n) => Number.isSafeInteger(n) && n > 0);
}

export function parseCandidates(value: unknown): Candidate[] | null {
  if (!value || typeof value !== "object" || !("clauses" in value) || Object.keys(value).length !== 1 ||
    !Array.isArray(value.clauses) || value.clauses.length > 72) return null;
  const valid: Candidate[] = [];
  for (const item of value.clauses) {
    if (!item || typeof item !== "object" || Object.keys(item).length !== ("impact" in item ? 6 : 5) ||
      !validIndexes(item.refs) || !item.refs.length || item.refs.length > 16 ||
      !priorities.includes(item.priority) ||
      ![item.title, item.meaning, item.impact ?? "", item.question].every((v) => typeof v === "string" && v.length <= 1000) ||
      !item.title.trim() || !item.meaning.trim()) continue;
    valid.push({ ...item, impact: item.impact ?? "" });
  }
  return valid.length || !value.clauses.length ? valid : null;
}

export function parseVerification(value: unknown) {
  if (!value || typeof value !== "object" || Object.keys(value).length !== ("sameIssue" in value ? 3 : 2) ||
    !("accepted" in value) || !("nonTerms" in value) ||
    !validIndexes(value.accepted) || !validIndexes(value.nonTerms)) return null;
  const matches = "sameIssue" in value ? value.sameIssue : [];
  if (!Array.isArray(matches) || !matches.every(m => m && validIndexes([m.draft, m.warning]))) return null;
  return { accepted: value.accepted, nonTerms: value.nonTerms, sameIssue: matches as { draft: number; warning: number }[] };
}
