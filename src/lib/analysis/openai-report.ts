import type { GroundingSummary } from "./pipeline/types";
import { interpretationSchema, verificationSchema } from "@/lib/analysis/model-candidate-schema";
import { buildInterpretationPrompt, type EvidenceCatalogItem, type ReviewTask } from "@/lib/analysis/model-prompt";

export const OPENAI_ANALYSIS_MODEL = "gpt-6-luna";
export const MAX_OPENAI_REQUEST_BYTES = 240 * 1024;

const MAX_TIMEOUT_MS = 105_000;

function analysisTimeoutMs(): number {
  const configured = Number(process.env.BYS_AI_TIMEOUT_MS);
  if (!Number.isFinite(configured) || configured <= 0) return MAX_TIMEOUT_MS;
  return Math.min(Math.floor(configured), MAX_TIMEOUT_MS);
}

function responseOutputText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const response = value as Record<string, unknown>;
  if (response.status !== "completed") return "";
  if (typeof response.output_text === "string") return response.output_text;
  if (!Array.isArray(response.output)) return "";

  return response.output
    .flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const content = (item as Record<string, unknown>).content;
      return Array.isArray(content) ? content : [];
    })
    .map((item) => {
      if (!item || typeof item !== "object") return "";
      const text = (item as Record<string, unknown>).text;
      return typeof text === "string" ? text : "";
    })
    .join("");
}

export function buildLeaseEvidenceRequest(catalog: EvidenceCatalogItem[], task: ReviewTask) {
  return {
    model: OPENAI_ANALYSIS_MODEL,
    reasoning: { effort: "none" },
    service_tier: "default",
    max_output_tokens: task.drafts ? 2_048 : Math.min(8_192, 1_264 + (task.targets.length - 1) * 288),
    store: false,
    input: buildInterpretationPrompt(catalog, task),
    text: {
      format: {
        type: "json_schema",
        name: task.drafts ? "verify_interpretations" : "interpret_lease",
        strict: true,
        schema: task.drafts ? verificationSchema : interpretationSchema,
      },
    },
  } as const;
}

// Charge the ledger for one input token per serialized UTF-8 byte plus framing,
// cache writes, maximum output and a 10% margin. Stay below the long-context tier.
export function reservationMicros(bytes: number, outputTokens: number): number {
  return Math.ceil(((bytes + 4096) * 0.125 + outputTokens * 0.5) * 1.1);
}

type ProviderInput = {
  apiKey: string;
  reserve: (micros: number) => Promise<boolean>;
  signal?: AbortSignal;
  usage?: GroundingSummary["usage"];
  fetchImpl?: typeof fetch;
};

export function requestLeaseEvidence(input: ProviderInput & {
  evidenceCatalog: EvidenceCatalogItem[];
  task: ReviewTask;
}) {
  return requestStructured(input, buildLeaseEvidenceRequest(input.evidenceCatalog, input.task));
}

export async function requestStructured(input: ProviderInput, request: { max_output_tokens: number }): Promise<
  | { ok: true; rawCandidate: unknown }
  | { ok: false; failureStage: "request_size" | "capacity" | "network" | "response" | "json_parse" }
> {
  const body = JSON.stringify(request);
  if (Buffer.byteLength(body) > MAX_OPENAI_REQUEST_BYTES) return { ok: false, failureStage: "request_size" };
  const timeout = AbortSignal.timeout(analysisTimeoutMs());
  const signal = input.signal ? AbortSignal.any([timeout, input.signal]) : timeout;

  try {
    signal.throwIfAborted();
    if (!(await input.reserve(reservationMicros(Buffer.byteLength(body), request.max_output_tokens)))) return { ok: false, failureStage: "capacity" };
    signal.throwIfAborted();
    if (input.usage) input.usage.calls++;
    const response = await (input.fetchImpl ?? fetch)("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${input.apiKey}`,
        "Content-Type": "application/json",
      },
      body,
      cache: "no-store",
      signal,
    });

    if (!response.ok) return { ok: false, failureStage: "response" };
    const data = await response.json().catch(() => null);
    const tokens = data?.usage;
    if (input.usage && Number.isSafeInteger(tokens?.input_tokens) && Number.isSafeInteger(tokens.output_tokens)) {
      input.usage.measured++;
      input.usage.input += tokens.input_tokens;
      input.usage.output += tokens.output_tokens;
      input.usage.cached += tokens.input_tokens_details?.cached_tokens ?? 0;
    }
    const outputText = responseOutputText(data);
    if (!outputText.trim()) return { ok: false, failureStage: "response" };

    try {
      return { ok: true, rawCandidate: JSON.parse(outputText) };
    } catch {
      return { ok: false, failureStage: "json_parse" };
    }
  } catch {
    return { ok: false, failureStage: "network" };
  }
}
