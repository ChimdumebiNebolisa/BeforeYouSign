import { needsExplanation, quickCosts, risks, shortWarning, type LeaseBrief } from "@/lib/lease-brief";
import { buildReview } from "@/lib/review";
import type { AnalysisSuccessResponse } from "./pipeline/types";
import { aiReviewConfigured } from "./shared-admission";
import { askModel, numbers, objectSchema, signedLease, str } from "./lease-assistant";
import { materialTerms } from "./model-prompt";
import { requirements } from "./review-requirements";
import { containsBannedWording } from "./model-safety";

const write = `You're texting a friend who uploaded a lease. They will spend a minute on it.
Only explain the numbered findings. The app already shows the other risks in alreadyShown. Keep each heading very short. No "Other terms".
The screen fits about 100 words split across all topics. Each topic gets one line (12-20 words). Use the same subject for related actions. Avoid "it" and "they" if unclear. Merge repeated findings.
Example tone: "Pay late once and you owe every past discount ($300 after six months)." Never use example facts.
Name each serious consequence and trigger. Preserve deadlines, key exceptions and repayment examples. Prefer "you" and everyday words.
Skip advice, general warnings, citations and any cost or conflict already in the table. No semicolons or legal opinions.
Assign every risk number to exactly one topic. Include 3 short, complete questions a renter would ask about real scenarios.`;

const check = `Verify the draft using the numbered passages. Return the shortest accurate version of each topic.
Your entire explanation must fit on a phone. Each topic gets 1 short heading and one line, aim for 16 words.
Explain what happens to "you". Combine related consequences. Use everyday verbs. Avoid legal jargon and semicolons.
No topic should exceed 24 words. Do NOT expand with background from the passages. They are for checking facts only. Correct misleading wording.
Do not repeat alreadyShown, costs, deadlines or conflicts already in the table. Do keep each distinct serious risk, triggers, exceptions and calculations. Keep medical equipment, restrictions on children, assistance animals and exceptions for safety or military service explicit if present.
Put each finding number exactly once in the risks array of the topic that explains it. Omit unverifiable numbers so the source warning returns.
Describe the lease without deciding what is lawful. No citations in the prose.`;

function amounts(text: string) {
  return (text.match(/\$\s*\d[\d,]*(?:\.\d+)?/g) ?? []).map(a => Number(a.replace(/[$,\s]/g, "")));
}

function safe(value: unknown, limit: number): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= limit &&
    !containsBannedWording(value) && !/https?:|www\.|automated reviewer/i.test(value);
}

export async function finishReview(receipt: AnalysisSuccessResponse, parent: AbortSignal) {
  if (!aiReviewConfigured()) return;
  receipt.askToken = signedLease(JSON.stringify(receipt.extractedPages.map(p => [p.page, p.text])), receipt.stateCode);
  if (!receipt.report?.review) return;
  const model = buildReview(receipt);
  const all = risks(model);
  const items = all.filter(i => needsExplanation(i, model));
  if (!items.length || items.length > 100) return;
  const signal = AbortSignal.any([parent, AbortSignal.timeout(30_000)]);
  const findings = items.map((i, n) => [n + 1, i.title, i.meaning, i.impact]);
  const passages = items.map((i, n) => [n + 1, i.refs.map(r => r.quote)]);
  const data = { findings, alreadyShown: all.filter(i => !items.includes(i)).map(i => shortWarning(i) ?? i.meaning),
    table: quickCosts(model).map(i => [i.label, i.value, i.note]), conflict: model.summary };
  const draft = await askModel("renter_summary", {
    topics: { type: "array", items: objectSchema({ title: str, text: str, risks: numbers }) },
    suggestions: { type: "array", items: str },
  }, write, data, signal, 2300, receipt.groundingSummary?.usage);
  if (!draft || !Array.isArray(draft.topics)) return;
  const verdict = await askModel("check_summary", {
    topics: { type: "array", items: objectSchema({ title: str, text: str, risks: numbers }) },
  }, check, { ...data, passages, draft }, signal, 2300, receipt.groundingSummary?.usage);
  if (!verdict || !Array.isArray(verdict.topics)) return;
  const used = new Set<number>();
  const brief: LeaseBrief = {
    intro: "",
    topics: [],
    suggestions: Array.isArray(draft.suggestions) ? draft.suggestions.filter(q => safe(q, 95) && q.endsWith("?")).slice(0, 3) : [],
  };
  for (const t of verdict.topics) {
    if (!t || !safe(t.text, 280) || !safe(t.title, 70) || !Array.isArray(t.risks)) continue;
    if (!t.risks.length || new Set(t.risks).size !== t.risks.length ||
      t.risks.some((n: number) => !Number.isInteger(n) || !items[n - 1] || used.has(n))) continue;
    const allowed = new Set<number>();
    for (const n of t.risks) {
      if (!Number.isInteger(n) || !findings[n - 1]) continue;
      for (const amount of amounts(JSON.stringify([findings[n - 1], passages[n - 1]]))) allowed.add(amount);
    }
    if (amounts(t.text + " " + t.title).some(a => !allowed.has(a))) continue;
    const summary = t.title + " " + t.text;
    const preserved = t.risks.every((n: number) => {
      const item = items[n - 1];
      const original = item.meaning + " " + item.impact;
      return amounts(original).every(a => amounts(summary).includes(a)) &&
        materialTerms(original).filter(term => !term.startsWith("$")).every(term => summary.includes(term)) &&
        item.refs.every(r => requirements(r.quote).every(c => !c.required.test(original) || c.required.test(summary)));
    });
    if (!preserved) continue;
    const ids = new Set<string>();
    for (const n of t.risks) {
      if (Number.isInteger(n) && items[n - 1] && !used.has(n)) {
        ids.add(items[n - 1].id);
        used.add(n);
      }
    }
    if (ids.size) brief.topics.push({ title: t.title, text: t.text.replace(/\s*[(\[]\d+(?:,\s*\d+)+[)\]]/g, ""), ids: [...ids] });
  }
  receipt.brief = brief;
}
