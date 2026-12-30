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
Use at most 32 words per topic. Use you. No legal jargon or semicolons. Skip advice, filler and questions.
Preserve each distinct serious consequence, trigger, exception, deadline, calculation example and meaningful charge.
Use exact amounts. Costs and rent conflicts already appear separately. No need to repeat those unless explaining a penalty.
Keep lockouts, taking belongings, family and disability restrictions, military or safety exceptions explicit when present.
Do not state what the law allows. Describe the lease, not legal conclusions. Keep sources out of prose.
suggestions: 3 different questions in the renter's voice about real-life scenarios this lease helps answer, under 10 words each.`;

const check = `Independently verify and edit the draft using the original excerpts and numbered findings.
Return the FINAL checked topics. Correct misleading simplifications, remove unsupported claims and supply missing penalties.
Keep each distinct serious consequence, including triggers, important amounts and deadlines. Each text should have 2 or 3 short sentences. Target 25-32 words per topic and 180 words TOTAL.
This is a quick read on a phone. Use direct language like "If you break a rule, your landlord says they can lock you out."
Say "break a rule", "give up", "leave", "pay for", "pay back" instead of breach, waive, vacate, indemnity or concession.
Keep important triggers and deadlines. Omit example lists and amounts already in the cost table. Do not claim a disputed fee is definite.
Use 4 to 6 short everyday headings and plain second-person sentences. Merge duplicates, including repeats across pages.
Each topic's risks array MUST contain the exact finding numbers it explains. Include every number exactly once.
If you cannot verify a particular risk, omit its number so the original warning will be restored automatically.
Never put finding numbers or citations in prose. No legal opinions. Do not repeat costs or conflicts already in the table.
Never label terms illegal. Explain restrictions as lease claims. No jargon such as relet, surrender, accelerate or indemnify.
Accept the draft intro only if supported. A topic must not include a statement the cited findings cannot support.`;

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
  const findings = items.map((i, n) => [n + 1, i.title, i.meaning, i.impact, i.refs.map(r => r.quote)]);
  const data = { findings, costs: model.costs.map(i => [i.title, i.fact?.value, i.uncertain ? i.meaning : ""]), conflict: model.summary };
  const draft = await askModel("renter_summary", {
    intro: str, topics: { type: "array", items: objectSchema({ title: str, text: str, risks: numbers }) },
    suggestions: { type: "array", items: str },
  }, write, data, signal, 2300);
  if (!draft || !Array.isArray(draft.topics)) return;
  const verdict = await askModel("check_summary", {
    topics: { type: "array", items: objectSchema({ title: str, text: str, risks: numbers }) }, acceptIntro: { type: "boolean" },
  }, check, { ...data, draft }, signal, 2300);
  if (!verdict || !Array.isArray(verdict.topics)) return;
  const used = new Set<number>();
  const brief: LeaseBrief = {
    intro: verdict.acceptIntro === true && safe(draft.intro, 260) && !amounts(draft.intro).length ? draft.intro : "",
    topics: [],
    suggestions: Array.isArray(draft.suggestions) ? draft.suggestions.filter(q => safe(q, 95) && q.endsWith("?")).slice(0, 3) : [],
  };
  for (const t of verdict.topics) {
    if (!t || !safe(t.text, 760) || !safe(t.title, 70) || !Array.isArray(t.risks)) continue;
    const allowed = new Set<number>();
    for (const n of t.risks) {
      if (!Number.isInteger(n) || !findings[n - 1]) continue;
      for (const amount of amounts(JSON.stringify(findings[n - 1]))) allowed.add(amount);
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
