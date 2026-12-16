import { createCanvas } from "@napi-rs/canvas";
import { PDFDocument, StandardFonts } from "pdf-lib";
import { afterEach, expect, it } from "vitest";

import { POST } from "@/app/api/analyze/route";
import type { AnalysisSuccessResponse } from "@/lib/analysis/pipeline/types";
import { resetAnalysisLimitStateForTests } from "@/lib/analysis/pipeline/validate-intake";
import { buildChecklistMarkdown } from "@/lib/checklist-export";
import { buildReportMarkdown } from "@/lib/report-export";

afterEach(() => resetAnalysisLimitStateForTests());

async function reviewPdf({ readable, scanned }: { readable: boolean; scanned: boolean }) {
  const pdf = await PDFDocument.create();
  if (readable) {
    const page = pdf.addPage();
    const font = await pdf.embedFont(StandardFonts.Helvetica);
    for (let index = 0; index < 16; index += 1) {
      page.drawText(`Section ${index + 1}. This agreement describes the property and shared spaces near the home.`, {
        x: 30, y: 700 - index * 20, size: 10, font,
      });
    }
  }
  if (scanned) {
    const page = pdf.addPage();
    const canvas = createCanvas(450, 100);
    const context = canvas.getContext("2d");
    context.font = "18px sans-serif";
    context.fillText("Early termination fee: $2,400.", 12, 36);
    const image = await pdf.embedPng(canvas.toBuffer("image/png"));
    page.drawImage(image, { x: 30, y: 700, width: 450, height: 100 });
  }

  const body = new FormData();
  const bytes = new Uint8Array(await pdf.save());
  body.set("file", new Blob([bytes], { type: "application/pdf" }), "synthetic.pdf");
  body.set("stateCode", "CO");
  return POST(new Request("http://localhost/api/analyze", { method: "POST", body }));
}

it("rejects an image-only PDF without treating a generated page separator as text", async () => {
  const response = await reviewPdf({ readable: false, scanned: true });
  expect(response.status).toBe(422);
  expect(await response.json()).toMatchObject({ ok: false, error: { code: "extraction_empty" } });
}, 30_000);

it("preserves an unreadable addendum page number in the result and both exports", async () => {
  const response = await reviewPdf({ readable: true, scanned: true });
  expect(response.status).toBe(200);
  const result = await response.json() as AnalysisSuccessResponse;
  expect(result.document.extraction).toMatchObject({ coverageStatus: "partial", unreadablePages: [2] });
  expect(result.extractedPages[1]).toEqual({ page: 2, text: "" });
  expect(result.report).not.toBeNull();
  const exports = { ...result, report: result.report!, extraction: result.document.extraction };
  expect(buildReportMarkdown(exports)).toContain("No readable text was extracted from page 2.");
  expect(buildChecklistMarkdown(exports)).toContain("No readable text was extracted from page 2.");
}, 30_000);

it("keeps a readable PDF complete without including a synthetic page separator", async () => {
  const response = await reviewPdf({ readable: true, scanned: false });
  expect(response.status).toBe(200);
  const result = await response.json() as AnalysisSuccessResponse;
  expect(result.document.extraction.coverageStatus).toBe("complete");
  expect(result.extractedPages[0]?.text).not.toContain("-- 1 of 1");
}, 30_000);
