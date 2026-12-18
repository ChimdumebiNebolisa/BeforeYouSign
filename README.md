# BeforeYouSign

BeforeYouSign helps renters check the costs, deadlines and responsibilities in a U.S. residential lease. Upload a PDF, paste the text or try a fictional lease. Open a finding to read the exact passage behind it, then prepare questions for the landlord.

The review provides educational information. It cannot give legal advice, determine whether a term is enforceable or tell you whether to sign.

[Run locally](#run-locally) · [Try a sample](#try-a-sample) · [Privacy](#privacy-and-optional-ai) · [Architecture](#architecture) · [Verification](#verification)

## Run locally

Use **Node.js 24** and npm. A local rule-based review works without an API key, a database or an environment file.

```sh
git clone https://github.com/ChimdumebiNebolisa/BeforeYouSign.git
cd BeforeYouSign
npm ci
npm run dev
```

Open the URL printed by Next.js, usually [http://localhost:3000](http://localhost:3000). If you already have a checkout, run the last two commands from its root.

## Try a sample

1. Under **Review a lease**, choose a state for the demo and open **Sample**.
2. Keep **Standard residential lease** selected and choose **Run Sample Lease**.
3. Confirm the property state. If offered, leave AI review off. Choose **Continue to analysis**.
4. In **Overview**, select **Monthly rent**. The viewer highlights “Rent is $1,425” in the [sample](public/sample-leases/standard.txt). Read the rest of the sentence to see when rent is due. The security deposit is a separate payment due at signing.
5. Choose **Back to finding**. Open **Questions** and check off a question as you review it.

| View | What to look for |
| --- | --- |
| **Overview** | Rent, deposit, dates and notice periods the review could identify, plus terms to check first. |
| **Lease Findings** | Filter by topic and use **View in lease** to check a passage. Review priority indicates what deserves attention. It does not establish a legal violation. |
| **Questions** | Mark questions as reviewed, copy one question or copy the checklist. |
| **Renter Protections** | Check which statewide topics have references, scope limits or no available check for the selected state. |

When both panes fit, scroll the review and extracted text independently. Drag the divider or focus it and use the arrow keys, Home or End. On smaller screens, **Lease text** opens a sheet. Press Escape to close it. When a finding cites several passages, use **Previous passage** and **Next passage**.

**Export before leaving.** The Export menu downloads the full report or the question checklist as Markdown. Refreshing or closing the page clears the current review and checklist state. **New review** asks for confirmation before clearing them.

## Privacy and optional AI

- **Every review** sends the PDF or text to the application server for analysis. The browser keeps the result in memory. Anyone with access to an exported file can read its contents.
- **AI review** requires explicit consent for that review. When the budget allows an AI review, the server sends the extracted lease text as a set of passages to the OpenAI Responses API with `store: false`. See the provider’s [data controls](https://developers.openai.com/api/docs/guides/your-data) for retention details.
- **Shared admission** uses Postgres to track requests, keyed client identifiers, concurrency and AI spending. The app keeps lease text and reports out of these tables. Set `BYS_ANALYSIS_EVENTS=0` to turn off the app’s metadata-only analysis logs.

For optional configuration, copy [`.env.local.example`](.env.local.example) to `.env.local`. Keep secrets out of Git. Local development uses in-process limits by default. Vercel production requires shared admission even with AI disabled. If a required admission check fails because the database is unavailable, the server returns HTTP 503 before reading the lease.

Before enabling AI, follow the [release runbook](docs/PUBLIC_AI_RELEASE.md) for the database schema, server credentials, proxy settings, budget, reference checks and rollback procedure. An API key alone cannot enable AI.

## Architecture

The app uses Next.js App Router, React, TypeScript and Tailwind CSS. Each review uses one request to a Node.js [route handler](src/app/api/analyze/route.ts).

```mermaid
flowchart TD
  A["PDF, pasted text or sample"] --> B["Check admission and validate input"]
  B --> C["Prepare pages and assess extraction quality"]
  C --> D["Run rules, check state references and index evidence"]
  D --> E["Rule-based report"]
  E --> F["Review workspace"]
  E -->|Consent and budget approval| G["Interpret passages and verify claims"]
  G -->|Accepted interpretations and coverage warnings| F
  F --> H["Extracted text and Markdown downloads"]
```

- The [analysis pipeline](src/lib/analysis/pipeline/run-analysis.ts) checks limits and prepares the document. `pdf-parse` extracts text by page. Pasted text and [samples](public/sample-leases/) use one synthetic page. The browser uses `pdf-lib` for preview metadata.
- [Rules](src/lib/analysis/rules.ts) identify lease terms. [Scoring](src/lib/analysis/scoring.ts) assigns review priority. [State checks](src/lib/legal-reference/state-law-review.ts) use the selected state and current reference records.
- [Optional interpretation](src/lib/analysis/interpret-lease.ts) uses a separate model pass to check draft interpretations. The server checks cited passages and figures, retries gaps within limits and drops unsupported claims. If no interpretations pass, the rule-based report remains available.
- [The workspace](src/components/beforeyousign/lease-report.tsx) uses [a shared review model](src/lib/review.ts) for all modes. The [evidence resolver](src/lib/evidence/resolve-verified-evidence.ts) checks the ID, page, quote and offsets against the extracted text and any supplied evidence index. A conflicting citation cannot trigger a highlight.

See the [pattern-extraction audit](docs/POLICYINSIGHT_EXTRACTION_AUDIT.md) and [hybrid analysis decision](docs/adr/0001-hybrid-ai-with-deterministic-grounding.md) for historical context.

### API contract

Send `POST /api/analyze` with the two-letter rental-property `stateCode`. Omit `allowAi` for rule-only analysis. Only send an affirmative value after the renter opts in.

| Content type | Lease fields | Optional consent |
| --- | --- | --- |
| `application/json` | `leaseText`, optional `fileName`, `stateCode` | Boolean `allowAi: true` |
| `multipart/form-data` | PDF `file`, `stateCode` | Single field `allowAi` with string value `"true"` |

The default response is JSON. With `Accept: application/x-ndjson`, the server can stream progress followed by the final response. Errors before streaming starts still return JSON. Successful [version 4 responses](src/lib/analysis/pipeline/assemble-response.ts) use `rules_only`, `ai_partial` or `ai_interpreted`. The latter two include interpretations in `report.review`.

## Known limitations

- **Extraction.** For image-only scans, use optical character recognition (OCR) before upload. Check the original PDF if extraction is incomplete. Highlights point into extracted text and cannot verify the original page layout.
- **Coverage.** Rules and AI can miss terms. A missing amount is unknown. The app tracks statewide references for deposits, late fees, repairs, landlord entry, lockouts and utility shutoffs across all 50 states. A topic may have only a documented scope limit. City rules fall outside the review.
- **[Input limits](src/lib/analysis/limits.ts).** PDFs must be at most 100 pages and 4 MiB. Extracted or pasted text can contain up to 120,000 characters. JSON bodies have a 512 KiB limit.
- **Timeouts.** The [browser](src/components/beforeyousign/landing-client.tsx) waits up to 55 seconds for rule-only analysis or 285 seconds for an AI request. The route declares a 300-second maximum. Each provider call has a separate [timeout](src/lib/analysis/openai-report.ts) of at most 105 seconds.
- **Shared request limits.** The app allows five attempts per client per ten minutes and 30 per hour globally. Up to four reviews can run at once, with one per client.

## Verification

Use synthetic fixtures for testing. The [CI workflow](.github/workflows/ci.yml) lists the complete checks and support-script syntax tests. Routine checks use mocked provider responses or deterministic rules. Leave `BYS_LIVE_MODEL_EVAL` unset.

### Local checks

**Database tests are optional locally.** Without `BYS_TEST_ADMISSION_DATABASE_URL`, Vitest skips the [Postgres integration suite](tests/integration/shared-analysis-admission.test.ts). For CI parity, create a disposable database named `bys_admission_test` on `localhost` or `127.0.0.1`. Set the variable in your shell to its connection URL before running tests and coverage. The suite applies the schema and **truncates admission and budget tables**. Never point it at a shared database.

```sh
npm audit --omit=dev --audit-level=moderate
npm run lint
npm run typecheck
npm test
npm run test:coverage
npm run evaluate
npm run verify:legal-metadata
npm run verify:legal-freshness
```

The [deterministic evaluation](evaluation/README.md) compares results with the committed baseline. Metadata and freshness checks cannot verify legal meaning. Follow the [source review checklist](LEGAL_SOURCE_REVIEW.md) to recheck sources within 180 days and before relevant rule changes.

### Production-build browser checks

Stop the development server first. Playwright can reuse a server already running on port 3000. The browser and smoke runners start their own servers with the default settings and a free port.

```sh
npm run build
npx playwright install chromium firefox webkit
npm run test:e2e
npm run qa:smoke
npm run qa:phase1
npm run qa:phase2
npm run smoke:scan
```

On Linux, use `npx playwright install --with-deps chromium firefox webkit` to include system dependencies. Browser QA screenshots go to `test-results/browser-qa/`. CI keeps failed browser artifacts for seven days.

### Paid evaluation on staging only

**`npm run evaluate:model` makes live provider calls and incurs charges.** It runs three reviews of a synthetic lease with an amendment. Run it only with authorization, an enabled staging budget, `OPENAI_API_KEY` and the staging database URL in `BYS_EVAL_ADMISSION_DATABASE_URL`. Follow the [release runbook](docs/PUBLIC_AI_RELEASE.md) and [interpretation checklist](evaluation/reviews/lease-interpretation.md).
