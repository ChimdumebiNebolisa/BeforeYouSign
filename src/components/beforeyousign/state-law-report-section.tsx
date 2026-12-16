import { stateLawTopicLabel, type StateLawFinding, type StateLawTopicCoverage } from "@/lib/legal-reference/state-law-model";
import type { EvidenceNavigationTarget } from "@/lib/analysis/api-schema";

export function StateLawReportSection({
  stateName, findings, coverage, onOpenEvidence,
}: {
  stateName: string;
  findings: StateLawFinding[];
  coverage: StateLawTopicCoverage[];
  onOpenEvidence: (target: EvidenceNavigationTarget) => void;
}) {
  return (
    <section className="rounded-xl border border-border bg-card p-4 sm:p-5">
      <h3 className="font-[family-name:var(--font-headline)] text-lg font-bold">{stateName} renter check</h3>
      {!findings.length ? (
        <p className="mt-2 text-sm text-muted-foreground">No state-law findings for the extracted lease text.</p>
      ) : (
        <ul className="mt-3 space-y-3">
          {findings.map((finding) => {
            const id = `state-law-${finding.ruleId}-${finding.page}-${finding.startIndex}`;
            const label = stateLawTopicLabel(finding.topic);
            return (
              <li key={id} className="space-y-2 rounded-lg border border-border bg-secondary p-4 text-sm">
                <h4 className="font-semibold">{label} · {finding.outcome === "potential_mismatch" ? "Potential mismatch" : "Question to verify"}</h4>
                <p>{finding.summary}</p>
                <p>{finding.question}</p>
                <p className="text-muted-foreground"><q>{finding.excerpt}</q> · Page {finding.page}</p>
                {finding.evidenceId ? (
                  <button id={id} type="button" className="min-h-11 rounded px-1 font-medium text-link underline focus-visible:ring-2 focus-visible:ring-ring"
                    onClick={() => onOpenEvidence({
                      page: finding.page, quote: finding.excerpt, evidenceId: finding.evidenceId,
                      startIndex: finding.startIndex, endIndex: finding.endIndex, exact: true,
                      findingId: id, returnFocusId: id, originLabel: label,
                    })}
                  >
                    View {label.toLowerCase()} in lease
                  </button>
                ) : null}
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
      <details className="mt-4 border-t border-border pt-3 text-sm">
        <summary className="cursor-pointer font-semibold text-primary focus-visible:ring-2 focus-visible:ring-ring">State-law coverage and limits</summary>
        <ul className="mt-3 space-y-2">
          {coverage.map(({ topic, status, limits }) => (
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
