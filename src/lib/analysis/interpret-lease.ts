import { selectModelEvidence } from "@/lib/analysis/ground-model-claims";
import { parseCandidates, parseVerification, type Candidate } from "@/lib/analysis/model-candidate-schema";
import type { EvidenceCatalogItem, ReviewTask } from "@/lib/analysis/model-prompt";
import { requestLeaseEvidence } from "@/lib/analysis/openai-report";
import type { AiReviewStatus, NormalizedDocument } from "@/lib/analysis/pipeline/types";
import type { ClauseInterpretation, ClauseReview } from "@/lib/analysis/schema";
import type { EvidenceRegistry } from "@/lib/evidence/types";

function batches(catalog: EvidenceCatalogItem[]) {
  const groups: number[][] = [];
  let group: number[] = [];
  let chars = 0;
  for (const [i, item] of catalog.entries()) {
    if (group.length && (group.length >= 36 || chars + item.text.length > 13_000)) {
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
  const tasks: { targets: number[]; drafts: Candidate[] }[] = [];
  progress?.(1);
  await parallel(batches(catalog), async (targets) => {
    const drafts = parseCandidates(await ask({ targets }));
    if (drafts) tasks.push({ targets, drafts });
    else failure ??= "invalid_selection";
  });
  progress?.(2);
  const checks = tasks.map(({ targets, drafts }) => {
    proposed += drafts.length;
    return { targets, drafts: drafts.filter((d) => targets.includes(d.refs[0]!) &&
      d.refs.every((n) => catalog[n - 1]) && supportedFigures(d, d.refs.map((n) => catalog[n - 1]!.text))) };
  });
  progress?.(3);
  await parallel(checks, async (task) => {
    const verdict = parseVerification(await ask(task));
    if (!verdict) {
      failure ??= "invalid_selection";
      return;
    }
    for (const n of verdict.nonTerms) {
      if (task.targets.includes(n) && !task.drafts.some((d) => d.refs.includes(n))) reviewed.add(n);
    }
    for (const index of new Set(verdict.accepted)) {
      const draft = task.drafts[index - 1];
      if (!draft) continue;
      const { refs, ...interpretation } = draft;
      const ids = [...new Set(refs.map((n) => catalog[n - 1]!.id))];
      const evidence = selectModelEvidence({ ids, catalogIds, registry, pages: document.pages });
      if (evidence.length !== ids.length) continue;
      for (const ref of evidence) {
        const section = ref.quote.match(/^(?:(?:[Ss]ection|§)\s*(\d+(?:\.\d+)*)\b|(\d+(?:\.\d+)*)[.)]\s+(?=[A-Z]))/);
        if (section) ref.section = section[1] ?? section[2];
      }
      for (const n of refs) if (task.targets.includes(n)) reviewed.add(n);
      clauses.push({ ...interpretation, evidence });
    }
  });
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
