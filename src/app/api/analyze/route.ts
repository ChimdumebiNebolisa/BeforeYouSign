import { NextResponse } from "next/server";

import { runAnalysisPipeline } from "@/lib/analysis/pipeline/run-analysis";
import type { PdfExtractor } from "@/lib/analysis/pipeline/types";

export const runtime = "nodejs";
export const maxDuration = 300;

let cachedExtractPdfTextPages: PdfExtractor | null = null;

async function getExtractPdfTextPages(): Promise<PdfExtractor> {
  if (cachedExtractPdfTextPages) {
    return cachedExtractPdfTextPages;
  }

  const mod = await import("@/lib/pdf/extract-text");
  cachedExtractPdfTextPages = mod.extractPdfTextPages;
  return cachedExtractPdfTextPages;
}

export async function POST(request: Request) {
  const extractPdfTextPages = await getExtractPdfTextPages();
  if (request.headers.get("accept") === "application/x-ndjson") {
    // Do not commit a streaming response until admission and extraction succeed.
    const encoder = new TextEncoder();
    let sink: ReadableStreamDefaultController<Uint8Array> | undefined;
    const started = Promise.withResolvers<Response>();
    const send = (value: unknown) => sink?.enqueue(encoder.encode(JSON.stringify(value) + "\n"));
    const result = runAnalysisPipeline({
      request, extractPdfTextPages,
      progress(stage) {
        if (stage === 1) {
          const stream = new ReadableStream<Uint8Array>({
            start(controller) { sink = controller; },
            cancel() { sink = undefined; },
          });
          started.resolve(new Response(stream, {
            headers: { "Content-Type": "application/x-ndjson", "Cache-Control": "no-store" },
          }));
        }
        send({ stage });
      },
    }).then(({ response, httpStatus }) => {
      if (!sink) return jsonResponse(response, httpStatus);
      send({ response });
      sink.close();
      return started.promise;
    });
    return Promise.race([started.promise, result]);
  }
  const { response, httpStatus } = await runAnalysisPipeline({ request, extractPdfTextPages });
  return jsonResponse(response, httpStatus);
}

function jsonResponse(response: Awaited<ReturnType<typeof runAnalysisPipeline>>["response"], httpStatus: number) {

  const retryAfterSeconds =
    !response.ok && typeof response.error === "object" && response.error.code === "rate_limited"
      ? response.error.retryAfterSeconds
      : undefined;

  return NextResponse.json(response, {
    status: httpStatus,
    headers: {
      "Cache-Control": "no-store",
      ...(retryAfterSeconds === undefined ? {} : { "Retry-After": String(retryAfterSeconds) }),
    },
  });
}
