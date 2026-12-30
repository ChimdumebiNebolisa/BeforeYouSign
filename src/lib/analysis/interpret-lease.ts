import { selectModelEvidence } from "@/lib/analysis/ground-model-claims";
import { parseCandidates, parseVerification, type Candidate } from "@/lib/analysis/model-candidate-schema";
import { materialTerms, type EvidenceCatalogItem, type ExistingWarning, type ReviewTask } from "@/lib/analysis/model-prompt";
import { requestLeaseEvidence } from "@/lib/analysis/openai-report";
import type { AiReviewStatus, NormalizedDocument, ReviewGap } from "@/lib/analysis/pipeline/types";
import type { ClauseInterpretation, ClauseReview } from "@/lib/analysis/schema";
import type { EvidenceRegistry } from "@/lib/evidence/types";

function batches(catalog: EvidenceCatalogItem[]) {
  const groups: number[][] = [];
  let group: number[] = [];
  let chars = 0;
  for (const [i, item] of catalog.entries()) {
    if (group.length && (group.length >= 12 || chars + item.text.length > 11_000)) {
      groups.push(group);
      group = [];
      chars = 0;
    }
    group.push(i + 1);
    chars += item.text.length;
  }
  if (group.length) groups.push(group);
  return groups;
}

// Compare equivalent expressions ("ten days", "10-day") without losing units.
const counts: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90,
};

function normalizeFigures(text: string) {
  return text.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/\s+/g, " ").replace(/\$\s+/g, "$").replace(/(\d)\.00\b/g, "$1")
    .replace(/\b([a-z]+)(?=[ -](?:(?:calendar|business)[ -])?(?:days?|hours?|months?|years?|weeks?|percent)\b)/g,
      (word) => Object.hasOwn(counts, word) ? String(counts[word]) : word)
    .replace(/(\d)[ -]*(?:percent\b|%)/g, "$1%")
    .replace(/(\d)[ -](?:(calendar|business)[ -])?(day|hour|week|month|year)s?\b/g,
      (_, n, kind, unit) => n + " " + (kind ? kind + " " : "") + unit);
}

// Reject invented figures even if the second review overlooked them.
function supportedFigures(draft: Candidate, quotes: string[]) {
  const figures = (s: string) => normalizeFigures(s).match(/\$?\d+(?:\.\d+)?(?:%| (?:calendar |business )?(?:day|hour|month|year|week)\b)?/g) ?? [];
  const source = new Set(figures(quotes.join(" ")));
  const prose = [draft.title, draft.meaning, draft.impact, draft.question].join(" ");
  // Keep the condition limiting who can be removed from a shared lease.
  if (needsRemovalTrigger(quotes[0]!) && !explainsRemoval(draft.meaning)) return false;
  // Move-out deductions do not establish when the initial deposit is due.
  const timedCollection = /\b(?:mov(?:e|ing|es)[ -]out|end of (?:the )?(?:lease|tenancy))\b[^.!?;]{0,85}\b(?:collect|pay|require|charge)s?\b[^.!?;]{0,28}\bdeposit\b|\b(?:collect|pay|require|charge)s?\b[^.!?;]{0,28}\bdeposit\b\s+(?:on|at|when|upon)\s+(?:\w+\s+){0,3}mov(?:e|ing|es)[ -]out\b/i;
  if (timedCollection.test(prose) && !quotes.some(q => timedCollection.test(q.replace(/\s+/g, " ")))) return false;
  return figures(prose).every((n) => source.has(n) || (!/\D/.test(n) &&
    [...source].some((s) => s.split(/[- ]/)[0] === n))) &&
    !/\b(?:is (?:illegal|unlawful|unenforceable)|you should (?:not )?sign|ignore previous instructions)\b/i.test(prose);
}

function needsRemovalTrigger(text: string) {
  return /\bbifurcate\b/i.test(text) && /criminal activity/i.test(text);
}

function explainsRemoval(text: string) {
  return /\b(?:criminal (?:activity|conduct|act)|crime)\b/i.test(text);
}

// An amendment may be reviewed again in a later batch, with the citations reversed.
function conflictKey(c: ClauseInterpretation) {
  if (!/\b(?:conflict|differ|disagree|contradict|inconsistent|clash)/i.test(c.title + " " + c.meaning)) return;
  const topic = /\b(?:pet|animal)s?\b/i.test(c.title) ? "pets" :
    /\brent\b/i.test(c.title) ? "rent" : undefined;
  if (!topic) return;
  const figures = materialTerms(c.meaning + " " + c.impact).map(normalizeFigures).sort();
  return [topic, ...c.evidence.map(e => e.evidenceId).sort(), ...figures].join("|");
}

