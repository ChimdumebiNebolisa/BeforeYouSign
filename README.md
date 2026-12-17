# BeforeYouSign

## What this is

**BeforeYouSign** is a Next.js web app that helps renters review **residential lease** documents before signing. Users upload a PDF lease, paste plain text, or load sample lease fixtures. The server validates the request, extracts and normalizes lease text, runs **rule-based clause detection** and **deterministic review-priority scoring**, and can ask OpenAI to interpret lease terms and verify them against the document after the renter opts in. The server displays exact excerpts from the current lease. Results stay in the browser for the current review and can be exported as Markdown.

## Problem it solves

Lease agreements are long and written in dense legal language. Renters often struggle to quickly spot **costs, notice and renewal rules, maintenance or utility responsibilities, and clauses worth questioning**. This project reduces that friction by highlighting likely pressure points and summarizing them in plain language, while staying **informational** (not legal advice).

## Features

- **PDF lease upload** with server-side text extraction (`pdf-parse`), plus **paste text** and **built-in sample leases** from `public/sample-leases/`.
- **Overview** opens on costs, dates, notice periods, priority concerns and immediate questions. Use Lease Findings to filter terms, Questions to prepare a checklist and Renter Protections to inspect statewide references.
- **Evidence linking**: grounded findings show the exact quote, page, and source span; an explicit action opens and highlights that span in the **extracted text** viewer.
- **Rule-based snippet extraction** (rent, deposit, fees, notice, renewal, maintenance, utilities, and vague phrases) plus a **deterministic review-priority band** with reasons.
- **Hybrid analysis**: OpenAI explains the terms and checks each interpretation against the entire extracted lease. The server checks the source references and shows gaps.
- **Deterministic fallback**: review-priority scoring and the complete rule-only report remain available when AI is disabled, unavailable, malformed, or unsupported by its citation.
- **State coverage** depends on the selected state, topic and current reference records. All 50 states are selectable. Renter Protections lists topic limits and unavailable checks.
- **Analysis transparency** so users can see extraction quality, matched clauses, evidence coverage, and risk signals.
- **Full report Markdown export** (client-side download) plus existing question checklist export.

See the [historical pattern-extraction audit](docs/POLICYINSIGHT_EXTRACTION_AUDIT.md) and [hybrid-analysis ADR](docs/adr/0001-hybrid-ai-with-deterministic-grounding.md) for decisions and deferred scope. The supported workflow is hybrid, grounded, and synchronous.

## Tech stack

**Frontend:** Next.js App Router, React, TypeScript, Tailwind CSS v4, Lucide icons, and shadcn-style UI primitives (`src/components/ui/`). The supported product theme is light-only. `pdf-lib` is used for client-side PDF preview metadata.

**Backend:** Node.js Next.js Route Handler — `POST /api/analyze` (`src/app/api/analyze/`) with request validation, upload limits, shared production quotas, and structured error responses.

**Analysis:** Synchronous deterministic lease scanning and risk scoring, optional OpenAI clause interpretation with `gpt-6-luna`, exact evidence validation, statewide reference checks, and structured report assembly.

**Supporting code:** `pdf-parse` for server-side PDF text extraction, `pdf-lib` for browser preview, curated state reference metadata, Vitest, and Playwright QA scripts.

Production uses Postgres for admission and spend counters. Lease and report contents stay out of Postgres. The app sends the evidence catalog to the OpenAI Responses API with `store: false` after consent and an approved reservation.

## Setup

### 1. Clone the repo

```bash
git clone https://github.com/ChimdumebiNebolisa/BeforeYouSign.git
cd BeforeYouSign
```

### 2. Install dependencies

```bash
npm ci
```

Use Node.js 24. Local development, CI, and Vercel use the version declared in `.nvmrc`.

### 3. Configure the environment

Create a `.env.local` file in the root (you can start from `.env.local.example`):

**Windows (cmd):** `copy .env.local.example .env.local`
**macOS / Linux:** `cp .env.local.example .env.local`

An API key is optional. Without one, the app returns the deterministic report. The supported environment variables are:

```text
BYS_TRUST_PROXY_HEADERS=0  # Set to 1 only when the deployment proxy overwrites client IP headers.
BYS_ANALYSIS_EVENTS=1      # Set to 0 to disable metadata-only analysis event logs.
OPENAI_API_KEY=             # Server-only OpenAI project key. Never expose it to the browser.
BYS_AI_ENABLED=0           # Set to 1 only after configuring shared admission and the AI budget.
BYS_AI_TIMEOUT_MS=105000    # Maximum time in milliseconds for one provider call.
BYS_SHARED_ADMISSION=0      # Set to 1 on staging. Vercel production always uses shared admission.
```

