import type { buildReview, ReviewItem } from "@/lib/review";

type Review = ReturnType<typeof buildReview>;
export type Topic = { title: string; text: string; ids: string[] };
export type LeaseBrief = { intro: string; topics: Topic[]; suggestions: string[] };

function category(item: ReviewItem) {
  const title = item.title;
  if (/assistance|children|family|discriminat/i.test(title)) return "Who can live with you";
  if (/lock|belongings|utility|utilities|doors|entry|inspection|access/i.test(title)) return "Access to your home";
  if (/repair|maintenance|damage|insurance/i.test(title)) return "Repairs and insurance";
  if (/renew|move.out|notice|leaving|terminat|ending|exit/i.test(title)) return "Moving out and renewing";
  if (/rent|money|deposit|discount|charge|payment|fee|cost/i.test(title)) return "Extra costs";
  if (/waiver|claim|dispute|eviction|complaint|reporting|legal|court|trial|rights/i.test(title)) return "Your rights in a dispute";
  return "Other risks";
}

export function risks(model: Review) {
  return model.priority.filter(item => item !== model.overview);
}

// A missing, duplicated or unknown reference must never make a warning disappear.
export function topicsFor(model: Review, brief?: LeaseBrief) {
  const remaining = new Map(risks(model).map(item => [item.id, item]));
  const groups: { title: string; text: string; items: ReviewItem[] }[] = [];
  for (const topic of brief?.topics ?? []) {
    if (!topic.ids.length || !topic.ids.every(id => remaining.has(id))) continue;
    const items = topic.ids.map(id => remaining.get(id)!);
    groups.push({ ...topic, items });
    for (const id of topic.ids) remaining.delete(id);
  }
  const buckets = new Map<string, ReviewItem[]>();
  for (const item of remaining.values()) {
    const name = category(item);
    const bucket = buckets.get(name) ?? [];
    bucket.push(item);
    buckets.set(name, bucket);
  }
  for (const [name, items] of buckets) {
    const sentences = items.map(item => [item.meaning, item.impact].filter(Boolean).join(" "));
    groups.push({ title: items.length === 1 ? items[0].title : name,
      text: [...new Set(sentences)].join(" "), items });
  }
  return groups.sort((a, b) => Math.max(...b.items.map(i => i.priority)) - Math.max(...a.items.map(i => i.priority)));
}

export function everyday(model: Review) {
  return [...model.responsibilities, ...model.other].filter(i => i.refs.length && !i.unavailable &&
    !i.fact && !i.law && !model.priority.some(risk => risk.refs.some(ref => i.refs.some(source =>
      source.page === ref.page && source.startIndex! < ref.endIndex! && ref.startIndex! < source.endIndex!))) && i.meaning.length <= 170 &&
    !/heading|signature|automated|reviewer|ai-selected/i.test(i.title) &&
    /guest|smok|quiet|parking|insurance|utilities|pets?|animal|security device|key|sublet|trash|laundry/i.test(i.title))
    .slice(0, 4);
}

export function suggestionsFor(model: Review) {
  const terms = model.findings.flatMap(i => i.refs.map(r => r.quote)).join(" ");
  const questions: string[] = [];
  if (/\bguests?\b/i.test(terms)) questions.push("Can someone stay over for a week?");
  if (/\b(pets?|animals?)\b/i.test(terms)) questions.push("Can I bring a dog?");
  if (/early|terminat|renew/i.test(terms)) questions.push("What if I move out early?");
  if (/late|discount/i.test(terms)) questions.push("What happens if I pay late?");
  return [...questions, "What do I need to pay before moving in?", "When should I give notice?"].slice(0, 3);
}

// Only total amounts explicitly payable before or at move-in. A deposit alone
// or an ordinary monthly payment is not evidence of a move-in deadline.
export function moveInSubtotal(costs: ReviewItem[]) {
  const due = costs.filter(item => !item.uncertain && /^\$[\d,]+(?:\.\d\d)?$/.test(item.fact?.value ?? "") &&
    !/pet|late|guest|return|clean|discount/i.test(item.title) &&
    item.refs.some(r => /(?:due|payable|must pay|shall pay) (?:at|upon|before|on) (?:signing|move[- ]?in)/i.test(r.quote)
      && !/\bif\b/i.test(r.quote) && r.quote.match(/\$/g)?.length === 1));
  if (due.length < 2) return;
  const cents = due.reduce((sum, row) => sum + Math.round(Number(row.fact!.value.replace(/[$,]/g, "")) * 100), 0);
  return { amount: (cents / 100).toLocaleString("en-US", { style: "currency", currency: "USD" }), due };
}
