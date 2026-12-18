# BeforeYouSign Evaluation Harness

Deterministic evaluation runs offline in CI. CI uses mocked provider responses. The [paid release evaluation](../docs/PUBLIC_AI_RELEASE.md) uses a synthetic lease, `OPENAI_API_KEY` and the staging database in `BYS_EVAL_ADMISSION_DATABASE_URL`.

## Fixture classes

- `evaluation/fixtures/synthetic/` — synthetic and adversarial leases only (safe for git)
- `evaluation/fixtures/public/` — public-domain or permissively licensed samples

## Annotation contract

See `evaluation/schema/annotation.schema.json`. Every fixture declares expected rule categories and Texas topics, including explicit empty arrays. Material clauses carry page-local annotation spans. Factual extraction labels remain separate from legal interpretation.

## Commands

- `npm run evaluate` — deterministic fallback evaluation; compares against the committed baseline without writing it
- `npm run evaluate:model` — opt-in live `gpt-6-luna` evaluation; reviews a synthetic amended lease three times against staging. Check responsibilities, figures, amendment precedence and exact spans.
- Update the baseline only through an explicit reviewed change to `evaluation/baselines/deterministic-v1.json`
- `npm test` — unit/property tests including provider schema drift, prompt injection, unsupported citations, altered facts, grounding, fallback, and evidence registry

## Release gates

- Every published AI-selected excerpt matches an exact extracted page span
- 0 unsupported emitted findings
- Use the [interpretation checklist](reviews/lease-interpretation.md) to verify all critical findings and at least 95% of annotated terms.
- 100% expected-value accuracy for annotated rent and deposit amounts
- 100% rule-category and Texas-topic precision and recall
- 100% annotated-span recall at 0.5 or greater same-page/category overlap
- 100% expected risk-band accuracy when a fixture declares a band
