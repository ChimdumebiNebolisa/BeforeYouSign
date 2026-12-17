import { beforeAll, describe, expect, it } from "vitest";

import { selectModelEvidence } from "@/lib/analysis/ground-model-claims";
import { parseModelEvidenceIds } from "@/lib/analysis/model-candidate-schema";
import { reserveAiReview } from "@/lib/analysis/shared-admission";
import {
  buildLeaseEvidenceRequest,
  MAX_OPENAI_REQUEST_BYTES,
  requestLeaseEvidence,
} from "@/lib/analysis/openai-report";
import { createEvidenceRegistry } from "@/lib/evidence/registry";
import { normalizeLeasePageText } from "@/lib/pdf/normalize";

const LIVE_FIXTURES = [
  "Tenant shall pay monthly rent of $1,450 on the first day of each month.",
  "Tenant shall pay a refundable security deposit of $900 before move-in.",
  "Tenant must give 30 days written notice before moving out.",
  "Resident is responsible for electric service and must place it in the resident's name.",
  "Tenant must obtain the landlord's written consent before keeping an animal.",
];

const describeLiveModel = process.env.BYS_LIVE_MODEL_EVAL === "1" ? describe : describe.skip;

describeLiveModel("live model evaluation", () => {
  const apiKey = process.env.OPENAI_API_KEY?.trim() ?? "";

  beforeAll(() => {
    const stagingDatabase = process.env.BYS_EVAL_ADMISSION_DATABASE_URL?.trim();
    expect(Boolean(stagingDatabase && process.env.VERCEL_ENV === "preview" &&
      process.env.BYS_ADMISSION_DATABASE_URL === stagingDatabase), "Use npm run evaluate:model with the staging-only database URL").toBe(true);
  });

  it("keeps bounded standard-tier input within the reservation headroom", async () => {
    expect(apiKey, "The shared OPENAI_API_KEY is required").toBeTruthy();
    expect(await reserveAiReview(), "A staging budget reservation is required").toBe(true);
    const evidenceCatalog = [{ id: "ev-synthetic", page: 1, text: "$,A1Ã©.".repeat(1_000) }];
    while (Buffer.byteLength(JSON.stringify(buildLeaseEvidenceRequest(evidenceCatalog))) < MAX_OPENAI_REQUEST_BYTES - 128) {
      evidenceCatalog[0]!.text += "$,A1Ã©.".repeat(8);
    }
    const { input, model, text, reasoning } = buildLeaseEvidenceRequest(evidenceCatalog);
    expect(Buffer.byteLength(JSON.stringify(buildLeaseEvidenceRequest(evidenceCatalog)))).toBeLessThanOrEqual(MAX_OPENAI_REQUEST_BYTES);
    const response = await fetch("https://api.openai.com/v1/responses/input_tokens", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ input, model, text, reasoning }),
      signal: AbortSignal.timeout(20_000),
    });
    expect(response.ok, "OpenAI must confirm token count for the bounded request").toBe(true);
    const usage = await response.json() as { input_tokens: number };
    expect(usage.input_tokens).toBeGreaterThan(0);
    expect(usage.input_tokens).toBeLessThanOrEqual(128_000);
  }, 25_000);

  it("publishes zero unsupported excerpts and recalls at least 80% of annotated clauses", async () => {
    expect(apiKey, "The shared OPENAI_API_KEY is required").toBeTruthy();
    let recalled = 0;
    let unsupported = 0;
    const durationsMs: number[] = [];
    for (let run = 0; run < 3; run += 1) {
      for (const [index, quote] of LIVE_FIXTURES.entries()) {
        const pages = [{ page: 1, text: normalizeLeasePageText("This document is a residential rental agreement.\n\n" + quote) }];
        const registry = createEvidenceRegistry(`live-fixture-${index}`, pages);
        const evidenceCatalog = registry.chunks.map(({ id, page, text }) => ({ id, page, text }));
        const started = performance.now();
        const result = await requestLeaseEvidence({ apiKey, evidenceCatalog, reserve: reserveAiReview });
        durationsMs.push(Math.round(performance.now() - started));
        expect(result.ok, `Provider failure for fixture ${index + 1}, run ${run + 1}`).toBe(true);
        if (!result.ok) continue;
        const ids = parseModelEvidenceIds(result.rawCandidate);
        expect(ids).not.toBeNull();
        const accepted = selectModelEvidence({
          ids: ids ?? [], catalogIds: new Set(evidenceCatalog.map(({ id }) => id)), registry, pages,
        });
        if (accepted.some((excerpt) => excerpt.quote === quote)) recalled += 1;
        unsupported += accepted.filter((excerpt) => excerpt.quote !== quote).length;
      }
    }

    const recall = recalled / (LIVE_FIXTURES.length * 3);
    durationsMs.sort((a, b) => a - b);
    console.info(JSON.stringify({
      recall, unsupported, runs: 3,
      p50Ms: durationsMs[Math.ceil(durationsMs.length * 0.5) - 1],
      p95Ms: durationsMs[Math.ceil(durationsMs.length * 0.95) - 1],
    }));
    expect(unsupported).toBe(0);
    expect(recall).toBeGreaterThanOrEqual(0.8);
  }, 480_000);
});
