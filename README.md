# BeforeYouSign

BeforeYouSign helps renters check the costs, deadlines and responsibilities in a U.S. residential lease. Upload a PDF, paste the text or try a fictional lease. Open a finding to read the exact passage behind it, then prepare questions for the landlord.

The review provides educational information. It cannot give legal advice, determine whether a term is enforceable or tell you whether to sign.

[Run locally](#run-locally) · [Try a sample](#try-a-sample) · [Privacy](#privacy-and-ai) · [Architecture](#architecture) · [Verification](#verification)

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

Select **Preview a report** to open a fictional report without sending a lease to the provider. To try the five-page Alder Bend PDF, select **Sample** in the review form and choose **Conflicting terms**. Select **Use this example** to load the PDF, then **Review my lease** to analyze it. For your own lease, upload a PDF or paste the text. Check the Texas selection and read the processing notice before choosing **Review my lease**.

The report groups related consequences and keeps their evidence one click away. Use **Ask about your lease** to describe a scenario, follow up or request a message draft. **Download full report** saves the review and source appendix without the conversation. Closing or refreshing the page clears the review.

## Privacy and AI

- **Every review** sends the PDF or text to the application server for analysis. The browser keeps the result in memory. Anyone with access to an exported file can read its contents.
- **AI review** starts when the renter selects **Review my lease** after the disclosure. When the budget allows an AI review, the server sends the extracted lease text as a set of passages to the OpenAI Responses API with `store: false`. See the provider’s [data controls](https://developers.openai.com/api/docs/guides/your-data) for retention details.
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
  F --> H["Lease viewer and one report"]
```

- The [analysis pipeline](src/lib/analysis/pipeline/run-analysis.ts) checks limits and prepares the document. `pdf-parse` extracts text by page. Pasted text and text samples use one synthetic page. The [Alder Bend sample](public/sample-leases/alder-bend.pdf) follows the PDF upload path. The browser uses `pdf-lib` for preview metadata.
- [Rules](src/lib/analysis/rules.ts) identify lease terms. [Scoring](src/lib/analysis/scoring.ts) assigns review priority. [State checks](src/lib/legal-reference/state-law-review.ts) use the selected state and current reference records.
- [AI interpretation](src/lib/analysis/interpret-lease.ts) uses the built-in warnings as context. An independent pass verifies the explanations and identifies rewrites of the same issue. A separate [summary step](src/lib/analysis/finish-review.ts) groups verified findings. The app restores risks absent from the checked summary. The server checks cited passages and figures, retries gaps within limits and drops unsupported claims. If no interpretations pass, the rule-based report remains available.
- [The workspace](src/components/beforeyousign/lease-report.tsx) uses [a shared review model](src/lib/review.ts) for all modes. The [evidence resolver](src/lib/evidence/resolve-verified-evidence.ts) checks the ID, page, quote and offsets against the extracted text and any supplied evidence index. A conflicting citation cannot trigger a highlight.

See the [pattern-extraction audit](docs/POLICYINSIGHT_EXTRACTION_AUDIT.md) and [hybrid analysis decision](docs/adr/0001-hybrid-ai-with-deterministic-grounding.md) for historical context.

### API contract

Send `POST /api/analyze` with `stateCode` set to `TX` for Texas checks or `US` for a general review. Existing non-Texas state codes also receive a general review. The UI requests AI when configured after the user confirms. Omit `allowAi` for built-in checks alone.

| Content type | Lease fields | Optional consent |
| --- | --- | --- |
| `application/json` | `leaseText`, optional `fileName`, `stateCode` | Boolean `allowAi: true` |
| `multipart/form-data` | PDF `file`, `stateCode` | Single field `allowAi` with string value `"true"` |

The default response is JSON. With `Accept: application/x-ndjson`, the server can stream progress followed by the final response. Errors before streaming starts still return JSON. Successful [version 4 responses](src/lib/analysis/pipeline/assemble-response.ts) use `rules_only`, `ai_partial` or `ai_interpreted`. The latter two include interpretations in `report.review`.

## Known limitations

- **Extraction.** For image-only scans, use optical character recognition (OCR) before upload. Check the original PDF if extraction is incomplete. Highlights point into extracted text and cannot verify the original page layout.
- **Coverage.** Rules and AI can miss terms. A missing amount is unknown. Only selected Texas laws are checked. The [archived state research](https://github.com/ChimdumebiNebolisa/BeforeYouSign/blob/9a768449d262dd5545438cf30f12fd37b9dc927d/src/lib/legal-reference/state-law-records.ts) is excluded from runtime and freshness checks. Expired rules stop producing findings without disabling AI.
- **[Input limits](src/lib/analysis/limits.ts).** PDFs must be at most 100 pages and 4 MiB. Extracted or pasted text can contain up to 120,000 characters. JSON bodies have a 512 KiB limit.
- **Timeouts.** The [browser](src/components/beforeyousign/landing-client.tsx) waits up to 55 seconds for rule-only analysis or 285 seconds for an AI request. The route declares a 300-second maximum. Each provider call has a separate [timeout](src/lib/analysis/openai-report.ts) of at most 105 seconds.
- **Shared request limits.** The app allows five review attempts and 15 question attempts per client per ten minutes, with 30 total attempts per hour globally. Up to four reviews can run at once, with one per client.

## Verification

Use synthetic fixtures for testing. The [CI workflow](.github/workflows/ci.yml) lists the complete checks and support-script syntax tests. Routine checks use mocked provider responses or deterministic rules. Leave `BYS_LIVE_MODEL_EVAL` unset.

The [question route](src/app/api/ask/route.ts) accepts a question, up to four previous turns, the reviewed pages, state and a one-hour token tied to the pages and state. It rebuilds passage references on the server. Long leases use a selection of passages. An independent check can withhold unsupported answers. The browser holds the conversation in memory.

The AI interpretation stage has a 70-second deadline. If it stalls, the review can still show verified findings or the built-in report.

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
