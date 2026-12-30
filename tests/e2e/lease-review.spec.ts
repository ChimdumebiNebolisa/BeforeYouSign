import { expect, test } from "@playwright/test";

test("discards a delayed sample after the renter switches to pasted text", async ({ page }) => {
  let release = () => {};
  const gate = new Promise<void>((resolve) => { release = resolve; });
  await page.route("**/sample-leases/standard.txt", async (route) => {
    await gate;
    await route.fulfill({ body: "Monthly rent is $875." }).catch(() => undefined);
  });
  await page.goto("/");
  await page.getByRole("tab", { name: "Sample" }).click();
  const started = page.waitForRequest("**/sample-leases/standard.txt");
  await page.getByRole("tabpanel", { name: "Sample" }).getByRole("button").click();
  await started;
  await page.getByRole("tab", { name: "Paste Text" }).click();
  const field = page.getByLabel("Lease text to analyze");
  await field.fill("Monthly rent is $1,200.");
  release();
  await page.waitForLoadState("networkidle");
  await expect(field).toHaveValue("Monthly rent is $1,200.");
  await expect(page.getByRole("heading", { name: "Confirm your lease" })).toHaveCount(0);
});