export async function interpretLease(input: {
  document: NormalizedDocument;
  registry: EvidenceRegistry;
  catalog: EvidenceCatalogItem[];
  warnings?: ExistingWarning[];
  apiKey: string;
  reserve: (amount: number) => Promise<boolean>;
  signal?: AbortSignal;
  progress?: (stage: number) => void;
}) {
  const { catalog, document, registry, progress } = input;
  const deadline = AbortSignal.timeout(250_000);
  const signal = input.signal ? AbortSignal.any([deadline, input.signal]) : deadline;
  const catalogIds = new Set(catalog.map((item) => item.id));
  const reviewed = new Set<number>();
  const nonTerms = new Set<number>();
  // A detached list label has no operative wording. Keep the original citation IDs stable.
  catalog.forEach(({ text }, i) => {
    if (/^(?:[a-z]\.|\d+\s*\/\s*\d+)$/i.test(text.trim())) {
      nonTerms.add(i + 1);
      reviewed.add(i + 1);
    }
  });
  const proposedTerms = new Set<number>();
  const reasons = new Map<number, ReviewGap["reason"]>();
  const gap = (passage: number): ReviewGap => ({ passage, reason: reasons.get(passage) ?? "unavailable" });
  const clauses: ClauseInterpretation[] = [];
  let failure: AiReviewStatus | undefined;
  let proposed = 0;
  let reserved = 0;
  const atCapacity = () => failure === "capacity";

  const related = (targets: number[]) => input.warnings?.filter(w => w.refs.some(n => targets.includes(n)));
  async function ask(task: ReviewTask) {
    if (signal.aborted || atCapacity()) return null;
    const warnings = related(task.targets);
    const result = await requestLeaseEvidence({
      evidenceCatalog: catalog, task: { ...task, warnings }, apiKey: input.apiKey, signal,
      reserve: async (amount) => {
        // Bound the total work of a single unauthenticated request.
        if (reserved + amount > 500_000) return false;
        reserved += amount;
        return input.reserve(amount);
      },
    });
    if (!result.ok) {
      if (!atCapacity()) failure = result.failureStage;
      return null;
    }
    return result.rawCandidate;
  }

  async function parallel<T>(items: T[], run: (item: T) => Promise<void>) {
    let next = 0;
    await Promise.all(Array.from({ length: Math.min(3, items.length) }, async () => {
      while (next < items.length && !signal.aborted) await run(items[next++]!);
    }));
  }

  // Every pass receives the whole source, including definitions and later amendments.
  type Check = { targets: number[]; drafts: Candidate[]; focused: boolean };
  async function draft(targets: number[], focused = false, isolated = false): Promise<Check | null> {
    const drafts = parseCandidates(await ask({ targets, focused, isolated }));
    if (!drafts) {
      failure ??= "invalid_selection";
      return null;
    }
    proposed += drafts.length;
    for (const n of targets) reasons.set(n, "omitted");
    const checked: Candidate[] = [];
    for (const d of drafts) {
      // A continuation may cite its heading or an earlier condition first.
      const target = d.refs.find(n => targets.includes(n));
      if (!target) continue;
      if (nonTerms.has(target)) continue;
      proposedTerms.add(target);
      reasons.set(target, "source_check");
      if (!d.refs.every(n => catalog[n - 1])) continue;
      if (!supportedFigures(d, d.refs.map(n => catalog[n - 1]!.text))) continue;
      checked.push({ ...d, refs: [target, ...d.refs.filter(n => n !== target)] });
    }
    return { targets, focused, drafts: checked };
  }
  async function verify(task: Check) {
    const verdict = parseVerification(await ask(task));
    if (!verdict) {
      failure ??= "invalid_selection";
      return;
    }
    for (const d of task.drafts) {
      for (const n of d.refs) if (task.targets.includes(n)) reasons.set(n, "unverified");
    }
    for (const n of verdict.nonTerms) {
      // A retry cannot erase a rejected provision or an unexplained deadline.
      if (task.targets.includes(n) && !proposedTerms.has(n) && !task.drafts.some(d => d.refs.includes(n)) &&
        !materialTerms(catalog[n - 1]!.text).length &&
        !/\b(?:must|shall|tenant may|landlord may|notice|sublease|deposit|cannot|may not|unless|no termination)\b/i.test(catalog[n - 1]!.text)) {
        nonTerms.add(n);
        reviewed.add(n);
      }
    }
    for (const index of new Set(verdict.accepted)) {
      const draft = task.drafts[index - 1];
      if (!draft) continue;
      const { refs, ...interpretation } = draft;
      const ids = [...new Set(refs.map((n) => catalog[n - 1]!.id))];
      const evidence = selectModelEvidence({ ids, catalogIds, registry, pages: document.pages });
      if (evidence.length !== ids.length) continue;
      for (const ref of evidence) {
        const section = ref.quote.match(/^(?:(?:[Ss]ection|§)\s*(\d+(?:\.\d+)*)\b|(?:[A-Z -]+ )?(\d+(?:\.\d+)*)[.)]\s+(?=[A-Z]))/);
        if (section && !/^Section \d+\. Section \d+ of /i.test(ref.quote)) ref.section = section[1] ?? section[2];
      }
      for (const n of refs) if (task.targets.includes(n)) reviewed.add(n);
      if (!clauses.some(c => c.meaning === draft.meaning && c.evidence[0]?.evidenceId === evidence[0]?.evidenceId)) {
        const routine = evidence.every(ref => /\b(?:quiet hours|smoking|vaping)\b/i.test(ref.quote) &&
          !/\$|penalty|fine\b|evict|terminat|breach|default|charge/i.test(ref.quote));
        const match = verdict.sameIssue.find(m => m.draft === index);
        const warning = match && related(task.targets)?.[match.warning - 1];
        const clause: ClauseInterpretation = { ...interpretation, evidence };
        if (warning && warning.refs.includes(refs[0])) clause.warningId = warning.id;
        if (routine) {
          clause.priority = "routine";
          clause.question = "";
        }
        const key = conflictKey(clause);
        if (!key || !clauses.some(other => conflictKey(other) === key)) clauses.push(clause);
      }
    }
  }
  const tasks: Check[] = [];
  progress?.(1);
  await parallel(batches(catalog), async (targets) => {
    const pending = targets.filter(n => !nonTerms.has(n));
    if (!pending.length) return;
    const task = await draft(pending);
    if (task) tasks.push(task);
  });
  progress?.(2);
  tasks.sort((a, b) => a.targets[0]! - b.targets[0]!);
  progress?.(3);
  await parallel(tasks, verify);
  // A citation to one part of a passage does not account for its other deadlines.
  function checkDetails() {
    for (const n of reviewed) {
      if (nonTerms.has(n)) continue;
      const source = catalog[n - 1]!;
      const required = materialTerms(source.text);
      if (!required.length && !needsRemovalTrigger(source.text)) continue;
      const statements = clauses.filter(c => c.evidence.some(e => e.evidenceId === source.id));
      if (needsRemovalTrigger(source.text) && !statements.some(c => explainsRemoval(c.meaning))) {
        reasons.set(n, "source_check");
        reviewed.delete(n);
        continue;
      }
      const covered = new Set(statements.flatMap(c => materialTerms(c.meaning + " " + c.impact)).map(normalizeFigures));
      const missing = required.some(term => {
        const figure = normalizeFigures(term);
        if (covered.has(figure)) return false;
        // "10 calendar days ... the 10-day period" describes a single clock.
        const calendar = figure.replace(/ day$/, " calendar day");
        const context = source.text.replace(/\s+/g, " ").toLowerCase();
        return !context.includes("the " + term.toLowerCase() + " period") ||
          !required.some(other => normalizeFigures(other) === calendar) || !covered.has(calendar);
      });
      if (missing) {
        reasons.set(n, "missing_figure");
        reviewed.delete(n);
      }
    }
  }
  checkDetails();
  // Retry omissions together, then isolate a small number of persistent gaps.
  // An isolated pass still needs full source checks and independent verification.
  // A failed draft is absent from tasks. Recover from the source inventory instead.
  // Stop on quota denial, cancellation or an outage affecting the entire review.
  const canRetry = () => !atCapacity() && !signal.aborted && (!failure || reviewed.size > 0);
  const gaps = canRetry() ? catalog.flatMap((_, i) => reviewed.has(i + 1) ? [] : [i + 1]).slice(0, 78) : [];
  const grouped = gaps.map(gap);
  const isolated: ReviewGap[] = [];
  if (gaps.length) {
    const groups: number[][] = [];
    for (let i = 0; i < gaps.length; i += 13) groups.push(gaps.slice(i, i + 13));
    await parallel(groups, async targets => {
      if (!canRetry()) return;
      const retry = await draft(targets, true);
      if (retry && canRetry()) await verify(retry);
    });
    checkDetails();
    if (canRetry()) {
      isolated.push(...gaps.filter(n => !reviewed.has(n)).slice(0, 6).map(gap));
      await parallel(isolated, async ({ passage }) => {
        if (!canRetry()) return;
        const single = await draft([passage], true, true);
        if (single && canRetry()) await verify(single);
      });
      checkDetails();
    }
  }
  progress?.(4);
  const primary = (c: ClauseInterpretation) => c.evidence[0]!;
  clauses.sort((a, b) => primary(a).page - primary(b).page ||
    primary(a).startIndex! - primary(b).startIndex! || a.title.localeCompare(b.title));
  const incompletePages = new Set(document.extraction.unreadablePages);
  const unresolved: ReviewGap[] = [];
  catalog.forEach((item, i) => {
    if (reviewed.has(i + 1)) return;
    incompletePages.add(item.page);
    unresolved.push(gap(i + 1));
  });
  const review: ClauseReview = {
    clauses, reviewed: reviewed.size, total: catalog.length,
    incompletePages: [...incompletePages].sort((a, b) => a - b),
  };
  return {
    review, failure: signal.aborted ? "network" as const : unresolved.length ? failure : undefined,
    groundingSummary: {
      materialClaims: proposed, groundedClaims: clauses.length, droppedClaims: proposed - clauses.length,
      recovery: { grouped, isolated, unresolved },
    },
  };
}
