import { createHmac } from "node:crypto";
import { isIP } from "node:net";

import { ANALYSIS_LIMITS, createAnalysisProblem, type AnalysisProblem } from "@/lib/analysis/limits";

const LEASE_MS = 75_000;
const MONTHLY_AI_RESERVATION_LIMIT = 24_000_000; // USD $24 in millionths of a dollar.
const AI_RESERVATION = 20_000; // USD $0.02 per bounded OpenAI request.
const BUDGET_KEY = "{bys-analysis}:ai-budget";

const ADMIT = `
local time = redis.call("TIME")
local now = tonumber(time[1]) * 1000 + math.floor(tonumber(time[2]) / 1000)
local globalWindow = tonumber(ARGV[2])
local clientWindow = tonumber(ARGV[3])
local lease = tonumber(ARGV[4])
local windows = { globalWindow, clientWindow, lease, lease }
local limits = { tonumber(ARGV[5]), tonumber(ARGV[6]), tonumber(ARGV[7]), tonumber(ARGV[8]) }
local retryMs = 0

for i = 1, #KEYS do
  redis.call("ZREMRANGEBYSCORE", KEYS[i], "-inf", now - windows[i])
  if redis.call("ZCARD", KEYS[i]) >= limits[i] then
    local oldest = redis.call("ZRANGE", KEYS[i], 0, 0, "WITHSCORES")
    retryMs = math.max(retryMs, tonumber(oldest[2]) + windows[i] - now)
  end
end

if retryMs > 0 then return math.ceil(retryMs / 1000) end

for i = 1, #KEYS do
  redis.call("ZADD", KEYS[i], now, ARGV[1])
  redis.call("PEXPIRE", KEYS[i], windows[i])
end
return 0
`;

const RELEASE = `
redis.call("ZREM", KEYS[1], ARGV[1])
redis.call("ZREM", KEYS[2], ARGV[1])
return 1
`;

const RESERVE = `
local budget = redis.call("HMGET", KEYS[1], "enabled", "month", "reservedMicrodollars")
local current = ARGV[1]
local now = tonumber(redis.call("TIME")[1])
if now < tonumber(ARGV[4]) or now >= tonumber(ARGV[5]) then return 0 end
local balance = tonumber(budget[3])
if budget[1] ~= "1" or not budget[2] or not balance or balance < 0 or balance % 1 ~= 0 then return 0 end
if not string.match(budget[2], "^%d%d%d%d%-%d%d$") or budget[2] > current then return 0 end
if budget[2] < current then balance = 0 end
local nextBalance = balance + tonumber(ARGV[2])
if nextBalance > tonumber(ARGV[3]) then return 0 end
redis.call("HSET", KEYS[1], "month", current, "reservedMicrodollars", nextBalance)
return 1
`;

async function redisEval(script: string, keys: string[], args: (string | number)[]): Promise<unknown> {
  const url = process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url?.startsWith("https://") || !token) throw new Error("Shared admission is unavailable");

  const response = await fetch(url, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: JSON.stringify(["EVAL", script, keys.length, ...keys, ...args.map(String)]),
    cache: "no-store",
    signal: AbortSignal.timeout(1_000),
  });
  if (!response.ok) throw new Error("Shared admission is unavailable");
  const result = await response.json() as { result?: unknown; error?: unknown };
  if (result?.error || !result || !("result" in result)) throw new Error("Shared admission is unavailable");
  return result.result;
}

export function usesSharedAdmission(): boolean {
  return process.env.VERCEL_ENV === "production" || process.env.BYS_SHARED_ADMISSION === "1";
}

export function aiReviewConfigured(): boolean {
  return usesSharedAdmission() && process.env.BYS_AI_ENABLED === "1" &&
    Boolean(process.env.OPENAI_API_KEY?.trim() && process.env.UPSTASH_REDIS_REST_URL?.startsWith("https://") &&
      process.env.UPSTASH_REDIS_REST_TOKEN && process.env.BYS_ADMISSION_HMAC_KEY);
}

export async function acquireSharedAdmission(request: Request, id: string): Promise<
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
    const activeKeys = ["{bys-analysis}:active", `{bys-analysis}:active:${client}`];
    const retryAfterSeconds = await redisEval(
      ADMIT,
      ["{bys-analysis}:attempts", `{bys-analysis}:attempts:${client}`, ...activeKeys],
      [
        id, ANALYSIS_LIMITS.globalWindowMs, ANALYSIS_LIMITS.clientWindowMs, LEASE_MS,
        ANALYSIS_LIMITS.maxRequestsPerGlobalWindow, ANALYSIS_LIMITS.maxRequestsPerClientWindow,
        ANALYSIS_LIMITS.maxConcurrentAnalyses, ANALYSIS_LIMITS.maxConcurrentPerClient,
      ],
    );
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
        await redisEval(RELEASE, activeKeys, [id]).catch(() => undefined);
      },
    };
  } catch {
    return {
      problem: createAnalysisProblem("analysis_unavailable", "The analysis service is temporarily unavailable. Please retry."),
    };
  }
}

export async function reserveAiReview(): Promise<boolean> {
  const now = new Date();
  const month = now.toISOString().slice(0, 7);
  const start = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1) / 1_000;
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + 1, 1) / 1_000;
  try {
    return await redisEval(RESERVE, [BUDGET_KEY], [month, AI_RESERVATION, MONTHLY_AI_RESERVATION_LIMIT, start, end]) === 1;
  } catch {
    return false;
  }
}
