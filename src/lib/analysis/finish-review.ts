import { risks, shortWarning, type LeaseBrief } from "@/lib/lease-brief";
import { buildReview } from "@/lib/review";
import type { AnalysisSuccessResponse } from "./pipeline/types";
import { aiReviewConfigured } from "./shared-admission";
import { askModel, numbers, objectSchema, signedLease, str } from "./lease-assistant";
import { containsBannedWording } from "./model-safety";

const write = `Explain this lease to a friend reading on a phone. They have one minute.
Skip the recap. Put each numbered risk in exactly one topic. Combine related consequences and repeated findings in the same sentence.
Aim for 90 words across ALL topics, usually 4-6 headings of 1-3 words and 12-22 words each. Use fewer if you can.
Say "you" and "your landlord". Use everyday verbs, contractions and short sentences. Skip filler, jargon, advice and questions.
Name what triggers each penalty, what happens and any important deadline, exception or example. Keep serious risks even if that takes more words.
Costs and conflicting terms are already visible. Don’t repeat the table. Describe the lease’s claims without deciding what’s legal.
suggestions: 3 real questions someone could ask about this lease, 3-5 words each.`;

const check = `Check the draft against the numbered findings and original passages. Keep accurate sentences. Fix errors briefly.
Keep it readable in a minute. Aim for 90 words TOTAL across 4-6 small groups. Merge duplicates and use a common subject for related actions.
Keep every distinct serious consequence, including triggers, deadlines, exceptions and calculations. E.g. "Break a rule and your landlord says they can change the locks and take your things."
Do not repeat the cost table or resolve conflicting terms. Keep restrictions on children, assistance animals and early exit explicit when present.
Use "give up", "leave", "pay for", "pay back" instead of waive, vacate, indemnity or concession. No lectures or legal conclusions.
Each topic must cite exactly the finding numbers it explains in risks. Use every number once. Omit a number if unsure so its original warning returns. No citations in prose.`;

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
  const items = risks(model);
  if (!items.length || items.length > 100) return;
  const signal = AbortSignal.any([parent, AbortSignal.timeout(30_000)]);
  const findings = items.map((i, n) => [n + 1, i.title, shortWarning(i) ?? [i.meaning, i.impact].join(" ")]);
  const passages = items.map((i, n) => [n + 1, i.refs.map(r => r.quote)]);
  const data = { findings, costs: model.costs.map(i => [i.title, i.fact?.value, i.uncertain ? i.meaning : ""]), conflict: model.summary };
  const draft = await askModel("renter_summary", {
    topics: { type: "array", items: objectSchema({ title: str, text: str, risks: numbers }) },
    suggestions: { type: "array", items: str },
  }, write, data, signal, 2300);
  if (!draft || !Array.isArray(draft.topics)) return;
  const verdict = await askModel("check_summary", {
    topics: { type: "array", items: objectSchema({ title: str, text: str, risks: numbers }) },
  }, check, { ...data, passages, draft }, signal, 2300);
  if (!verdict || !Array.isArray(verdict.topics)) return;
  const used = new Set<number>();
  const brief: LeaseBrief = {
    intro: "",
    topics: [],
    suggestions: Array.isArray(draft.suggestions) ? draft.suggestions.filter(q => safe(q, 95) && q.endsWith("?")).slice(0, 3) : [],
  };
  for (const t of verdict.topics) {
    if (!t || !safe(t.text, 760) || !safe(t.title, 70) || !Array.isArray(t.risks)) continue;
    const allowed = new Set<number>();
    for (const n of t.risks) {
      if (!Number.isInteger(n) || !findings[n - 1]) continue;
      for (const amount of amounts(JSON.stringify([findings[n - 1], passages[n - 1]]))) allowed.add(amount);
    }
    if (amounts(t.text + " " + t.title).some(a => !allowed.has(a))) continue;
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
