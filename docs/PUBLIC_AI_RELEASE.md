# Public AI release

Public review requires no account. A renter opts in before the app sends extracted text to OpenAI. The server displays only AI-selected excerpts that match the extracted text. Review priority, fees, deadlines, and checklist questions come from the rules.

## Prepare staging and production

1. Create separate Neon Free projects for staging and production. Run [the admission schema](../db/analysis-admission.sql) in each project. Set `BYS_ADMISSION_DATABASE_URL` to that project's direct Postgres connection URL. Set a stable, separately generated `BYS_ADMISSION_HMAC_KEY` for each environment. Scope staging variables to its Preview Git branch and production variables to Production.
2. Enable `BYS_SHARED_ADMISSION=1` on protected staging. Vercel production always requires shared Postgres admission. Confirm Vercel supplies `x-vercel-forwarded-for`. Requests without a trusted address share a client bucket.
3. Create separate OpenAI projects and restricted keys for staging and production. Permit standard-tier `gpt-6-luna` and set `OPENAI_API_KEY` in the corresponding environment. Turn on the production project's enforced $25 monthly limit and set alerts at 50%, 80%, and 100%. Keep `BYS_AI_ENABLED=0` during setup.
4. Apply a Vercel WAF fixed-window rule for `POST /api/analyze`, keyed by source IP, with 10 requests per minute and a 429 response. Keep preview deployments protected.
5. Require the GitHub Actions `ci` and `legal-freshness` jobs in Vercel Deployment Checks. Use manual promotion until those checks control production aliasing.

The application limits admission to five attempts per client per ten minutes and 30 globally per hour. It allows four concurrent reviews across all instances and one per client. Leases expire after 75 seconds. If shared admission cannot make a decision, the route returns 503 before reading the lease. Postgres stores admission timestamps, request leases, and client HMACs. Admission deletes attempts older than the global window.

## Initialize and protect the budget

The schema creates a paused budget for the current UTC month. Reapplying it preserves an existing budget. If you migrate from Redis, keep the old budget paused. Carry over the current month's reservations before you enable the new budget. Use the larger of the reserved balance and provider-reported usage if they differ. Keep those amounts in millionths of a dollar.

```sql
SELECT enabled, month, reserved_microdollars FROM bys_admission.ai_budget;
```

Each submitted provider request reserves $0.02 from a $24 UTC monthly application limit. The launch limit is 1,200 reserved attempts. The request body is capped at 64 KiB and the model output at 1,024 tokens. The live staging evaluation checks input-token headroom. The separate provider ceiling supplies a second control because enforcement can lag. Denied reservations and provider failures return the rule-based review.

Preserve the ledger across deployments and key rotation. Review the approved rates before changing model or tier. Track quota denials, selection outcomes, latency, and provider usage. Keep raw IP addresses and lease data out of operations logs and Postgres.

## Verify and promote

- Require a clean Node 24 install, production audit, lint, type checking, coverage, deterministic evaluation, production build, browser QA, and a current Texas source review. Follow [the source review checklist](../LEGAL_SOURCE_REVIEW.md).
- Verify limits in staging with concurrent requests across two workers. Check month rollover, timeout, lease recovery, provider failure, and Postgres unavailability. Verify extraction warnings in the UI and both downloads.
- Run `npm run evaluate:model` with a dedicated staging `BYS_EVAL_OPENAI_API_KEY`. Use the synthetic fixtures to verify zero unsupported published excerpts and at least 80% recall. Record the intake, disclosure, extraction warning, and downloads with Narrator and Edge and with NVDA and Chrome.
- Deploy the patched version with AI disabled. Record the production deployment ID as a rollback target and verify a signed-out rule-based review.
- Deploy with `BYS_AI_ENABLED=1` after sign-off. Enable the existing ledger with `UPDATE bys_admission.ai_budget SET enabled = true WHERE singleton;`. Verify a signed-out synthetic review with opt-in, an exact excerpt, one reservation, and a corresponding provider call.

To pause provider calls, run `UPDATE bys_admission.ai_budget SET enabled = false WHERE singleton;` in production. Verify a signed-out rule-based review. Roll back to the recorded patched deployment if the full review path fails. Preserve the monthly ledger.
