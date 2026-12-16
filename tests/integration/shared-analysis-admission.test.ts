import { execFile } from "node:child_process";
import { randomUUID } from "node:crypto";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/analyze/route";
import { acquireSharedAdmission, reserveAiReview } from "@/lib/analysis/shared-admission";

const exec = promisify(execFile);
const container = process.env.BYS_TEST_REDIS_CONTAINER;
const budgetKey = "{bys-analysis}:ai-budget";
let prefix: string;

function request(client: number, payload = "invalid JSON") {
  return new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": `203.0.113.${client}` },
    body: payload,
  });
}

async function redis(...args: string[]) {
  if (!container || !/^[0-9A-Za-z][0-9A-Za-z_.-]+$/.test(container)) throw new Error("Test Redis container is required");
  const { stdout } = await exec("docker", ["exec", container, "redis-cli", "--json", ...args], { timeout: 15_000 });
  return JSON.parse(stdout);
}

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

it("fails closed before parsing on a public Vercel deployment without Redis", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("UPSTASH_REDIS_REST_URL", "");
  const response = await POST(request(1));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: { code: "analysis_unavailable" } });
});

describe.skipIf(!container)("shared admission with Redis", () => {
  beforeEach(() => {
    prefix = `test-${randomUUID()}:`;
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://synthetic.upstash.io");
    vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "synthetic");
    vi.stubEnv("BYS_ADMISSION_HMAC_KEY", "synthetic");
    vi.stubGlobal("fetch", vi.fn(async (_url: string, init?: RequestInit) => {
      const [command, script, count, ...rest] = JSON.parse(String(init?.body)) as string[];
      const n = Number(count);
      const keys = rest.slice(0, n).map((key) => prefix + key);
      return Response.json({ result: await redis(command!, script!, String(n), ...keys, ...rest.slice(n)) });
    }));
  });

  it("grants one lease per client and four leases globally across simultaneous calls", async () => {
    const onlyOne = await Promise.all([1, 2].map(() => acquireSharedAdmission(request(1), randomUUID())));
    expect(onlyOne.filter((entry) => "release" in entry)).toHaveLength(1);
    for (const entry of onlyOne) if ("release" in entry) await entry.release();

    const entries = await Promise.all(Array.from({ length: 6 }, (_, index) =>
      acquireSharedAdmission(request(index + 2), randomUUID()),
    ));
    expect(entries.filter((entry) => "release" in entry)).toHaveLength(4);
    for (const entry of entries) {
      if ("release" in entry) await entry.release();
      else expect(entry.problem.code).toBe("rate_limited");
    }

    const afterRelease = await acquireSharedAdmission(request(2), randomUUID());
    expect(afterRelease).toHaveProperty("release");
    if ("release" in afterRelease) await afterRelease.release();
  }, 20_000);

  it("enforces the final global attempt atomically and returns a retry time", async () => {
    const scores = Array.from({ length: 29 }, (_, index) => [String(Date.now()), `prior-${index}`]).flat();
    const attemptsKey = prefix + "{bys-analysis}:attempts";
    await redis("ZADD", attemptsKey, ...scores);
    await redis("EXPIRE", attemptsKey, "3600");
    const responses = await Promise.all([1, 2].map((client) => POST(request(client))));
    expect(responses.map((response) => response.status).sort()).toEqual([400, 429]);
    const limited = responses.find((response) => response.status === 429);
    expect(Number(limited?.headers.get("Retry-After"))).toBeGreaterThan(0);
  }, 20_000);

  it("fails closed for a missing ledger, reserves the last increment once, and rolls over once", async () => {
    expect(await reserveAiReview()).toBe(false);
    const now = new Date();
    const month = now.toISOString().slice(0, 7);
    const lastMonth = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - 1, 1)).toISOString().slice(0, 7);
    const key = prefix + budgetKey;
    await redis("HSET", key, "enabled", "1", "month", month, "reservedMicrodollars", "23980000");
    await redis("EXPIRE", key, "600");
    expect((await Promise.all([reserveAiReview(), reserveAiReview()])).sort()).toEqual([false, true]);
    await redis("HSET", key, "month", lastMonth);
    expect(await Promise.all([reserveAiReview(), reserveAiReview()])).toEqual([true, true]);
    expect(await redis("HGET", key, "reservedMicrodollars")).toBe("40000");
    await redis("HSET", key, "enabled", "0");
    expect(await reserveAiReview()).toBe(false);
  }, 20_000);
});
