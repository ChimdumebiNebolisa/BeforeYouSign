# Legal Source Review

The automated `npm run verify:legal-metadata` command checks reference structure, dates, HTTPS URL syntax, and the public disclaimer. It does not determine whether a source is legally current or whether the application summary is legally correct.

## Quarterly owner checklist

For every record in `src/lib/legal-reference/texas-renter-references.ts`:

- Open the authoritative `sourceUrl` in a browser.
- Confirm the source title and cited section still exist.
- Confirm the section remains relevant to the associated renter topic.
- Compare the source with `plainEnglishSummary` without expanding the application into legal advice.
- Update `reviewedAt` to the review date; update `effectiveThrough` only when the source states one.
- Record the reviewer and date in the review log below.
- Run `npm run verify:legal-metadata`, `npm run verify:legal-freshness`, and the full test suite.

Production promotion requires the `legal-freshness` GitHub Actions check. It also runs weekly against the default branch. Resolve stale enabled references with a qualified review, an approved replacement, or a disabled reference. Update review dates only after the reviewer completes the checklist.

## Review log

| Review date | Reviewer | Result | Notes |
|---|---|---|---|
| 2026-10-03 | Codex automated source review | Changes required; human legal review pending | Confirmed the official Chapter 92 and landlord-entry sources and found two moved TexasLawHelp supplemental pages. Updated those URLs and titles. This was a source-availability and summary-scope check, not legal advice or a substitute for the required human review. |
| _YYYY-MM-DD_ | _Name_ | _Pass / changes required_ | _Source or summary changes_ |
