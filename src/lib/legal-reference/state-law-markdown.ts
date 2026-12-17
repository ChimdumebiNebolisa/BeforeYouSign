import { stateLawTopicLabel, type StateLawFinding, type StateLawSource, type StateLawTopicCoverage } from "@/lib/legal-reference/state-law-model";

function escapeText(value: string): string {
  return value.replace(/\s+/g, " ").trim().replace(/[\\`*_{}\[\]()#+.!<>|]/g, "\\$&");
}

function link(source: StateLawSource): string {
  return `[${escapeText(source.citation)}](<${source.url}>)`;
}

export function stateLawMarkdown(
  stateName: string,
  findings: readonly StateLawFinding[],
  coverage: readonly StateLawTopicCoverage[],
  verified?: (finding: StateLawFinding) => boolean,
): string[] {
  const lines = [`## ${stateName} renter check`, ""];
  if (!findings.length) lines.push("- No state-law findings for the extracted lease text.");
  for (const finding of findings) {
    const outcome = finding.outcome === "potential_mismatch" ? "Potential mismatch" : "Question to verify";
    lines.push(
      `- **${stateLawTopicLabel(finding.topic)} · ${outcome}**`,
      `  - ${escapeText(finding.summary)}`,
      `  - ${escapeText(finding.question)}`,
      verified && !verified(finding)
        ? "  - Exact passage unavailable."
        : `  - Lease excerpt (p. ${finding.page}): “${escapeText(finding.excerpt)}”`,
      `  - Official sources: ${finding.sources.map(link).join(", ")}`,
      `  - Sources checked ${finding.verifiedOn}`,
    );
  }
  lines.push("", "### State-law coverage and limits", "");
  for (const { topic, status, limits } of coverage) {
    const label = status === "rule_available" ? "State source available" : status === "scope_limited" ? "State scope limit" : "State check unavailable";
    lines.push(`- ${stateLawTopicLabel(topic)} · ${label}`);
    for (const limit of limits) {
      lines.push(`  - ${escapeText(limit.summary)} ${limit.sources.map(link).join(", ")}`);
    }
  }
  lines.push("", "This review covers selected statewide rules for residential leases. Local rules may apply.");
  return lines;
}
