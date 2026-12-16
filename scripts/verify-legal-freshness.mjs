import {
  getTexasReferenceFreshness,
  TEXAS_RENTER_SUPPLEMENTAL_SOURCES,
  TEXAS_RENTER_TOPIC_RECORDS,
} from "../src/lib/legal-reference/texas-renter-references.ts";

const records = [...Object.values(TEXAS_RENTER_TOPIC_RECORDS), ...TEXAS_RENTER_SUPPLEMENTAL_SOURCES];
const now = Date.now();
const enabled = records.filter((record) => record.contextEnabled);
const failures = enabled.filter((record) => getTexasReferenceFreshness(record, now) !== "current");

for (const record of failures) {
  console.error(`FAIL: ${record.id} is ${getTexasReferenceFreshness(record, now)} (reviewed ${record.reviewedAt}); maintainer review required.`);
}

if (failures.length) {
  process.exitCode = 1;
} else {
  console.info(`PASS: ${enabled.length} enabled Texas references have current review dates.`);
}
