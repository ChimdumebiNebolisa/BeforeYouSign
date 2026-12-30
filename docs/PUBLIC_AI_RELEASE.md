# Public AI release

Public review requires no account. The renter confirms the review after seeing the OpenAI disclosure. The server publishes interpretations with exact citations after a second model pass checks their meaning. Rules supply separate money, deadline and review-priority checks.

## Prepare staging and production

1. Create separate Neon Free projects for staging and production. Run [the admission schema](../db/analysis-admission.sql) in each project. Set `BYS_ADMISSION_DATABASE_URL` to that project's direct Postgres connection URL. Set a stable, separately generated `BYS_ADMISSION_HMAC_KEY` for each environment. Scope staging variables to its Preview Git branch and production variables to Production.
2. Enable `BYS_SHARED_ADMISSION=1` on protected staging. Vercel production always requires shared Postgres admission. Confirm Vercel supplies `x-vercel-forwarded-for`. Requests without a trusted address share a client bucket.
3. Verify which OpenAI project owns the existing shared key. Verify an enforced $25 calendar-month limit that applies to the key. Prefer the key-level limit if its project has other workloads. Verify permission for standard-tier `gpt-6-luna` Responses and the input-token count used in staging. Set the same `OPENAI_API_KEY` as a server secret in protected Preview and Production. Keep Production `BYS_AI_ENABLED=0` until all release checks pass.
4. Apply a Vercel WAF fixed-window rule for `POST /api/analyze`, keyed by source IP, with 10 requests per minute and a 429 response. Keep preview deployments protected.
5. Require the GitHub Actions `ci` and `legal-freshness` jobs in Vercel Deployment Checks. Use manual promotion until those checks control production aliasing.

The application limits admission to five review attempts and 15 question attempts per client per ten minutes, sharing 30 requests globally per hour. It allows four concurrent reviews across all instances and one per client. Leases expire after 300 seconds. If shared admission cannot make a decision, the route returns 503 before reading the lease. Postgres stores admission timestamps, request leases, and client HMACs. Admission deletes attempts older than the global window.

## Initialize and protect the budget

The schema creates a paused budget for the current UTC month. Reapplying it preserves an existing budget. If you migrate from Redis, keep the old budget paused. Carry over the current month's reservations before you enable the new budget. Use the larger of the reserved balance and provider-reported usage if they differ. Keep those amounts in millionths of a dollar.

```sql
SELECT enabled, month, reserved_microdollars FROM bys_admission.ai_budget;
```

Summary and question calls use the same reservation ledger. Each question can require two calls. Verify that the public question endpoint rejects missing or expired review tokens. Keep lease text and chat out of logs.

The monthly limits are $23 for production and $1 for staging, including evaluations, measured in UTC. Reserve before each call. Budget one input token per serialized request byte plus 4,096 tokens for framing. Use the [model cache-write and output rates](https://developers.openai.com/api/docs/models/gpt-6-luna) with a 10% margin. Reject requests over 240 KiB. Limit output to 8,192 tokens for interpretation and 2,048 for verification. The review stops requesting AI at $0.50 or the deadline. Return partial results with coverage warnings or a rule-based report if no interpretations passed.

Preserve the ledger across deployments and key rotation. Review the approved rates before changing model or tier. Track quota denials, verification outcomes, latency, and provider usage. Keep raw IP addresses and lease data out of operations logs and Postgres.

## Verify and promote

- Require a clean Node 24 install, production audit, lint, type checking, coverage, deterministic evaluation, production build, browser QA, and current sources for all six Texas topics. Follow [the source verification checklist](../LEGAL_SOURCE_REVIEW.md).
- Verify limits in staging with concurrent requests across two workers. Check month rollover, timeout, lease recovery, provider failure, and Postgres unavailability. Verify extraction warnings in the UI and the report download.
- Run `npm run evaluate:model` using the shared `OPENAI_API_KEY` and `BYS_EVAL_ADMISSION_DATABASE_URL` for the staging database. The evaluation charges its reservations to that staging ledger. Check amended terms and follow the [public lease checklist](../evaluation/reviews/lease-interpretation.md). Record the intake, disclosure, extraction warning, and downloads with Narrator and Edge and with NVDA and Chrome in an interactive test session.
- Deploy the patched version with AI disabled. Record the production deployment ID as a rollback target and verify a signed-out rule-based review.
- Deploy with `BYS_AI_ENABLED=1` after sign-off. Enable the existing ledger with `UPDATE bys_admission.ai_budget SET enabled = true WHERE singleton;`. Verify a signed-out synthetic review with the processing notice, a cited interpretation and a reservation for every provider call.

To pause provider calls, run `UPDATE bys_admission.ai_budget SET enabled = false WHERE singleton;` in production. Verify a signed-out rule-based review. Roll back to the recorded patched deployment if the full review path fails. Preserve the monthly ledger.
