import { selectModelEvidence } from "@/lib/analysis/ground-model-claims";
import { parseCandidates, parseVerification, type Candidate } from "@/lib/analysis/model-candidate-schema";
import { materialTerms, type EvidenceCatalogItem, type ReviewTask } from "@/lib/analysis/model-prompt";
import { requestLeaseEvidence } from "@/lib/analysis/openai-report";
import type { AiReviewStatus, NormalizedDocument } from "@/lib/analysis/pipeline/types";
import type { ClauseInterpretation, ClauseReview } from "@/lib/analysis/schema";
import type { EvidenceRegistry } from "@/lib/evidence/types";

function batches(catalog: EvidenceCatalogItem[]) {
  const groups: number[][] = [];
  let group: number[] = [];
  let chars = 0;
  for (const [i, item] of catalog.entries()) {
    if (group.length && (group.length >= 40 || chars + item.text.length > 15_000)) {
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

// Reject invented figures even if the second review overlooked them.
function supportedFigures(draft: Candidate, quotes: string[]) {
  const normalize = (s: string) => s.toLowerCase().replace(/(\d),(?=\d{3}\b)/g, "$1")
    .replace(/\s+/g, " ").replace(/\$\s+/g, "$").replace(/(\d)\.00\b/g, "$1");
  const figures = (s: string) => normalize(s).match(/\$?\d+(?:\.\d+)?(?:%|[- ](?:calendar |business )?(?:days?|hours?|months?|years?|weeks?)\b)?/g) ?? [];
  const source = new Set(figures(quotes.join(" ")));
  const prose = [draft.title, draft.meaning, draft.impact, draft.question].join(" ");
  return figures(prose).every((n) => source.has(n) || (!/\D/.test(n) &&
    [...source].some((s) => s.split(/[- ]/)[0] === n))) &&
    !/\b(?:is (?:illegal|unlawful|unenforceable)|you should (?:not )?sign|ignore previous instructions)\b/i.test(prose);
}

export async function interpretLease(input: {
  document: NormalizedDocument;
  registry: EvidenceRegistry;
  catalog: EvidenceCatalogItem[];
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
  const clauses: ClauseInterpretation[] = [];
  let failure: AiReviewStatus | undefined;
  let proposed = 0;
  let reserved = 0;

  async function ask(task: ReviewTask) {
    if (signal.aborted || failure === "capacity") return null;
    const result = await requestLeaseEvidence({
      evidenceCatalog: catalog, task, apiKey: input.apiKey, signal,
      reserve: async (amount) => {
        // Bound the total work of a single unauthenticated request.
        if (reserved + amount > 500_000) return false;
        reserved += amount;
        return input.reserve(amount);
      },
    });
    if (!result.ok) {
      failure = result.failureStage;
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
  type Check = { targets: number[]; drafts: Candidate[] };
  async function draft(targets: number[], focused = false): Promise<Check | null> {
    const drafts = parseCandidates(await ask({ targets, focused }));
    if (!drafts) {
      failure ??= "invalid_selection";
      return null;
    }
    proposed += drafts.length;
    return { targets, drafts: drafts.filter((d) => targets.includes(d.refs[0]!) &&
      d.refs.every((n) => catalog[n - 1]) && supportedFigures(d, d.refs.map((n) => catalog[n - 1]!.text))) };
  }
  async function verify(task: Check) {
    const verdict = parseVerification(await ask(task));
    if (!verdict) {
      failure ??= "invalid_selection";
      return;
    }
    for (const n of verdict.nonTerms) {
      if (task.targets.includes(n) && !task.drafts.some((d) => d.refs.includes(n)) &&
        !/\b(?:must|shall|tenant may|landlord may|notice|sublease|deposit)\b/i.test(catalog[n - 1]!.text)) {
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
        if (section) ref.section = section[1] ?? section[2];
      }
      for (const n of refs) if (task.targets.includes(n)) reviewed.add(n);
      if (!clauses.some(c => c.meaning === draft.meaning && c.evidence[0]?.evidenceId === evidence[0]?.evidenceId)) {
        clauses.push({ ...interpretation, evidence });
      }
    }
  }
  const tasks: Check[] = [];
  progress?.(1);
  await parallel(batches(catalog), async (targets) => {
    const task = await draft(targets);
    if (task) tasks.push(task);
  });
  progress?.(2);
  tasks.sort((a, b) => a.targets[0]! - b.targets[0]!);
  progress?.(3);
  await parallel(tasks, verify);
  // A citation to one part of a passage does not account for its other deadlines.
  function checkDetails() {
    const normalize = (value: string) => value.toLowerCase().replace(/[-\s]+/g, " ").replace(/,/g, "").replace(/\.00\b/g, "");
    for (const n of reviewed) {
      if (nonTerms.has(n)) continue;
      const source = catalog[n - 1]!;
      const required = materialTerms(source.text);
      if (!required.length) continue;
      const statements = clauses.filter(c => c.evidence.some(e => e.evidenceId === source.id));
      const covered = new Set(statements.flatMap(c => materialTerms(c.meaning + " " + c.impact)).map(normalize));
      if (required.some(term => !covered.has(normalize(term)))) reviewed.delete(n);
    }
  }
  checkDetails();
  // Only revisit unresolved passages once. Do not retry provider or budget failures.
  const gaps = tasks.flatMap(t => t.targets.filter(n => !reviewed.has(n)));
  if (!failure && gaps.length && !signal.aborted) {
    const retry = await draft(gaps.slice(0, 36), true);
    if (retry) await verify(retry);
    checkDetails();
  }
  progress?.(4);
  const primary = (c: ClauseInterpretation) => c.evidence[0]!;
  clauses.sort((a, b) => primary(a).page - primary(b).page ||
    primary(a).startIndex! - primary(b).startIndex! || a.title.localeCompare(b.title));
  const incompletePages = new Set(document.extraction.unreadablePages);
  catalog.forEach((item, i) => { if (!reviewed.has(i + 1)) incompletePages.add(item.page); });
  const review: ClauseReview = {
    clauses, reviewed: reviewed.size, total: catalog.length,
    incompletePages: [...incompletePages].sort((a, b) => a - b),
  };
  return {
    review, failure: signal.aborted ? "network" as const : failure,
    groundingSummary: {
      materialClaims: proposed, groundedClaims: clauses.length, droppedClaims: proposed - clauses.length,
    },
  };
}
