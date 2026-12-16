#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { STATE_OPTIONS } from "../src/lib/jurisdiction/states.ts";
import { STATE_LAW_TOPICS, parseStateLawDate } from "../src/lib/legal-reference/state-law-model.ts";
import { STATE_LAW_RECORDS } from "../src/lib/legal-reference/state-law-records.ts";

const states = new Set(STATE_OPTIONS.map(({ code }) => code));
const topics = new Set(STATE_LAW_TOPICS.map(({ id }) => id));
const ids = new Set();
const problems = [];

for (const record of STATE_LAW_RECORDS) {
  const { id, state, topic, verifiedOn, effectiveOn, effectiveThrough } = record;
  if (ids.has(id) || !id.startsWith(state.toLowerCase() + "-")) problems.push(`${id}: invalid or duplicate ID.`);
  ids.add(id);
  if (!states.has(state) || !topics.has(topic)) problems.push(`${id}: invalid state or topic.`);
  if (!record.summary.trim() || !record.question.trim() || !record.verifiedBy.trim()) problems.push(`${id}: missing summary, question, or verifier.`);
  if ([verifiedOn, effectiveOn, effectiveThrough].filter((value) => value !== undefined)
    .some((value) => !Number.isFinite(parseStateLawDate(value)))) problems.push(`${id}: invalid date.`);
  if (parseStateLawDate(verifiedOn) > Date.now() || (effectiveOn && effectiveThrough && effectiveOn > effectiveThrough)) {
    problems.push(`${id}: inconsistent dates.`);
  }
  if (!record.sources.length || record.sources.some((source) => {
    try {
      const url = new URL(source.url);
      return !source.citation.trim() || url.protocol !== "https:" || Boolean(url.username || url.password) || /[<>\s]/.test(source.url);
    } catch {
      return true;
    }
  })) problems.push(`${id}: invalid official citation metadata.`);
  if (record.status === "rule") {
    const measure = { days: record.check.days, hours: record.check.hours, months: record.check.monthsRent, wait: record.check.fullDays, dollars: record.check.dollars, percent: record.check.rentPercent };
    if (Object.values(measure).some((value) => value !== undefined && (!Number.isFinite(value) || value <= 0))) {
      problems.push(`${id}: invalid comparison threshold.`);
    }
  }
}

const publicCopy = readFileSync(new URL("../src/lib/public-copy.ts", import.meta.url), "utf8");
if (!publicCopy.includes("Educational information only. Not legal advice.")) problems.push("Missing public legal disclaimer.");
if (problems.length) {
  console.error(problems.join("\n"));
  process.exitCode = 1;
} else {
  console.info(`PASS: metadata for ${ids.size} state-law records and public legal disclaimer.`);
}
