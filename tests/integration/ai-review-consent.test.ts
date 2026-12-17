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
    const catalog = JSON.parse(payload.input.split("EVIDENCE_CATALOG:\n")[1]!) as { id: string }[];
    return Response.json({
      status: "completed",
      output: [{ type: "message", content: [
        { type: "output_text", text: JSON.stringify({ evidenceIds: [catalog[0]!.id] }) },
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
  expect(await optedIn.json()).toMatchObject({ ok: true, mode: "model_grounded", aiEvidence: [{ quote: clause }] });
  expect(provider).toHaveBeenCalledTimes(1);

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
  const upload = await POST(new Request(endpoint, { method: "POST", body: form }));
  expect(await upload.json()).toMatchObject({ ok: true, mode: "model_grounded", aiEvidence: [{ quote: clause }] });

  vi.stubEnv("BYS_AI_ENABLED", "0");
  const disabled = await POST(paste(true));
  expect(await disabled.json()).toMatchObject({ ok: true, mode: "rules_only", aiStatus: "unavailable" });
  expect(provider).toHaveBeenCalledTimes(2);
}, 30_000);
