import { STATE_OPTIONS } from "../src/lib/jurisdiction/states.ts";
import { STATE_LAW_TOPICS, stateLawLaunchGaps, stateLawRecordIsCurrent } from "../src/lib/legal-reference/state-law-model.ts";
import { STATE_LAW_RECORDS } from "../src/lib/legal-reference/state-law-records.ts";

const now = Date.now();
const states = STATE_OPTIONS.map(({ code }) => code);
const { missingTopics, withoutComparison } = stateLawLaunchGaps(states, STATE_LAW_RECORDS, now);
const stale = STATE_LAW_RECORDS.filter((record) => !stateLawRecordIsCurrent(record, now));
const expectedTopics = states.length * STATE_LAW_TOPICS.length;

if (missingTopics.length || withoutComparison.length || stale.length) {
  console.error(`FAIL: ${expectedTopics - missingTopics.length}/${expectedTopics} state/topic entries are current.`);
  for (const state of states) {
    const topics = missingTopics.filter((entry) => entry.startsWith(`${state}:`)).map((entry) => entry.split(":")[1]);
    if (topics.length) console.error(`${state}: ${topics.join(", ")}`);
  }
  if (withoutComparison.length) console.error(`No current deterministic comparison: ${withoutComparison.join(", ")}`);
  if (stale.length) console.error(`Stale or out-of-effect records: ${stale.map(({ id }) => id).join(", ")}`);
  process.exitCode = 1;
} else {
  console.info(`PASS: ${expectedTopics}/${expectedTopics} current state/topic entries and a deterministic comparison in every state.`);
}
