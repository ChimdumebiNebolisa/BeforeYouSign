# State-law source verification

Public AI requires current documented coverage of security deposits, late fees, repairs, landlord entry, lockouts, and utility shutoffs for all 50 states. The production runtime and the `legal-freshness` release check require all 300 entries and at least one deterministic comparison in each state. A topic without a verified rule or scope limit remains unavailable.

For each state and topic:

1. Read the controlling current statute, regulation, or published court decision at its official source. Confirm that it applies to residential tenancies. For a documented local-adoption limit or absence of a general statewide statute, use a source from the relevant state legislature, court, or agency that explains that limit.
2. Check the statutory trigger, effective dates, applicability, exceptions, and neighboring sections. Record official section citations and links, a short paraphrase, a question to verify, and the actual source verification date in [the state-law records](src/lib/legal-reference/state-law-records.ts). Record an effective date when it affects the check.
3. If the statute supports a comparison, compare only the facts the lease excerpt establishes. If applicability depends on missing facts, use a cited question. If the authority is unclear, leave the entry unavailable. A scope limit must describe what is limited and cite the official source.
4. Add boundary, exception, missing-fact, and cross-state fixtures for new comparison behavior. Run `npm run verify:legal-metadata`, `npm run verify:legal-freshness`, and `npm test`. Metadata tests validate fields. They do not re-read sources or verify interpretation.
5. Recheck each source within 180 days and before a known effective date changes a rule. Update the verification date only after re-reading the source. At runtime, stale entries lose their citations and comparisons.

Verified source groups and their dates are recorded in the catalog. Git records who changed each entry. The catalog uses source verification for these bounded checks. A separate legal sign-off is not part of this release workflow. The previous Texas-only review log remains available in repository history.
