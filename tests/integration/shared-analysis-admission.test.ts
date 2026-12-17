import { randomUUID } from "node:crypto";
import postgres from "postgres";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";

import { POST } from "@/app/api/analyze/route";
import { acquireSharedAdmission, reserveAiReview } from "@/lib/analysis/shared-admission";

const url = process.env.BYS_TEST_ADMISSION_DATABASE_URL;

function request(client: number, payload = "invalid JSON") {
  return new Request("http://localhost/api/analyze", {
    method: "POST",
    headers: { "Content-Type": "application/json", "x-vercel-forwarded-for": `203.0.113.${client}` },
    body: payload,
  });
}

afterEach(() => {
  vi.unstubAllEnvs();
});

it("fails closed before parsing on a public Vercel deployment without Postgres", async () => {
  vi.stubEnv("VERCEL_ENV", "production");
  vi.stubEnv("BYS_ADMISSION_DATABASE_URL", "");
  const response = await POST(request(1));
  expect(response.status).toBe(503);
  expect(await response.json()).toMatchObject({ error: { code: "analysis_unavailable" } });
});

describe.skipIf(!url)("shared admission with Postgres", () => {
  let control: ReturnType<typeof postgres>;
  let secondWorker: typeof acquireSharedAdmission;

  beforeAll(async () => {
    const target = new URL(url!);
    if (!["localhost", "127.0.0.1"].includes(target.hostname) || target.pathname !== "/bys_admission_test") {
      throw new Error("Use a disposable local bys_admission_test database");
    }
    control = postgres(url!);
    await control.file("db/analysis-admission.sql");
    vi.resetModules();
    secondWorker = (await import("@/lib/analysis/shared-admission")).acquireSharedAdmission;
  });

  beforeEach(async () => {
    await control`TRUNCATE bys_admission.attempt, bys_admission.ai_budget`;
    vi.stubEnv("VERCEL", "1");
    vi.stubEnv("VERCEL_ENV", "production");
    vi.stubEnv("BYS_ADMISSION_DATABASE_URL", url!);
    vi.stubEnv("BYS_ADMISSION_HMAC_KEY", "synthetic");
  });

  afterAll(async () => {
    await control?.end();
  });

  it("grants one lease per client and four globally across two database connections", async () => {
    const onlyOne = await Promise.all([acquireSharedAdmission, secondWorker].map((worker) =>
      worker(request(1), randomUUID()),
    ));
    expect(onlyOne.filter((entry) => "release" in entry)).toHaveLength(1);
    for (const entry of onlyOne) if ("release" in entry) await entry.release();

    const entries = await Promise.all(Array.from({ length: 6 }, (_, index) =>
      (index % 2 ? secondWorker : acquireSharedAdmission)(request(index + 2), randomUUID()),
    ));
    expect(entries.filter((entry) => "release" in entry)).toHaveLength(4);
    for (const entry of entries) {
      if ("release" in entry) await entry.release();
      else expect(entry.problem.code).toBe("rate_limited");
    }

    const afterRelease = await acquireSharedAdmission(request(2), randomUUID());
    expect(afterRelease).toHaveProperty("release");
    if ("release" in afterRelease) await afterRelease.release();
  });

  it("recovers expired leases without allowing a late release to clear a newer lease", async () => {
    const id = randomUUID();
    const original = await acquireSharedAdmission(request(1), id);
    expect(original).toHaveProperty("release");
    await control`UPDATE bys_admission.attempt SET active_until = clock_timestamp() - interval '1 second' WHERE id = ${id}`;
    const replacement = await secondWorker(request(1), randomUUID());
    expect(replacement).toHaveProperty("release");
    if ("release" in original) await original.release();
    const blocked = await acquireSharedAdmission(request(1), randomUUID());
    expect(blocked).toMatchObject({ problem: { code: "rate_limited" } });
  });

  it("enforces the final global attempt atomically and returns a retry time", async () => {
    await control`
      INSERT INTO bys_admission.attempt (id, client, requested_at)
      SELECT gen_random_uuid(), 'prior', clock_timestamp() FROM generate_series(1, 29)
    `;
    const responses = await Promise.all([1, 2].map((client) => POST(request(client))));
    expect(responses.map((response) => response.status).sort()).toEqual([400, 429]);
    const limited = responses.find((response) => response.status === 429);
    expect(Number(limited?.headers.get("Retry-After"))).toBeGreaterThan(0);
  });

  it("uses a distinct ten-minute client window within the hourly global window", async () => {
    for (let count = 0; count < 5; count += 1) {
      expect((await POST(request(1))).status).toBe(400);
    }
    expect((await POST(request(1))).status).toBe(429);
    expect((await POST(request(2))).status).toBe(400);
    await control`UPDATE bys_admission.attempt SET requested_at = clock_timestamp() - interval '11 minutes'`;
    expect((await POST(request(1))).status).toBe(400);
    const [attempts] = await control`SELECT count(*)::integer AS total FROM bys_admission.attempt`;
    expect(attempts!.total).toBe(7);
  });

  it("fails closed before parsing when the database admission lock times out", async () => {
    await control.begin(async (held) => {
      await held`SELECT pg_advisory_xact_lock(1405948721)`;
      const response = await POST(request(1));
      expect(response.status).toBe(503);
      expect(await response.json()).toMatchObject({ error: { code: "analysis_unavailable" } });
    });
  });

  it.each([
    ["production", 23_000_000],
    ["preview", 1_000_000],
  ] as const)("enforces the %s AI budget atomically and rolls over once", async (environment, limit) => {
    vi.stubEnv("VERCEL_ENV", environment);
    expect(await reserveAiReview()).toBe(false);
    await control`
      INSERT INTO bys_admission.ai_budget (enabled, month, reserved_microdollars)
      VALUES (true, date_trunc('month', clock_timestamp() AT TIME ZONE 'UTC')::date, ${limit - 20_000})
    `;
    const reserveFromSecondConnection = async () => {
      const [data] = await control`SELECT bys_admission.reserve_ai(20000, ${limit}) AS reserved`;
      return data!.reserved;
    };
    expect((await Promise.all([reserveAiReview(), reserveFromSecondConnection()])).sort()).toEqual([false, true]);
    await control`UPDATE bys_admission.ai_budget SET month = (month - interval '1 month')::date`;
    expect(await Promise.all([reserveAiReview(), reserveFromSecondConnection()])).toEqual([true, true]);
    const [budget] = await control`SELECT reserved_microdollars FROM bys_admission.ai_budget`;
    expect(budget!.reserved_microdollars).toBe(40000);
    await control`UPDATE bys_admission.ai_budget SET enabled = false`;
    expect(await reserveAiReview()).toBe(false);
  });
});
