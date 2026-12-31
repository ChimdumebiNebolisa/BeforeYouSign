import { test, expect } from "@playwright/test";
import { readFile } from "node:fs/promises";

test.describe("landing smoke", () => {
  test("does not expose the removed model retry endpoint", async ({ request }) => {
    const response = await request.post("/api/analyze/retry-model", {
      data: { documentId: "removed" },
    });

    expect(response.status()).toBe(404);
  });

  test("keeps the legal disclaimer in the footer only", async ({ page }) => {
    await page.goto("/");
    const footer = page.getByRole("contentinfo");
    const title = "About this review";
    await expect(footer.getByRole("heading", { name: title })).toBeVisible();
    await expect(footer).toContainText("We can’t tell you whether to sign");
    await expect(page.getByRole("heading", { name: title })).toHaveCount(1);
    await expect(page.getByRole("main")).not.toContainText("We can’t tell you whether to sign");
  });

  test("shows the primary review action above the fold and keeps paste keyboard accessible", async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
    await page.goto("/");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Upload your lease. We'll read it for you and explain what you're getting into.");
    const review = page.getByRole("button", { name: "Review a lease", exact: true });
    await expect(review).toBeInViewport();
    await review.press("Enter");
    const upload = page.getByRole("tab", { name: "Upload PDF" });
    await expect(upload).toBeFocused();
    await upload.press("ArrowRight");
    const paste = page.getByRole("tab", { name: "Paste Text" });
    await expect(paste).toBeFocused();
    await paste.press("Enter");
    const text = page.getByLabel("Paste your lease");
    const submit = page.getByRole("button", { name: "Use pasted text" });
    await expect(submit).toBeDisabled();
    await text.fill("Tenant pays $850 each month.");
    await submit.press("Enter");
    await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).not.toBeChecked();
    await expect(page.getByRole("button", { name: "Review my lease" })).toBeEnabled();
    await page.getByRole("button", { name: "Edit lease text" }).click();
    await expect(text).toHaveValue("Tenant pays $850 each month.");
  });

  test("returns from the preview to the unfinished lease without losing text", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("tab", { name: "Paste Text" }).click();
    await page.getByLabel("Paste your lease").fill("Rent is $885 per month.");
    await page.getByRole("button", { name: "Preview a report" }).click();
    await page.getByRole("button", { name: "Review my own lease" }).click();
    await expect(page.getByRole("tab", { name: "Paste Text" })).toBeFocused();
    await expect(page.getByLabel("Paste your lease")).toHaveValue("Rent is $885 per month.");
  });

  test("reviews without a location and skips state law in the report and download", async ({ page }) => {
    await page.setViewportSize({ width: 690, height: 900 });
    await page.goto("/");
    await page.getByRole("tab", { name: "Paste Text" }).click();
    const clause = "The security deposit will be returned within 45 calendar days after the tenant vacates the premises.";
    await page.getByLabel("Paste your lease").fill(`Residential lease. The tenant pays monthly rent of $1,000. ${clause}`);
    await page.getByRole("button", { name: "Use pasted text" }).click();
    await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).not.toBeChecked();
    await page.getByRole("button", { name: "Review my lease" }).click();
    await expect(page.getByText(/We didn’t check state laws/)).toBeVisible({ timeout: 25000 });
    await expect(page.getByText("May conflict with law")).toHaveCount(0);
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("button", { name: "Download full report" }).click(),
    ]);
    const markdown = await readFile((await download.path())!, "utf8");
    expect(markdown).toContain("We didn’t check state laws");
    expect(markdown).not.toContain("## Questions to ask");
    expect(markdown).not.toContain("Texas Property Code");
  });

  test("only preselects Texas for samples with a Texas location", async ({ page }) => {
    for (const [label, texas] of [["My first apartment", false], ["Moving out after graduation", true]] as const) {
      await page.goto("/");
      await page.getByRole("tab", { name: "Sample" }).click();
      await page.getByRole("combobox").selectOption({ label });
      await page.getByRole("button", { name: "Use this example" }).click();
      await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).toBeChecked({ checked: texas });
    }
  });

  test("loads the five-page Alder Bend sample as a PDF and waits for confirmation", async ({ page }) => {
    let submitted = false;
    page.on("request", r => { if (r.url().endsWith("/api/analyze")) submitted = true; });
    await page.goto("/");
    await page.getByRole("tab", { name: "Sample" }).click();
    await page.getByRole("combobox").selectOption({ label: "Conflicting terms" });
    await page.getByRole("button", { name: "Use this example" }).click();
    await expect(page.getByText("Alder Bend, Unit C.pdf")).toBeVisible();
    await expect(page.getByText(/5 pages/)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("checkbox", { name: "This rental property is in Texas" })).toBeChecked();
    expect(submitted).toBe(false);
    const response = page.waitForResponse("**/api/analyze");
    await page.getByRole("button", { name: "Review my lease" }).click();
    const analysis = await response;
    expect(analysis.request().headers()["content-type"]).toContain("multipart/form-data");
    const result = JSON.parse((await analysis.text()).trim().split("\n").at(-1)!);
    const receipt = result.response ?? result;
    expect(receipt.extractedPages).toHaveLength(5);
    expect(receipt.extractedPages[0].text).toContain("Alder Bend");
    expect(receipt.extractedPages[3].text).toContain("Addendum B");
    await expect(page.locator("#costs")).toContainText("$1,540");
  });

  test("opens the example immediately without an analysis request or a state prompt", async ({ page }) => {
    let requests = 0;
    page.on("request", r => { if (r.url().endsWith("/api/analyze")) requests++; });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "What can I ask about my lease?" })).toBeVisible();
    await page.getByRole("button", { name: "Preview a report" }).click();
    await expect(page.getByRole("heading", { name: "Your lease review" })).toBeFocused();
    await expect(page.locator("#concerns").getByText(/pay back all/)).toBeVisible();
    await expect(page.locator("#costs")).toContainText("$1,250");
    const rows = page.locator("#costs dl > div");
    await expect(rows.filter({ hasText: "Lease start" })).toContainText("July 1, 2027");
    await expect(rows.filter({ hasText: "Lease end" })).toContainText("June 30, 2028");
    const renewal = rows.filter({ hasText: "Renewal notice" });
    await expect(renewal).toContainText("60 days");
    await expect(renewal).toContainText("your lease may renew");
    const extras = page.locator("#review-analysis > details");
    await extras.getByText("Other things worth knowing").click();
    await expect(extras).toContainText("electricity and internet");
    await expect(extras).toContainText("who handles repairs");
    await expect(extras).toContainText("flood notice");
    await expect(extras).toContainText("mailing address");
    await expect(extras).not.toContainText(/60 days|Lease start|Lease end|pay back all|Texas renter check|AI verified/);
    const download = page.waitForEvent("download");
    await page.getByRole("button", { name: "Download full report" }).click();
    const markdown = await readFile(await (await download).path(), "utf8");
    expect(markdown).toContain("State-law coverage and limits");
    expect(markdown).toContain("§ 92.0135");
    expect(markdown).toContain("§ 92.201");
    expect(markdown.match(/You could lose past discounts/g)).toHaveLength(1);
    expect(markdown.match(/\*\*Monthly rent:?\*\*/g)).toHaveLength(1);
    expect(markdown).not.toMatch(/ev-[a-f0-9]{8}-/);
    expect(markdown).toContain("Each additional night costs $25.");
    await expect(page.locator("header")).not.toContainText("AI-assisted");
    await expect(page.getByRole("heading", { name: "Sample lease review" })).toBeVisible();
    await expect(page.locator("#ask")).toContainText("$100");
    await expect(page.locator("#costs")).toContainText("$25 per night");
    await page.locator("#ask").getByRole("button", { name: /View in lease/ }).click();
    await expect(page.locator("mark[data-bys-quote-highlight]")).toContainText("Each additional night costs $25.");
    await page.getByRole("button", { name: "Back to finding" }).click();
    expect(requests).toBe(0);
    await page.getByRole("button", { name: "Review my own lease" }).click();
    await expect(page.getByRole("button", { name: /Choose PDF/ })).toBeVisible();
  });
});
