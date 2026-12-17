import { MAX_AI_EXCERPTS } from "@/lib/analysis/model-candidate-schema";
import { buildEvidenceSelectionPrompt, type EvidenceCatalogItem } from "@/lib/analysis/model-prompt";

export const OPENAI_ANALYSIS_MODEL = "gpt-6-luna";
export const MAX_OPENAI_REQUEST_BYTES = 64 * 1024;

const MAX_TIMEOUT_MS = 30_000;

function analysisTimeoutMs(): number {
  const configured = Number(process.env.BYS_AI_TIMEOUT_MS);
  if (!Number.isFinite(configured) || configured <= 0) return process.env.VERCEL ? 12_000 : 20_000;
  return Math.min(Math.floor(configured), MAX_TIMEOUT_MS);
}

function responseOutputText(value: unknown): string {
  if (!value || typeof value !== "object") return "";
  const response = value as Record<string, unknown>;
  if (response.status && response.status !== "completed") return "";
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

export function buildLeaseEvidenceRequest(evidenceCatalog: EvidenceCatalogItem[]) {
  return {
    model: OPENAI_ANALYSIS_MODEL,
    reasoning: { effort: "none" },
    service_tier: "default",
    max_output_tokens: 1_024,
    store: false,
    input: buildEvidenceSelectionPrompt(evidenceCatalog),
    text: {
      format: {
        type: "json_schema",
        name: "lease_evidence_selection",
        strict: true,
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            evidenceIds: {
              type: "array",
              maxItems: MAX_AI_EXCERPTS,
              items: { type: "string", maxLength: 160 },
            },
          },
          required: ["evidenceIds"],
        },
      },
    },
  } as const;
}

export async function requestLeaseEvidence(input: {
  apiKey: string;
  evidenceCatalog: EvidenceCatalogItem[];
  reserve?: () => Promise<boolean>;
  signal?: AbortSignal;
  fetchImpl?: typeof fetch;
}): Promise<
  | { ok: true; rawCandidate: unknown }
  | { ok: false; failureStage: "request_size" | "capacity" | "network" | "response" | "json_parse" }
> {
  const body = JSON.stringify(buildLeaseEvidenceRequest(input.evidenceCatalog));
  if (Buffer.byteLength(body) > MAX_OPENAI_REQUEST_BYTES) return { ok: false, failureStage: "request_size" };
  const timeout = AbortSignal.timeout(analysisTimeoutMs());
  const signal = input.signal ? AbortSignal.any([timeout, input.signal]) : timeout;

  try {
    signal.throwIfAborted();
    if (input.reserve && !(await input.reserve())) return { ok: false, failureStage: "capacity" };
    signal.throwIfAborted();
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
