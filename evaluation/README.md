# BeforeYouSign Evaluation Harness

Deterministic evaluation runs offline in CI. CI uses mocked provider responses. The live release evaluation uses synthetic leases and a dedicated staging key.

## Fixture classes

- `evaluation/fixtures/synthetic/` — synthetic and adversarial leases only (safe for git)
- `evaluation/fixtures/public/` — public-domain or permissively licensed samples

## Annotation contract

See `evaluation/schema/annotation.schema.json`. Every fixture declares expected rule categories and Texas topics, including explicit empty arrays. Material clauses carry page-local annotation spans. Factual extraction labels remain separate from legal interpretation.

## Commands

- `npm run evaluate` — deterministic fallback evaluation; compares against the committed baseline without writing it
- `npm run evaluate:model` — opt-in live `gpt-6-luna` evaluation; runs five synthetic fixtures three times and makes one additional token-count request and requires zero unsupported published excerpts plus at least 80% annotated-excerpt recall
- Update the baseline only through an explicit reviewed change to `evaluation/baselines/deterministic-v1.json`
- `npm test` — unit/property tests including provider schema drift, prompt injection, unsupported citations, altered facts, grounding, fallback, and evidence registry

## Release gates

- Every published AI-selected excerpt matches an exact extracted page span
- 0 unsupported emitted findings
- Live model release check: 0 unsupported published excerpts and at least 80% aggregate recall across three runs
- 100% expected-value accuracy for annotated rent and deposit amounts
- 100% rule-category and Texas-topic precision and recall
- 100% annotated-span recall at 0.5 or greater same-page/category overlap
- 100% expected risk-band accuracy when a fixture declares a band
