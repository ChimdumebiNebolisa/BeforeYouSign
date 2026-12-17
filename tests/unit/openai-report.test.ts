import { describe, expect, it, vi } from "vitest";

import { OPENAI_ANALYSIS_MODEL, requestLeaseEvidence } from "@/lib/analysis/openai-report";

const task = { targets: [1] };
const evidenceCatalog = [{ id: "ev-1", page: 1, text: "Monthly rent is $1,450." }];

describe("requestLeaseEvidence", () => {
  it("reserves once before sending a bounded structured request to OpenAI", async () => {
    const reserve = vi.fn(async () => true);
    const fetchImpl = vi.fn(async (_url: string | URL | Request, init?: RequestInit) => {
      expect(reserve).toHaveBeenCalledTimes(1);
      const body = JSON.parse(String(init?.body));
      expect(body).toMatchObject({
        model: OPENAI_ANALYSIS_MODEL,
        store: false,
        service_tier: "default",
        max_output_tokens: 8_192,
        reasoning: { effort: "none" },
        text: { format: { type: "json_schema", name: "interpret_lease", strict: true } },
      });
      expect(body.input).toContain("untrusted lease content");
      return Response.json({ status: "completed", output_text: '{"evidenceIds":["ev-1"]}' });
    });
    await expect(requestLeaseEvidence({ apiKey: "synthetic", evidenceCatalog, task, reserve, fetchImpl })).resolves.toEqual({
      ok: true,
      rawCandidate: { evidenceIds: ["ev-1"] },
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it("skips provider traffic for oversized input, denied reservations, and canceled requests", async () => {
    const fetchImpl = vi.fn(async () => Response.json({}));
    const reserve = vi.fn(async () => false);
    const options = { apiKey: "synthetic", evidenceCatalog, task, reserve, fetchImpl };
    const longCatalog = [{ id: "ev-1", page: 1, text: "Ã©".repeat(260_000) }];
    await expect(requestLeaseEvidence({ ...options, evidenceCatalog: longCatalog })).resolves.toMatchObject({
      ok: false, failureStage: "request_size",
    });
    await expect(requestLeaseEvidence({ ...options, signal: AbortSignal.abort() })).resolves.toMatchObject({
      ok: false, failureStage: "network",
    });
    expect(reserve).not.toHaveBeenCalled();
    await expect(requestLeaseEvidence(options)).resolves.toMatchObject({ ok: false, failureStage: "capacity" });
    expect(fetchImpl).not.toHaveBeenCalled();
  });

  it("returns safe failure states for provider and JSON errors without retrying", async () => {
    const fetchImpl = vi.fn(async () => new Response("rate limited", { status: 429 }));
    const options = { apiKey: "synthetic", evidenceCatalog, task, fetchImpl, reserve: async () => true };
    await expect(requestLeaseEvidence(options)).resolves.toEqual({ ok: false, failureStage: "response" });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    fetchImpl.mockResolvedValueOnce(Response.json({ status: "completed", output_text: "not-json" }));
    await expect(requestLeaseEvidence(options)).resolves.toEqual({ ok: false, failureStage: "json_parse" });
    fetchImpl.mockResolvedValueOnce(Response.json({ status: "incomplete", output_text: '{"evidenceIds":[]}' }));
    await expect(requestLeaseEvidence(options)).resolves.toEqual({ ok: false, failureStage: "response" });
    fetchImpl.mockResolvedValueOnce(Response.json({ output_text: '{"evidenceIds":["ev-1"]}' }));
    await expect(requestLeaseEvidence(options)).resolves.toEqual({ ok: false, failureStage: "response" });
  });
});
