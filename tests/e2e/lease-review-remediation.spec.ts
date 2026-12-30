import { readFile } from "node:fs/promises";

import { createCanvas } from "@napi-rs/canvas";
import { expect, test } from "@playwright/test";
import { PDFDocument, StandardFonts } from "pdf-lib";

test("warns about an unreadable addendum in the mobile review and both downloads", async ({ page }) => {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const firstPage = pdf.addPage();
  for (let index = 0; index < 16; index += 1) {
    firstPage.drawText(`Section ${index + 1}. This agreement describes the property and shared spaces near the home.`, {
      x: 30, y: 700 - index * 20, size: 10, font,
    });
  }
  firstPage.drawText("An additional $15 for each day rent remains unpaid.", { x: 30, y: 320, size: 10, font });
  const canvas = createCanvas(450, 100);
  const context = canvas.getContext("2d");
  context.font = "18px sans-serif";
  context.fillText("Early termination fee: $2,400.", 12, 36);
  const addendum = await pdf.embedPng(canvas.toBuffer("image/png"));
  pdf.addPage().drawImage(addendum, { x: 30, y: 700, width: 450, height: 100 });

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.locator('input[type="file"]').setInputFiles({
    name: "mixed-lease.pdf", mimeType: "application/pdf", buffer: Buffer.from(await pdf.save()),
  });
  await page.getByLabel("Rental property state").selectOption("CO");
  await page.getByRole("button", { name: "Review my lease" }).click();

  const warning = "No readable text was extracted from page 2.";
  await expect(page.getByRole("heading", { name: /Your lease review.*No readable text was extracted from page 2/ }))
    .toBeFocused({ timeout: 30_000 });
  await expect(page.getByText(warning, { exact: false })).toBeVisible({ timeout: 30_000 });
  for (const name of ["Download full report", "Download question checklist"]) {
    await page.getByRole("button", { name: "Export" }).click();
    const [download] = await Promise.all([
      page.waitForEvent("download"),
      page.getByRole("menuitem", { name }).click(),
    ]);
    expect(await readFile(await download.path(), "utf8")).toContain(warning);
  }
  await page.getByRole("button", { name: /Upload a clearer/ }).click();
  await page.getByRole("button", { name: /Return to my partial/ }).click();
  await expect(page.getByText(warning, { exact: false })).toBeVisible();
});
