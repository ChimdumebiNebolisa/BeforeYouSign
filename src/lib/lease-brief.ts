import { factValue, type buildReview, type ReviewItem } from "@/lib/review";

type Review = ReturnType<typeof buildReview>;
export type Topic = { title: string; text: string; ids: string[] };
export type LeaseBrief = { intro: string; topics: Topic[]; suggestions: string[] };

export function cleanMoney(text: string) {
  return text.replace(/(\$[\d,]+)\.00\b/g, "$1");
}

// These two risks are fully explained in the table, including their triggers.
function inTable(item: ReviewItem, model: Review) {
  return model.costs.includes(item) && (item.title === "Daily late charge" ||
    (item.title === "Overnight guest charge" && !!item.fact?.condition));
}

export function risks(model: Review) {
  return model.priority.filter(item => item !== model.overview && !inTable(item, model));
}

export function quickCosts(model: Review) {
  const { costs, deadlines, overview } = model;
  const daily = costs.filter(i => i.title === "Daily late charge");
  const late = costs.filter(i => i.title === "Late fee");
  const combine = daily.length === 1 && late.length === 1 && !daily[0].fact?.condition && !late[0].fact?.condition;
  const rows = costs.flatMap(item => {
    const fact = item.fact!;
    if (item.title === "Monthly rent discount" && overview?.meaning.includes(fact.value)) return [];
    if (combine && item === daily[0]) return [];
    let label = item.title;
    let value = factValue(fact);
    let refs = item.refs;
    let note = fact.condition ?? "";
    if (combine && item === late[0]) {
      value += " + " + daily[0].fact!.value + "/day";
      refs = refs.concat(daily[0].refs);
    } else if (label === "Daily late charge") value += "/day";
    if (label === "Returned payment fee" && note.startsWith("If your payment bounces")) note = "";
    if (label === "Cleaning fee" && note.includes("spotless")) {
      label = "Cleaning (even if spotless)";
      note = "";
    }
    if (label === "Overnight guest charge" && note) {
      label = note.replace(/^If a guest stays more than (\d+) nights in a calendar month$/, "Guest over $1 nights/month");
      note = "It’s unclear which nights count.";
    }
    if (note.startsWith("Another part says some pets")) {
      label = "Pets";
      value = cleanMoney(item.meaning.replace("One section charges ", "").replace(" a month", "/month").replace(". Another allows some pets for free.", " or free for some pets"));
      note = "Pet rules disagree.";
    }
    return [{ ...item, label, value: cleanMoney(value), note: cleanMoney(note), refs }];
  });
  const dates = deadlines.filter(i => /^Lease (start|end)$/.test(i.title));
  const milestones = deadlines.filter(i =>
    (i.title === "Rent due" && i.fact?.condition !== "The due dates disagree.") ||
    (/^(Renewal notice|Move-out notice|Termination notice)$/.test(i.title) && !model.priority.includes(i)));
  for (const item of [...dates, ...milestones]) {
    rows.push({ ...item, label: item.title, value: item.fact!.value, note: item.fact!.condition ?? "" });
  }
  return rows;
}

function category(item: ReviewItem) {
  const title = item.title;
  if (/lockout|belongings|utility|utilities|doors|entry|inspection|access|remaining rent/i.test(title)) return "Your home";
  if (/assistance|children|family|discriminat|animal|pet\b|guest/i.test(title)) return "Who can stay";
  if (/dispute|eviction|complaint|reporting|legal|court|trial|rights|appeal|mistakes|liability/i.test(title)) return "Disputes";
  if (/renew|move.out|notice|leaving|terminat|ending|exit|deposit/i.test(title)) return "Moving out";
  if (/repair|maintenance|damage|insurance|rent|money|discount|charge|payment|fee|cost/i.test(title)) return "Your costs";
  return "Other risks";
}