Local development uses in-process limits. See the [public launch runbook](docs/PUBLIC_AI_RELEASE.md) for shared admission, spend limits, and promotion checks. Analysis event logs contain metadata only. Keep `.env.local` untracked.

AI-assisted review sends extracted lease text to OpenAI. The API request sets `store: false`. OpenAI states that API data is not used to train models by default and that abuse-monitoring logs may retain content for up to 30 days; see [OpenAI API data controls](https://developers.openai.com/api/docs/guides/your-data).

### 4. Run the app locally

```bash
npm run dev
```

Open the local URL shown in the terminal (typically [http://localhost:3000](http://localhost:3000)).

---

## How it works

For this project:

1. **Choose intake:** Select the rental-property state, then upload a PDF, paste lease text, or load a sample lease from the UI (`src/components/beforeyousign/`).
2. **Submit analysis:** After the lease confirmation, the client sends **`POST /api/analyze`** — **multipart/form-data** (`file`, `stateCode`) for PDFs or **JSON** (`leaseText`, `fileName`, `stateCode`) for pasted/sample text.
3. **Validate and admit:** `runAnalysisPipeline` checks the content type, state, request size, PDF signature, page/character limits, and in-flight analysis caps before processing.
4. **Prepare the document:** PDFs are extracted per page through **`extractPdfTextPages`** and normalized; pasted/sample text is normalized and represented as one synthetic page. Extraction quality and a content-derived `documentId` are recorded.
5. **Run deterministic analysis:** `runDeterministicAnalysis` calls the general rule finders, computes review priority, and checks the selected state's available residential rules against lease excerpts.
6. Interpret each group of passages against the whole lease after consent. Reserve the cost before each model call.
7. Check each draft in a separate model call. Validate references and figures, then retry uncovered passages once. Keep unsupported interpretations out of the report.
8. The client keeps the response in memory. `ReviewWorkspace` uses `buildReview` to combine deterministic facts and verified interpretations. `ReviewSource` opens `LeaseTextViewer` alongside the findings or in a modal sheet. The Export menu offers the full report and question checklist as Markdown.

### Working with a completed review

- The analysis and source scroll independently when both fit. Drag the separator or focus it and use the arrow keys, Home or End. On smaller screens, open **Lease text** or choose **View in lease** to open the source sheet.
- Source links require an exact page, quote, ID and offset match. Use Previous passage and Next passage to check additional references. Back to finding restores focus to the original control. Escape closes the sheet.
- Questions with identical wording share their verified references. Checks and filters last for the current review. Copy or export the checklist before you refresh. New review asks for confirmation before clearing the in-memory result.

## Architecture

The main boundaries are:

```txt
src/app/: App Router entry points, layout, assets, and POST /api/analyze.
src/components/beforeyousign/: Intake, loading, report, source-text viewer, details, and export UI.
src/components/ui/: Shared UI (e.g. Button).
src/lib/analysis/pipeline/: Request validation, document preparation, deterministic orchestration, and response assembly.
src/lib/analysis/: Rule finders, scoring, report schema/normalization, fallback report, and exports.
src/lib/evidence/: Page segmentation, evidence registry, response index, and source highlighting data.
src/lib/pdf/: PDF extraction (`pdf-parse`), text normalization, and extraction-quality checks.
src/lib/jurisdiction/: Supported states and state-guidance status.
src/lib/legal-reference/: State-law catalog, source freshness checks, and deterministic lease comparisons.
public/sample-leases/: Text fixtures used by the sample-lease flow.
tests/: Unit, integration, end-to-end, and lease/report fixtures.
scripts/: Production-server smoke and browser-QA runners.
```

The request is synchronous. The report and extracted text live in client state after the response. Postgres stores shared admission and spend counters. State references come from the curated records shipped with the application.

### End-to-end flow

```mermaid
flowchart LR
  subgraph Browser["Browser — React client"]
    Intake["LandingClient<br/>state + PDF / paste / sample"]
    Request["POST /api/analyze"]
    Results["ReviewWorkspace + LeaseTextViewer<br/>TechnicalDetailsPanel"]
    Export["Markdown report +<br/>question checklist"]
    Intake --> Request
    Results --> Export
  end

  subgraph Server["Next.js server — Node.js"]
    Route["route.ts<br/>POST /api/analyze"]
    Pipeline["runAnalysisPipeline"]
    Validate["validate-intake.ts<br/>content type • state • limits • slots"]
    Document["analyze-document.ts<br/>extract/build pages • quality • documentId"]
    Deterministic["deterministic.ts<br/>rule snippets • risk • state checks"]
    Engine["openai-analyzer.ts<br/>evidence IDs • deterministic report"]
    Ground["ground-model-claims.ts<br/>catalog membership • exact span"]
    Response["assemble-response.ts<br/>structured JSON response"]

    Route --> Pipeline --> Validate --> Document --> Deterministic --> Engine --> Ground --> Response

    PDF["pdf/extract-text.ts<br/>pdf-parse per page"]
    Normalize["pdf/normalize.ts"]
    Rules["analysis/rules.ts"]
    Score["analysis/scoring.ts"]
    StateChecks["legal-reference/<br/>state-law-review.ts"]
    Evidence["evidence/registry.ts<br/>index.ts"]

    Document -->|PDF input| PDF --> Normalize
    Deterministic --> Rules
    Deterministic --> Score
    Deterministic --> StateChecks
    Engine --> Evidence
    Ground --> Evidence
  end

  Request -->|fetch| Route
  Response -->|JSON| Results
```

**Flow notes:** pasted/sample text is normalized during intake and skips PDF extraction. `pdf-lib` only supports browser-side preview metadata. Version 4 returns `report.review` in `ai_interpreted` or `ai_partial` mode. Without published interpretations the app returns `rules_only`. The UI can request progress with `Accept: application/x-ndjson`. Default clients receive JSON.

---

## Verification

Pull requests and pushes to `main` run the required [`ci` workflow](.github/workflows/ci.yml): clean install, lint, typecheck, unit tests, coverage, deterministic evaluation, legal-reference metadata checks, a production build, Playwright browser tests, browser-QA scripts, an API smoke test, support-script syntax checks, and a production dependency audit.

Run the same static and analysis checks locally:

```bash
npm run lint
npm run typecheck
npm test
npm run test:coverage
npm run evaluate
npm run evaluate:model # requires the shared OPENAI_API_KEY and BYS_EVAL_ADMISSION_DATABASE_URL for staging
npm run verify:legal-metadata
npm run build
```

The CI workflow also verifies that committed support scripts parse successfully:

```bash
node --check scripts/phase2-scan-smoke.mjs
node --check scripts/smoke-test.mjs
node --check scripts/phase1-browser-qa.mjs
node --check scripts/phase2-browser-qa.mjs
node --check scripts/run-scan-smoke.mjs
node --check scripts/evaluate.mjs
node --check scripts/run-browser-qa.mjs
node --check scripts/verify-legal-metadata.mjs
```

Run production-build browser tests after `npm run build`:

```bash
npm run test:e2e
```

`verify:legal-metadata` checks reference IDs, review dates, URL syntax, and disclaimer metadata; it does not validate legal meaning. Complete the quarterly source review in [LEGAL_SOURCE_REVIEW.md](LEGAL_SOURCE_REVIEW.md) separately.

The smoke and browser-QA runners start and stop their own production server. Build first, then run:

```bash
npm run smoke:scan
npm run qa:smoke
npm run qa:phase1
npm run qa:phase2
```

Install Playwright browser binaries first if you have not run browser QA on this machine:

```bash
npx playwright install chromium firefox webkit
```

The browser QA scripts use Playwright and write ignored screenshots under `test-results/browser-qa/`. CI uploads failed browser artifacts for seven days.

---

## Known limitations

- **No user accounts or persisted reports** — results live in browser memory and are lost when the page is closed or a new review is started.
- **AI and rule limitations** — the model and regex rules can miss clauses. Published AI excerpts preserve the wording and offsets of an extracted passage.
- **Single synchronous HTTP request** — the route allows up to 60 seconds and the browser waits up to 55 seconds; very large or slow inputs may time out.
- **PDF text extraction is not OCR** — scanned image-only PDFs may yield little or no extractable text.
- **Input limits apply** — PDF files are capped at 4 MiB and 100 pages; extracted or pasted text is capped at 120,000 characters. JSON request bodies are capped at 512 KiB.
- **State checks have limits.** Only selected statewide topics are covered. City rules are outside the review.
- **Evidence highlighting** uses extracted-text offsets and quote matching; minor mismatches between source text and normalized quotes can prevent a highlight.
- **Shared production admission** — Postgres enforces five attempts per client per ten minutes, 30 per hour globally, four concurrent reviews globally, and one concurrent review per client. AI uses a separate monthly reservation ledger.
- **Live AI evaluation is opt-in** — `npm run evaluate:model` runs three synthetic lease reviews with an amendment. Verify the [public examples](evaluation/reviews/lease-interpretation.md) separately.
