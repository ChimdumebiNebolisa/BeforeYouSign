import { factValue, samePassage, type buildReview, type ReviewItem } from "@/lib/review";

type Review = ReturnType<typeof buildReview>;
export type Topic = { title: string; text: string; ids: string[] };
export type LeaseBrief = { intro: string; topics: Topic[]; suggestions: string[] };

export function cleanMoney(text: string) {
  return text.replace(/(\$[\d,]+)\.00\b/g, "$1");
}

// Show a fee once when its amount, trigger and source are already in the table.
function inTable(item: ReviewItem, model: Review) {
  if (item.id.startsWith("interpretation-") && /^late (?:fee|charge)s?$/i.test(item.title) &&
    !/additional|penalty|daily|each day|discount|evict|default|unless|cap\b|interest/i.test(item.meaning + " " + item.impact)) {
    const amounts = cleanMoney(item.meaning).match(/\$[\d,]+(?:\.\d+)?/g) ?? [];
    if (amounts.length === 1 && model.costs.some(f => f.title === "Late fee" && f.fact?.condition &&
      /^if rent is not received by the \d+(?:st|nd|rd|th) calendar day after it is due$/i.test(f.fact.condition) &&
      cleanMoney(f.fact.value) === amounts[0] && item.refs.every(r => f.refs.some(s => samePassage(s, r))))) return true;
  }
  if (item.id.startsWith("interpretation-") && /late (?:rent|fees?|charges?|payment|and returned payments?)/i.test(item.title) &&
      /late after/i.test(model.conflictNote) && !/discount|repay|concession|method|before rent|grace|cap\b/i.test(item.meaning)) {
    const fees = model.costs.filter(i => ["Daily late charge", "Late fee", "Returned payment fee"].includes(i.title));
    const known = model.overview ? [...fees, model.overview] : fees;
    const amounts = cleanMoney(item.meaning).match(/\$[\d,]+(?:\.\d+)?/g) ?? [];
    if (model.overview && fees.some(f => f.title === "Late fee") && fees.some(f => f.title === "Daily late charge") &&
        amounts.length && amounts.every(a => known.some(f => cleanMoney(f.price ?? f.fact!.value).split(" ").includes(a))) &&
        item.refs.every(r => known.some(f => f.refs.some(g => samePassage(g, r))))) return true;
  }
  if (item.id.startsWith("interpretation-") && /deposit/i.test(item.title) &&
      /(?:does not state when|no (?:due date|deadline))/i.test(item.meaning) &&
      !/forfeit|refund|deduction|unless|before|after|penalty|nonrefundable|additional|extra/i.test(item.meaning)) {
    const amount = cleanMoney(item.meaning).match(/\$[\d,]+(?:\.\d+)?/g) ?? [];
    if (amount.length === 1 && model.costs.some(c => c.title === "Security deposit" &&
      cleanMoney(c.fact!.value) === amount[0] && item.refs.every(r => c.refs.some(f => samePassage(r, f))))) return true;
  }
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
    let value = item.price ?? factValue(fact);
    let refs = item.refs;
    let note = fact.condition ?? "";
    if (combine && item === late[0]) {
      value += " + " + daily[0].fact!.value + "/day";
      refs = refs.concat(daily[0].refs);
    } else if (label === "Daily late charge") value += "/day";
    if (label === "Returned payment fee" && note.startsWith("If your payment bounces")) note = "";
    if (label === "Cleaning fee" && note.includes("spotless")) {
      label = "Cleaning even if spotless";
      note = "";
    }
    if (label === "Overnight guest charge" && note) {
      label = note.replace(/^If a guest stays more than (\d+) nights in a calendar month$/, "Guest over $1 nights/month");
      note = "Which nights count is unclear.";
    }
    if (note.startsWith("Another part says some pets")) {
      label = "Pets (terms disagree)";
      note = "";
    }
    return [{ ...item, label, value: cleanMoney(value), note: cleanMoney(note), refs }];
  });
  const dates = deadlines.filter(i => /^Lease (start|end)$/.test(i.title))
    .sort((a, b) => Number(a.title === "Lease end") - Number(b.title === "Lease end"));
  const milestones = deadlines.filter(i =>
    (i.title === "Rent due" && i.fact?.condition !== "The due dates disagree.") ||
    (/^(Renewal notice|Move-out notice|Termination notice|Rent increase notice)$/.test(i.title) && !model.priority.includes(i) &&
      !(i.title === "Renewal notice" && model.priority.length > 3 &&
        model.priority.some(r => /renew/i.test(r.title) && shortWarning(r)?.includes(i.fact!.value)))));
  for (const item of [...dates, ...milestones]) {
    const landlordNotice = item.title === "Termination notice" && item.refs.every(r => /landlord notice to terminate/i.test(r.quote));
    let note = [item.fact!.condition, item.title === "Renewal notice" && item.impact].filter(Boolean).join(" ");
    if (landlordNotice && item.refs.some(r => /month-to-month.*less than \d+ days where permitted/i.test(r.quote.replace(/\s+/g, " ")))) {
      note = "For month-to-month leases, where permitted. A longer notice period may apply.";
    }
    if (item.title === "Rent increase notice" && item.refs.some(r => /increase rent with not less than \d+ days['’] written notice prior to the effective date/i.test(r.quote.replace(/\s+/g, " ")))) {
      note = "Your landlord must give written notice before the increase takes effect.";
    }
    if (item.title === "Move-out notice" && item.refs.some(r => /written notice before the intended move-out date/i.test(r.quote))) {
      note = "Give written notice before you move out.";
    }
    if (item.title === "Renewal notice" && item.refs.some(r => /written notice at least \d+ days before the end of the initial term/i.test(r.quote))) {
      note = "Give written notice before the term ends. " + note;
      if (item.refs.some(r => /except rent may be adjusted/i.test(r.quote))) note += " Rent may change.";
    }
    rows.push({ ...item, label: landlordNotice ? "Landlord’s termination notice" : item.title, value: item.fact!.value, note });
  }
  return rows;
}

export function rentConflict(model: Review) {
  return cleanMoney(model.conflictNote.replace(/(\d+):00 p\.m\./gi, "$1pm"));
}

function category(item: ReviewItem) {
  const title = item.title;
  if (item.law?.topic === "early_exit") return "Moving out";
  if (/lockout|belongings|utility|utilities|doors|entry|inspection|access|remaining rent|locks/i.test(title)) return "Your home";
  if (/assistance|children|family|discriminat|animal|pet\b|guest/i.test(title)) return "Who can stay";
  if (title === "Repair rights") return "Your costs";
  if (/dispute|eviction|complaint|reporting|legal|court|trial|rights|appeal|mistakes/i.test(title)) return "Disputes";
  if (/renew|mov(?:e|ing).out|notice|leaving|terminat|ending|exit|sublet/i.test(title)) return "Moving out";
  if (/deposit/i.test(title)) return "Your costs";
  if (/repair|maintenance|damage|insurance|rent|money|discount|charge|payment|fee|cost|changes/i.test(title)) return "Your costs";
  return "Other risks";
}

// Apply short wording only to recognized facts. Unknown risks keep their full
// explanation, even when that puts the review over its reading budget.
export function shortWarning(item: ReviewItem) {
  if (item.id.startsWith("required-")) return item.meaning;
  const quote = item.refs.map(r => r.quote).join(" ").replace(/\s+/g, " ");
  if (item.id.startsWith("interpretation-") && /renew|notice/i.test(item.title + " " + item.meaning)) {
    const end = quote.match(/unless either party gives at least (\d+) days['’] written notice before the end of the initial term, this lease automatically renews on a month-to-month basis\. After renewal, rent may be adjusted with written notice\./i);
    const leave = quote.match(/Tenant must provide (\d+) days['’] written notice before moving out or choosing not to renew\. Text messages, hallway conversations, and verbal statements are not enough unless Landlord confirms in writing that notice was received\./i);
    if (end && leave && end[1] === leave[1] && !quote.replace(end[0], "").replace(leave[0], "")
      .replace(/\d+\. Renewal and Notice|Automatic renewal:|Notice period:|\s+/gi, "")) {
      return "Give " + end[1] + " days’ written notice to leave or stop renewal. Otherwise it rolls over monthly and rent can change with written notice. Texts or spoken notice need written confirmation from your landlord.";
    }
  }
  const law = item.law?.topic;
  const age = quote.match(/no child under (?:the age of )?(\d+) may reside/i);
  if (law === "families" && age) return "No children under " + age[1] + ".";
  if (law === "assistance_animals" && /(?:fee|rent)/i.test(quote)) return "One clause charges for assistance animals.";
  if (law === "lockouts" && /breaches any provision/i.test(quote)) {
    return "Break any rule and your landlord says they can lock you out" +
      (/remove exterior doors/i.test(quote) ? " and remove doors" : "") + (/without further notice/i.test(quote) ? " without further notice." : ".");
  }
  if (law === "personal_property" && /seize and sell/i.test(quote)) {
    return "Your landlord could sell your belongings" + (/medical equipment/i.test(quote) ? ", even medical equipment" : "") + ".";
  }
  if (law === "early_exit" && /any reason/i.test(quote) && /military/i.test(quote) && /family violence/i.test(quote))
    return "No early exit, even for family violence or military orders.";
  if (law === "repairs" && /all repairs.*whatever the cause/i.test(quote)) return "You pay for repairs regardless of cause.";
  if (law === "utility_shutoffs" && /any amount.*unpaid/i.test(quote)) return "Unpaid bills risk utility shutoff.";
  const days = quote.match(/within (\d+) days after surrender/i);
  if (law === "security_deposits" && days) return "Deposit refunds take up to " + days[1] + " days after you move out.";
  if (item.id.startsWith("repayment-") && /late even once/i.test(quote) && /ends the lease early/i.test(quote)) {
    const example = item.impact.match(/owe (\$[\d,.]+)\.$/);
    return "Pay late once or leave early and you pay back all past discounts" +
      (example ? " (" + example[1] + " after six months)." : " immediately.");
  }
  if (item.fact && item.title === "Deposit refund notice" && /forfeit.*entire deposit/i.test(quote))
    return "Give " + item.fact.value + "’ " + (/written notice/i.test(quote) ? "written " : "") + "notice or lose your deposit.";
  if (item.fact && item.title === "Notice to vacate") return "Just " + item.fact.value + "’ notice to leave.";
  if (item.id.startsWith("interpretation-")) {
    if (/deposit/i.test(item.title) && /does not state when|no (?:due date|deadline)/i.test(item.meaning) &&
        !/forfeit|refund|deduction/i.test(item.meaning))
      return "Deposit due date unclear.";
    if (/utilit/i.test(item.title) && /tenant will pay for electricity, gas, internet and water/i.test(quote) &&
        /any amount.*unpaid.*disconnect/i.test(quote))
      return "You cover electricity, gas, internet and water. Unpaid bills risk utility shutoff.";
    if (/notice/i.test(item.title) && /by email.*effective when sent/i.test(quote) && !/certified/i.test(item.meaning))
      return "Landlord emails count when sent.";
    if (/changes|rent increase/i.test(item.title) && /amend any term.*including rent.*continued occupancy is acceptance/i.test(quote))
      return "Staying means accepting posted changes, even rent hikes.";
    const policy = quote.match(/insurance with at least (\$[\d,]+) in liability coverage/i);
    if (policy && /insurance/i.test(item.title) && /provide proof on request/i.test(quote))
      return "Keep proof of " + policy[1] + " liability coverage.";
    if (/payment/i.test(item.title) && /payments are applied first to fees.*then to rent/i.test(quote) &&
        !/method|24 hours/i.test(item.meaning))
      return "Fees get paid before rent.";
    if (/deposit|deduction/i.test(item.title) && /waives any right to an itemized list of deductions/i.test(quote) &&
        !/address|refund|notice/i.test(item.meaning))
      return "You give up a list of deductions.";
    const renewal = quote.match(/renews automatically for successive (\d+)-month terms unless either party gives written notice.*?(\d+) days before/i);
    if (renewal && /renew/i.test(item.title))
      return "Without " + renewal[2] + " days’ written notice, the lease renews for " + renewal[1] + " months." +
        (/may change the rent for a renewal/i.test(quote) ? " Rent may change." : "") +
        (/continued occupancy is acceptance/i.test(quote) ? " Staying means accepting posted changes." : "");
  }
  if (item.id.startsWith("term-")) {
    switch (item.title) {
      case "Entry without warning": return "Your landlord can enter unannounced." +
        (/may not be present during an inspection unless/i.test(quote) ? " You need permission to attend inspections." : "");
      case "All remaining rent at once": return "All remaining rent could be due immediately.";
      case "Rent increases": return /continued occupancy is acceptance/i.test(quote) ? "Staying means accepting posted changes, even rent hikes." : "Rent can rise mid-lease.";
      case "Your notice needs a signature": return /certified mail/i.test(quote) ? "Use certified mail. Your landlord must sign." : undefined;
      case "Paying for the landlord’s mistakes": return "You cover harm your landlord causes.";
      case "Your landlord’s legal bills": return /whether or not|regardless of/i.test(quote) ? "You pay their lawyer even if you win." : undefined;
      case "Challenging an eviction": return /trial by jury/i.test(quote) ? "No jury trial or eviction appeal." : "You give up eviction appeals.";
      case "Reporting problems":
        if (/joining a tenant organization/i.test(quote) && /negative review/i.test(quote))
          return "Reporting to officials, joining tenant groups or posting bad reviews counts as breaking the lease.";
    }
  }
}

// The model can group new findings. It must not replace a known trigger, amount
// or deadline with a paraphrase that cites the right passage but loses a condition.
export function needsExplanation(item: ReviewItem, model: Review) {
  if (item.id.startsWith("repayment-") || item.id.startsWith("required-") ||
    (item.id.startsWith("interpretation-") && shortWarning(item))) return false;
  return model.priority.length <= 3 || !shortWarning(item);
}

// Keep a source for each consequence, even when two share the same sentence.
export function topicsFor(model: Review, brief?: LeaseBrief) {
  const remaining = new Map(risks(model).map(item => [item.id, item]));
  const groups = new Map<string, { title: string; lines: Set<string>; items: ReviewItem[] }>();
  function add(title: string, text: string, items: ReviewItem[]) {
    const group = groups.get(title) ?? { title, lines: new Set<string>(), items: [] as ReviewItem[] };
    for (const line of cleanMoney(text).split(/(?<=\.) (?=[A-Z])/)) group.lines.add(line);
    group.items.push(...items);
    groups.set(title, group);
    for (const item of items) remaining.delete(item.id);
  }
  const dense = model.priority.length > 3;
  function original(item: ReviewItem) {
    const text = shortWarning(item);
    const title = text && item.refs.some(r => /written notice before moving out or choosing not to renew/i.test(r.quote))
      ? "Moving out" : dense ? category(item) : item.title;
    add(title, text ?? [item.meaning, item.impact].filter(Boolean).join(" "), [item]);
  }
  for (const item of remaining.values()) {
    if (!needsExplanation(item, model)) original(item);
  }
  for (const topic of brief?.topics ?? []) {
    if (!topic.ids.length || new Set(topic.ids).size !== topic.ids.length || !topic.ids.every(id => remaining.has(id))) continue;
    const items = topic.ids.map(id => remaining.get(id)!);
    const bucket = category(items[0]);
    add(dense && items.every(i => category(i) === bucket) ? bucket : topic.title, topic.text, items);
  }
  for (const item of remaining.values()) original(item);
  return [...groups.values()].map(({ title, items, lines }) => {
    if (lines.has("Staying means accepting posted changes, even rent hikes.")) {
      lines.delete("Rent can rise mid-lease.");
      lines.delete("Staying means accepting posted changes.");
    }
    return { title, items, text: [...lines].join(" ") };
  })
    .sort((a, b) => Math.max(...b.items.map(i => i.priority)) - Math.max(...a.items.map(i => i.priority)));
}

export function suggestionsFor(model: Review) {
  const terms = model.findings.flatMap(i => i.refs.map(r => r.quote)).join(" ");
  const questions: string[] = [];
  if (/\bguests?\b/i.test(terms)) questions.push("Can a guest stay for a week?");
  if (/\b(pets?|animals?)\b/i.test(terms)) questions.push("Can I bring a dog?");
  if (/early|terminat|renew/i.test(terms)) questions.push("What if I need to move out early?");
  if (/late|discount/i.test(terms)) questions.push("What if I pay rent late?");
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