// Apply short wording only to recognized facts. Unknown risks keep their full
// explanation, even when that puts the review over its reading budget.
export function shortWarning(item: ReviewItem) {
  const quote = item.refs.map(r => r.quote).join(" ").replace(/\s+/g, " ");
  const law = item.law?.topic;
  const age = quote.match(/no child under (?:the age of )?(\d+) may reside/i);
  if (law === "families" && age) return "The lease bans kids under " + age[1] + ".";
  if (law === "assistance_animals" && /(?:fee|rent)/i.test(quote)) return "One section charges for assistance animals.";
  if (law === "lockouts" && /breaches any provision/i.test(quote)) {
    return "Break any rule and your landlord says they can lock you out" +
      (/remove exterior doors/i.test(quote) ? " and remove doors" : "") + (/without further notice/i.test(quote) ? " without further notice." : ".");
  }
  if (law === "personal_property" && /seize and sell/i.test(quote)) {
    return "They claim they can seize and sell your belongings" + (/medical equipment/i.test(quote) ? ", even medical equipment" : "") + ".";
  }
  if (law === "early_exit" && /any reason/i.test(quote) && /military/i.test(quote) && /family violence/i.test(quote))
    return "It bars leaving early even for family violence or military orders.";
  if (law === "repairs" && /all repairs.*whatever the cause/i.test(quote)) return "You pay for repairs even when nothing was your fault.";
  if (law === "utility_shutoffs" && /any amount.*unpaid/i.test(quote)) return "Any unpaid bill could get utilities cut off.";
  const days = quote.match(/within (\d+) days after surrender/i);
  if (law === "security_deposits" && days) return "Deposit refunds can take " + days[1] + " days after move-out.";
  if (item.id.startsWith("repayment-") && /late even once/i.test(quote) && /ends the lease early/i.test(quote)) {
    const example = item.impact.match(/owe (\$[\d,.]+)\.$/);
    return "Pay late once or leave early and you pay back all discounts" +
      (example ? " (" + example[1] + " after six discounted months)." : " immediately.");
  }
  if (item.fact && item.title === "Deposit refund notice" && /forfeit.*entire deposit/i.test(quote))
    return "Miss the " + item.fact.value.replace(/ days$/i, "-day") + " notice deadline and lose your deposit.";
  if (item.fact && item.title === "Notice to vacate") return item.meaning;
  if (item.id.startsWith("term-")) {
    switch (item.title) {
      case "Entry without warning": return "Your landlord can enter unannounced." +
        (/may not be present during an inspection unless/i.test(quote) ? " You need permission to attend inspections." : "");
      case "All remaining rent at once": return "You could owe all remaining rent at once.";
      case "Rent increases": return /continued occupancy is acceptance/i.test(quote) ? "Stay and you accept changes, even rent hikes." : undefined;
      case "Your notice needs a signature": return /certified mail/i.test(quote) ? "Your notices need certified mail and your landlord’s signature." : undefined;
      case "Paying for the landlord’s mistakes": return "You could pay for damage your landlord caused.";
      case "Your landlord’s legal bills": return /whether or not|regardless of/i.test(quote) ? "You pay their lawyer even if they lose." : undefined;
      case "Challenging an eviction": return /trial by jury/i.test(quote) ? "You give up jury trials and eviction appeals." : "You give up eviction appeals.";
      case "Reporting problems":
        if (/joining a tenant organization/i.test(quote) && /negative review/i.test(quote))
          return "Reporting problems to officials, joining a tenant group or posting a bad review counts as breaking the lease.";
    }
  }
}

// Keep a source for each consequence, even when two share the same sentence.
export function topicsFor(model: Review, brief?: LeaseBrief) {
  const remaining = new Map(risks(model).map(item => [item.id, item]));
  const groups = new Map<string, { title: string; lines: Set<string>; items: ReviewItem[] }>();
  function add(title: string, text: string, items: ReviewItem[]) {
    const group = groups.get(title) ?? { title, lines: new Set<string>(), items: [] as ReviewItem[] };
    group.lines.add(cleanMoney(text));
    group.items.push(...items);
    groups.set(title, group);
    for (const item of items) remaining.delete(item.id);
  }
  for (const topic of brief?.topics ?? []) {
    if (!topic.ids.length || new Set(topic.ids).size !== topic.ids.length || !topic.ids.every(id => remaining.has(id))) continue;
    const items = topic.ids.map(id => remaining.get(id)!);
    add(topic.title, topic.text, items);
  }
  for (const item of remaining.values()) {
    const bucket = category(item);
    const title = model.priority.length <= 3 ? item.title : bucket;
    add(title, shortWarning(item) ?? [item.meaning, item.impact].filter(Boolean).join(" "), [item]);
  }
  return [...groups.values()].map(({ title, items, lines }) => ({ title, items, text: [...lines].join(" ") }))
    .sort((a, b) => Math.max(...b.items.map(i => i.priority)) - Math.max(...a.items.map(i => i.priority)));
}

export function suggestionsFor(model: Review) {
  const terms = model.findings.flatMap(i => i.refs.map(r => r.quote)).join(" ");
  const questions: string[] = [];
  if (/\bguests?\b/i.test(terms)) questions.push("Guests for a week?");
  if (/\b(pets?|animals?)\b/i.test(terms)) questions.push("Can I bring a dog?");
  if (/early|terminat|renew/i.test(terms)) questions.push("Moving out early?");
  if (/late|discount/i.test(terms)) questions.push("Paying late?");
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
