import { createHmac } from "node:crypto";
import { isIP } from "node:net";
import postgres, { type Sql } from "postgres";

import { ANALYSIS_LIMITS, createAnalysisProblem, type AnalysisProblem } from "@/lib/analysis/limits";

const LEASE_MS = 300_000;
const PRODUCTION_AI_RESERVATION_LIMIT = 23_000_000;
const STAGING_AI_RESERVATION_LIMIT = 1_000_000;
const AI_RESERVATION = 20_000;

let sql: Sql | undefined;

function admissionDatabase(): Sql {
  const url = process.env.BYS_ADMISSION_DATABASE_URL;
  if (!url) throw new Error("Shared admission is unavailable");
  if (sql) return sql;
  const { hostname } = new URL(url);
  sql = postgres(url, {
    ssl: hostname === "127.0.0.1" || hostname === "localhost" ? false : "verify-full",
    max: 1,
    prepare: false,
    connect_timeout: 5,
    idle_timeout: 15,
    connection: { statement_timeout: 2500, lock_timeout: 1500 },
  });
  return sql;
}

export function usesSharedAdmission(): boolean {
  return process.env.VERCEL_ENV === "production" || process.env.BYS_SHARED_ADMISSION === "1";
}

export function aiReviewConfigured(): boolean {
  return usesSharedAdmission() && process.env.BYS_AI_ENABLED === "1" &&
    Boolean(process.env.OPENAI_API_KEY?.trim() && process.env.BYS_ADMISSION_DATABASE_URL?.trim() &&
      process.env.BYS_ADMISSION_HMAC_KEY);
}

export async function acquireSharedAdmission(request: Request, id: string, kind: "review" | "question" = "review"): Promise<
  { release: () => Promise<void> } | { problem: AnalysisProblem }
> {
  try {
    const secret = process.env.BYS_ADMISSION_HMAC_KEY;
    if (!secret) throw new Error("Shared admission is unavailable");

    // Vercel supplies this header. Other deployments share a conservative client bucket.
    const forwarded = process.env.VERCEL === "1" ? request.headers.get("x-vercel-forwarded-for") : null;
    const client = forwarded && isIP(forwarded)
      ? createHmac("sha256", secret).update(forwarded).digest("hex")
      : "unknown";
    const question = kind === "question";
    const database = admissionDatabase();
    const [admission] = await database<{ retry_after: number }[]>`
      SELECT bys_admission.admit(
        ${id}::uuid, ${question ? createHmac("sha256", secret).update("ask:" + client).digest("hex") : client}, ${ANALYSIS_LIMITS.globalWindowMs}, ${ANALYSIS_LIMITS.clientWindowMs}, ${LEASE_MS},
        ${ANALYSIS_LIMITS.maxRequestsPerGlobalWindow}, ${question ? 15 : ANALYSIS_LIMITS.maxRequestsPerClientWindow},
        ${ANALYSIS_LIMITS.maxConcurrentAnalyses}, ${ANALYSIS_LIMITS.maxConcurrentPerClient}
      ) AS retry_after
    `;
    const retryAfterSeconds = admission?.retry_after;
    if (typeof retryAfterSeconds !== "number" || !Number.isSafeInteger(retryAfterSeconds) || retryAfterSeconds < 0) {
      throw new Error("Shared admission is unavailable");
    }
    if (retryAfterSeconds > 0) {
      return {
        problem: createAnalysisProblem("rate_limited", "The analysis service is busy. Please try again later.", {
          retryAfterSeconds,
        }),
      };
    }
    return {
      release: async () => {
        // A lease expires if the worker or the store disappears before release.
        await database`UPDATE bys_admission.attempt SET active_until = NULL WHERE id = ${id}::uuid`
          .catch(() => undefined);
      },
    };
  } catch {
    return {
      problem: createAnalysisProblem("analysis_unavailable", "The analysis service is temporarily unavailable. Please retry."),
    };
  }
}

export async function reserveAiReview(micros = AI_RESERVATION): Promise<boolean> {
  if (!Number.isSafeInteger(micros) || micros < 1 || micros > 40_000) return false;
  try {
    const limit = process.env.VERCEL_ENV === "production"
      ? PRODUCTION_AI_RESERVATION_LIMIT
      : STAGING_AI_RESERVATION_LIMIT;
    const [budget] = await admissionDatabase()<{ reserved: boolean }[]>`
      SELECT bys_admission.reserve_ai(${micros}, ${limit}) AS reserved
    `;
    return budget?.reserved === true;
  } catch {
    return false;
  }
}
