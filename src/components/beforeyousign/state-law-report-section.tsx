import { stateLawTopicLabel } from "@/lib/legal-reference/state-law-model";
import type { OpenSource } from "./review-source";
import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { stateEvidence } from "@/lib/review";
import { resolveVerifiedEvidence } from "@/lib/evidence/resolve-verified-evidence";
import { getStateName } from "@/lib/jurisdiction/states";

export function StateLawReportSection({
  receipt, onOpenEvidence,
}: {
  receipt: AnalysisSuccessResponse;
  onOpenEvidence: OpenSource;
}) {
  const { stateCode, stateLawCoverage: coverage, stateLawFindings: findings = [] } = receipt;
  const stateName = getStateName(stateCode);
  const resolve = (finding: Parameters<typeof stateEvidence>[0]) =>
    resolveVerifiedEvidence(stateEvidence(finding), receipt.extractedPages ?? [], receipt.evidenceIndex);
  if (!coverage) {
    const legacy = stateCode === "TX" && receipt.stateGuidance !== "general_only";
    return (
      <section>
        <h2 className="font-heading text-xl font-bold">{stateName} renter check</h2>
        {!legacy && <p className="mt-3 text-warning">State checks are unavailable for this report. This is a general lease review only.</p>}
        {legacy && !receipt.texasRenterFindings?.length && <p>No Texas renter check topics were matched in this lease.</p>}
        {legacy && receipt.texasRenterFindings?.map(f => {
          const ref = resolve(f);
          const id = "texas-" + f.id;
          return (
            <article key={id} className="space-y-2 border-b border-border py-4">
              <h3 className="font-semibold">{f.topicLabel}</h3>
              <p>{f.explanation}</p>
              <p>{f.questionToAsk}</p>
              {ref ? <button id={id} className="min-h-11 text-link underline" onClick={() => onOpenEvidence({
                findingId: id, returnFocusId: id, refs: [ref], index: 0, originLabel: f.topicLabel,
              })}>View in lease</button> : <p>Exact passage unavailable.</p>}
              {f.sourceUrl && <p><a className="text-link underline" href={f.sourceUrl} target="_blank" rel="noopener noreferrer">
                {f.sourceTitle ?? "Texas renter resource"} {f.sourceSectionLabel}</a></p>}
              {f.sourceReviewedAt && <p>Source last reviewed {f.sourceReviewedAt}</p>}
              {f.sourceFreshnessWarning && <p className="text-warning">{f.sourceFreshnessWarning}</p>}
            </article>
          );
        })}
      </section>
    );
  }
  // The same checked rule can refer to several different sentences in the lease.
  const groups = new Map<string, typeof findings>();
  for (const finding of findings) {
    if (finding.outcome === "potential_mismatch" || finding.state !== stateCode) continue;
    const key = finding.ruleId + "-" + finding.outcome;
    groups.set(key, [...groups.get(key) ?? [], finding]);
  }
  const limited = coverage.filter(item => item.status !== "rule_available").map(item => stateLawTopicLabel(item.topic));
  return (
    <section>
      <h2 className="font-heading text-xl font-bold">{stateName} renter check</h2>
      <p className="mt-2 text-muted-foreground">These checks cover selected state rules. They can’t tell you whether a term is legal.</p>
      {limited.length > 0 && <p className="mt-2 text-sm text-warning">
        Checks are limited or unavailable for {limited.join(", ").toLowerCase()}. See the coverage details below.
      </p>}
      {!groups.size ? (
        <p className="mt-2 text-sm text-muted-foreground">No additional checks to explain here.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {[...groups.values()].map(group => {
            const finding = group[0];
            const id = `state-law-${finding.ruleId}-${finding.page}-${finding.startIndex}`;
            const label = stateLawTopicLabel(finding.topic);
            const refs = group.flatMap(row => resolve(row) ?? []);
            return (
              <li key={id} className="space-y-2 rounded-lg border border-border bg-secondary p-4 text-sm">
                <h3 className="font-semibold">{label} · {finding.outcome === "potential_mismatch" ? "Potential mismatch" : "Question to verify"}</h3>
                <p>{finding.summary}</p>
                <p>{finding.question}</p>
                {refs.map(ref => (
                  <p key={ref.evidenceId} className="text-muted-foreground"><q>{ref.quote}</q> · Page {ref.page}</p>
                ))}
                {refs.length < group.length && <p className="text-warning">Exact passage unavailable for part or all of this check.</p>}
                {refs.length > 0 && (
                  <button id={id} type="button" className="min-h-11 rounded px-1 font-medium text-link underline focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => onOpenEvidence({
                      refs, index: 0, findingId: id, returnFocusId: id, originLabel: label,
                    })}
                  >
                    View {label.toLowerCase()} in lease{refs.length > 1 && " (" + refs.length + ")"}
                  </button>
                )}
                <div className="flex flex-wrap gap-x-3 gap-y-1">
                  {finding.sources.map((source) => (
                    <a key={source.citation} href={source.url} target="_blank" rel="noopener noreferrer" className="text-link underline">{source.citation}</a>
                  ))}
                </div>
                <p className="text-xs text-muted-foreground">Sources checked {finding.verifiedOn}</p>
              </li>
            );
          })}
        </ul>
      )}
      <ul className="mt-5 divide-y divide-border text-sm">
        {coverage.map(({topic, status}) => <li key={topic} className="flex flex-wrap justify-between gap-x-2 py-2">
          <span className="font-medium">{stateLawTopicLabel(topic)}</span>
          <span className={status === "rule_available" ? "text-muted-foreground" : "font-semibold text-warning"}>
            {status === "rule_available" ? "Checked" : status === "unavailable" ? "Not checked" : "Limited coverage"}
          </span>
        </li>)}
      </ul>
      <details className="mt-4 border-t border-border pt-3 text-sm">
        <summary className="min-h-11 cursor-pointer py-3 font-semibold text-primary focus-visible:ring-2 focus-visible:ring-ring">State-law coverage and limits</summary>
        <ul className="mt-3 space-y-2">
          {coverage.filter(item => item.limits.length).map(({ topic, status, limits }) => (
            <li key={topic}>
              <span className="font-medium">{stateLawTopicLabel(topic)}</span>{" · "}
              {status === "rule_available" ? "State source available" : status === "scope_limited" ? "State scope limit" : "State check unavailable"}
              {limits.map((limit) => (
                <p key={limit.summary} className="text-muted-foreground">
                  {limit.summary} {limit.sources.map((source) => (
                    <a key={source.citation} href={source.url} target="_blank" rel="noopener noreferrer" className="mr-2 text-link underline">{source.citation}</a>
                  ))}
                </p>
              ))}
            </li>
          ))}
        </ul>
        <p className="mt-3 text-muted-foreground">This review covers selected statewide rules for residential leases. Local rules may apply.</p>
      </details>
    </section>
  );
}
