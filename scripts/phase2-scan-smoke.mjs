import fs from "fs";

const leaseText = fs.readFileSync(new URL("../tests/fixtures/texas-deposit-smoke.txt", import.meta.url), "utf8");
const baseUrl = process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3000";

const res = await fetch(`${baseUrl}/api/analyze`, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ leaseText, fileName: "texas-deposit-smoke.txt", stateCode: "TX" }),
});

const data = await res.json();
if (!res.ok) {
  console.error("API error", res.status, data);
  process.exit(1);
}

const finding = data.stateLawFindings?.find(({ ruleId }) => ruleId === "tx-deposit-return");
if (finding?.outcome !== "potential_mismatch" ||
    !finding.evidenceId ||
    !leaseText.includes(finding.excerpt) ||
    !finding.sources.some(({ url }) => url === "https://tcss.legis.texas.gov/resources/PR/htm/PR.92.htm#92.103")) {
  console.error("Expected the Texas deposit mismatch with an exact lease excerpt and its official source");
  process.exit(1);
}
console.log("Texas state-law API smoke passed");
