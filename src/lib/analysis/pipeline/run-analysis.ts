import { finishReview } from "@/lib/analysis/finish-review";
import type { AnalysisProblem } from "@/lib/analysis/limits";
import { analyzeDocument } from "@/lib/analysis/pipeline/analyze-document";
import { assembleSuccessResponse } from "@/lib/analysis/pipeline/assemble-response";
import { runDeterministicAnalysis } from "@/lib/analysis/pipeline/deterministic";
import { createOpenAiAnalyzer } from "@/lib/analysis/pipeline/openai-analyzer";
import type {
  AnalysisEngine,
  AnalysisResponse,
  PdfExtractor,
} from "@/lib/analysis/pipeline/types";
import {
  acquireClientSlot,
  consumeAnalysisAllowance,
  createRequestId,
  getClientKey,
  parseAnalysisInput,
  releaseClientSlot,
} from "@/lib/analysis/pipeline/validate-intake";
import { acquireSharedAdmission, usesSharedAdmission } from "@/lib/analysis/shared-admission";
import { emitSafeAnalysisEvent } from "@/lib/observability/safe-analysis-events";
import { getStateName, propertyState } from "@/lib/jurisdiction/states";

export async function runAnalysisPipeline(input: {
  request: Request;
  extractPdfTextPages: PdfExtractor;
  analyzer?: AnalysisEngine;
  progress?: (stage: number) => void;
}): Promise<{ response: AnalysisResponse; httpStatus: number }> {
  const requestId = createRequestId();
  const startedAt = Date.now();
  const analyzer: AnalysisEngine = input.analyzer ?? createOpenAiAnalyzer();

  const admission = usesSharedAdmission()
    ? await acquireSharedAdmission(input.request, requestId)
    : acquireLocalAdmission(input.request);
  if ("problem" in admission) {
    const problem = admission.problem;
    emitSafeAnalysisEvent({
      requestId,
      stage: "validating_input",
      failureCode: problem.code,
      durationMs: Date.now() - startedAt,
    });
    return {
      httpStatus: problem.httpStatus,
      response: {
        ok: false,
        requestId,
        stage: "validating_input",
        error: {
          code: problem.code,
          message: problem.message,
          ...(problem.retryAfterSeconds !== undefined
            ? { retryAfterSeconds: problem.retryAfterSeconds }
            : {}),
        },
      },
    };
  }

  try {
    const parsed = await parseAnalysisInput(input.request);
    if (!parsed.ok) {
      emitSafeAnalysisEvent({
        requestId,
        stage: "validating_input",
        failureCode: parsed.problem.code,
        durationMs: Date.now() - startedAt,
      });
      return {
        httpStatus: parsed.problem.httpStatus,
        response: {
          ok: false,
          requestId,
          stage: "validating_input",
          error: {
            code: parsed.problem.code,
            message: parsed.problem.message,
            ...(parsed.problem.limit !== undefined ? { limit: parsed.problem.limit } : {}),
            ...(parsed.problem.actual !== undefined ? { actual: parsed.problem.actual } : {}),
          },
        },
      };
    }

    const documentResult = await analyzeDocument(parsed.input, input.extractPdfTextPages);
    if (!documentResult.ok) {
      emitSafeAnalysisEvent({
        requestId,
        stage: "extracting_text",
        failureCode: documentResult.problem.code,
        durationMs: Date.now() - startedAt,
      });
      return {
        httpStatus: documentResult.problem.httpStatus,
        response: {
          ok: false,
          requestId,
          stage: "extracting_text",
          error: {
            code: documentResult.problem.code,
            message: documentResult.problem.message,
            ...(documentResult.problem.limit !== undefined
              ? { limit: documentResult.problem.limit }
              : {}),
            ...(documentResult.problem.actual !== undefined
              ? { actual: documentResult.problem.actual }
              : {}),
          },
        },
      };
    }

    const location = propertyState(documentResult.document.pages[0]?.text ?? "");
    if (location && parsed.input.stateCode !== "US" && location.code !== parsed.input.stateCode) {
      return {
        httpStatus: 400,
        response: {
          ok: false, requestId, stage: "validating_input",
          error: { code: "invalid_input", message: "The rental address says " + location.name +
            ", but you selected " + getStateName(parsed.input.stateCode) + ". Check the rental address or turn off Texas checks." },
        },
      };
    }
    const deterministic = runDeterministicAnalysis(
      documentResult.document.pages,
      parsed.input.stateCode,
    );

    const engine = await analyzer({
      document: documentResult.document,
      deterministic,
      allowAi: parsed.input.allowAi,
      signal: input.request.signal,
      progress: input.progress,
    });

    const response = assembleSuccessResponse({
      requestId, fileName: parsed.input.fileName, fileSizeBytes: parsed.fileSizeBytes,
      contentType: documentResult.contentType, stateCode: parsed.input.stateCode,
      document: documentResult.document, deterministic, engine,
    });
    if (parsed.input.allowAi && response.report && !input.analyzer) {
      await finishReview(response, input.request.signal).catch(() => undefined);
    }
    input.progress?.(5);
    emitSafeAnalysisEvent({
      requestId,
      stage: "completed",
      mode: engine.mode,
      pageCount: documentResult.document.pages.length,
      totalChars: documentResult.document.extraction.totalChars,
      durationMs: Date.now() - startedAt,
      groundedClaims: engine.groundingSummary?.groundedClaims,
      droppedClaims: engine.groundingSummary?.droppedClaims,
      aiStatus: engine.aiStatus,
    });

    return {
      httpStatus: 200,
      response,
    };
  } catch {
    emitSafeAnalysisEvent({
      requestId,
      stage: "failed",
      failureCode: "analysis_failed",
      durationMs: Date.now() - startedAt,
    });
    return {
      httpStatus: 500,
      response: {
        ok: false,
        requestId,
        stage: "failed",
        error: "We hit an unexpected server error while processing this request. Please retry.",
      },
    };
  } finally {
    await admission.release();
  }
}

function acquireLocalAdmission(request: Request): { problem: AnalysisProblem } | { release: () => void } {
  const key = getClientKey(request);
  const slotProblem = acquireClientSlot(key);
  if (slotProblem) return { problem: slotProblem } as const;
  const allowanceProblem = consumeAnalysisAllowance(key);
  if (allowanceProblem) {
    releaseClientSlot(key);
    return { problem: allowanceProblem } as const;
  }
  return { release: () => releaseClientSlot(key) } as const;
}
