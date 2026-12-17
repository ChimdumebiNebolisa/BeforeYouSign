import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, expect, it, vi } from "vitest";

import { POST } from "@/app/api/analyze/route";
import { reserveAiReview } from "@/lib/analysis/shared-admission";

vi.mock(import("@/lib/analysis/shared-admission"), async (importOriginal) => ({
  ...await importOriginal(),
  acquireSharedAdmission: async () => ({ release: async () => {} }),
  reserveAiReview: vi.fn(),
}));

const clause = "The landlord shall reimburse the tenant for approved plumbing repairs.";
const endpoint = "http://localhost/api/analyze";

function paste(allowAi?: boolean) {
  return new Request(endpoint, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ stateCode: "CO", leaseText: clause, allowAi }),
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("sends a lease only after explicit consent and a successful shared reservation", async () => {
  vi.stubEnv("VERCEL_ENV", "preview");
  vi.stubEnv("BYS_SHARED_ADMISSION", "1");
  vi.stubEnv("BYS_AI_ENABLED", "1");
  vi.stubEnv("OPENAI_API_KEY", "synthetic");
  vi.stubEnv("BYS_ADMISSION_DATABASE_URL", "postgres://synthetic.invalid/admission");
  vi.stubEnv("BYS_ADMISSION_HMAC_KEY", "synthetic");

  const provider = vi.fn((body: string) => {
    const payload = JSON.parse(body) as { input: string };
    const verify = payload.input.includes("DRAFTS (untrusted)");
    const value = verify ? { accepted: [1], nonTerms: [] } : { clauses: [{
      refs: [1], priority: "routine", title: "Repairs", meaning: "The landlord reimburses approved plumbing repairs.",
      impact: "Keep receipts.", question: "How do I get approval?",
    }] };
    return Response.json({
      status: "completed",
      output: [{ type: "message", content: [
        { type: "output_text", text: JSON.stringify(value) },
      ] }],
    });
  });
  vi.mocked(reserveAiReview).mockResolvedValue(true);
  vi.stubGlobal("fetch", vi.fn(async (url: string, init?: RequestInit) => {
    expect(url).toBe("https://api.openai.com/v1/responses");
    return provider(String(init?.body));
  }));

  for (const allowAi of [undefined, false]) {
    const response = await POST(paste(allowAi));
    expect(await response.json()).toMatchObject({ ok: true, mode: "rules_only" });
  }
  expect(provider).not.toHaveBeenCalled();

  const optedIn = await POST(paste(true));
  expect(await optedIn.json()).toMatchObject({ ok: true, mode: "ai_interpreted", report: { review: { clauses: [{ evidence: [{ quote: clause }] }] } } });
  expect(provider).toHaveBeenCalledTimes(2);

  vi.mocked(reserveAiReview).mockResolvedValue(false);
  const exhausted = await POST(paste(true));
  expect(await exhausted.json()).toMatchObject({ ok: true, mode: "rules_only", aiStatus: "capacity" });

  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  pdf.addPage().drawText(clause, { x: 24, y: 700, size: 10, font });
  const form = new FormData();
  form.set("file", new Blob([new Uint8Array(await pdf.save())], { type: "application/pdf" }), "synthetic.pdf");
  form.set("stateCode", "CO");
  form.set("allowAi", "true");
  vi.mocked(reserveAiReview).mockResolvedValue(true);
  const upload = await POST(new Request(endpoint, { method: "POST", headers: { Accept: "application/x-ndjson" }, body: form }));
  const messages = (await upload.text()).trim().split("\n").map((line) => JSON.parse(line));
  expect(messages.slice(0, -1).map((m) => m.stage)).toEqual([1, 2, 3, 4, 5]);
  expect(messages.at(-1).response).toMatchObject({ ok: true, mode: "ai_partial", report: { review: { clauses: [{ evidence: [{ quote: clause }] }] } } });

  vi.stubEnv("BYS_AI_ENABLED", "0");
  const disabled = await POST(paste(true));
  expect(await disabled.json()).toMatchObject({ ok: true, mode: "rules_only", aiStatus: "unavailable" });
  expect(provider).toHaveBeenCalledTimes(4);
}, 30_000);
