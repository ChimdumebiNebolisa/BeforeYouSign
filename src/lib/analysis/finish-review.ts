import { risks, type LeaseBrief } from "@/lib/lease-brief";
import { buildReview } from "@/lib/review";
import type { AnalysisSuccessResponse } from "./pipeline/types";
import { aiReviewConfigured } from "./shared-admission";
import { askModel, numbers, objectSchema, signedLease, str } from "./lease-assistant";
import { containsBannedWording } from "./model-safety";

const write = `Turn the verified findings into ONE explanation for a first-time renter who has a minute.
intro: 1-2 short sentences naming the biggest concrete risks. No numbers or verdict. No generic warnings.
topics: Group all the numbered risks into 3-6 everyday topics (fewer or more if needed).
Each risk number belongs to ONE topic, including repeats. Merge duplicates by consequence even across passages.
Use short concrete titles. Each text should read like a friend explaining it to a 12-year-old.
Aim for 30-45 words per topic. Use you. No legal jargon or semicolons. Skip advice, filler and questions.
Preserve each distinct serious consequence, trigger, exception, deadline, calculation example and meaningful charge.
Use exact amounts. Costs and rent conflicts already appear separately. No need to repeat those unless explaining a penalty.
Keep lockouts, taking belongings, family and disability restrictions, military or safety exceptions explicit when present.
Do not state what the law allows. Describe the lease, not legal conclusions. Keep sources out of prose.
suggestions: 3 different questions in the renter's voice about real-life scenarios this lease helps answer, under 10 words each.`;

const check = `Audit the proposed renter summary using the numbered findings and their original excerpts.
Return the 1-based topic positions with any unsupported assertion, incorrect number, misleading simplification, or uncited risk.
Return missing risk numbers whose specific consequences are absent from the topic claiming them, even if its topic is related.
Duplicates may share one sentence. The cost table and rent conflict already appear. Do not require repetition or legal commentary.
Accept intro only if fully supported and it does not suggest a complete review, safety or a signing decision.`;

function safe(value: unknown, limit: number): value is string {
  return typeof value === "string" && !!value.trim() && value.length <= limit &&
    !containsBannedWording(value) && !/https?:|www.|automated reviewer/i.test(value);
}

export async function finishReview(receipt: AnalysisSuccessResponse, parent: AbortSignal) {
  if (!aiReviewConfigured()) return;
  receipt.askToken = signedLease(JSON.stringify(receipt.extractedPages.map(p => [p.page, p.text])), receipt.stateCode);
  if (!receipt.report?.review) return;
  const model = buildReview(receipt);
  const items = risks(model);
  if (!items.length || items.length > 100) return;
  const signal = AbortSignal.any([parent, AbortSignal.timeout(24_000)]);
  const findings = items.map((i, n) => [n + 1, i.title, i.meaning, i.impact, i.refs.map(r => r.quote)]);
  const data = { findings, costs: model.costs.map(i => [i.title, i.fact?.value]), conflict: model.summary };
  const draft = await askModel("renter_summary", {
    intro: str, topics: { type: "array", items: objectSchema({ title: str, text: str, risks: numbers }) },
    suggestions: { type: "array", items: str },
  }, write, data, signal, 2300);
  if (!draft || !Array.isArray(draft.topics)) return;
  const verdict = await askModel("check_summary", {
    rejectedTopics: numbers, missingRisks: numbers, acceptIntro: { type: "boolean" },
  }, check, { ...data, draft }, signal);
  if (!verdict || !Array.isArray(verdict.rejectedTopics) || !Array.isArray(verdict.missingRisks)) return;
  const rejected = new Set(verdict.rejectedTopics);
  const missing = new Set(verdict.missingRisks);
  const brief: LeaseBrief = {
    intro: verdict.acceptIntro === true && safe(draft.intro, 260) ? draft.intro : "",
    topics: [],
    suggestions: Array.isArray(draft.suggestions) ? draft.suggestions.filter(q => safe(q, 95) && q.endsWith("?")).slice(0, 3) : [],
  };
  for (const [index, t] of draft.topics.entries()) {
    if (!t || rejected.has(index + 1) || !safe(t.text, 760) || !safe(t.title, 70) || !Array.isArray(t.risks)) continue;
    const ids = new Set<string>();
    for (const n of t.risks) {
      if (Number.isInteger(n) && items[n - 1] && !missing.has(n)) ids.add(items[n - 1].id);
    }
    if (ids.size) brief.topics.push({ title: t.title, text: t.text, ids: [...ids] });
  }
  receipt.brief = brief;
}
