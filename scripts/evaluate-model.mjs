#!/usr/bin/env node

import { spawnSync } from "node:child_process";

const stagingDatabase = process.env.BYS_EVAL_ADMISSION_DATABASE_URL?.trim();
if (!stagingDatabase || !process.env.OPENAI_API_KEY?.trim() || process.env.VERCEL_ENV === "production") {
  console.error("Live evaluation requires OPENAI_API_KEY and the staging BYS_EVAL_ADMISSION_DATABASE_URL outside production.");
  process.exit(1);
}

const result = spawnSync(
  "npx",
  ["vitest", "run", "--disableConsoleIntercept", "tests/integration/live-model-evaluation.test.ts"],
  {
    stdio: "inherit",
    shell: true,
    env: {
      ...process.env,
      BYS_LIVE_MODEL_EVAL: "1",
      BYS_ADMISSION_DATABASE_URL: stagingDatabase,
      VERCEL_ENV: "preview",
    },
  },
);

process.exit(result.status ?? 1);
