import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname } from "node:path";

test("the market shows dated observations and mobile language changes preserve terms", async ({ page }, testInfo) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Open sample workspace" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Market and buyers" }).click();
  await expect(page.getByRole("heading", { name: "Historical wholesale observations" })).toBeVisible();
  await expect(page.getByRole("row", { name: /Solapur.*2026-12-08.*₹2,600/ })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Build a proposal" }).click();
  await page.getByRole("combobox", { name: "Buyer offer", exact: true }).selectOption({ label: "Sahyadri · ₹29/kg" });
  await page.getByRole("button", { name: "Calculate proposal" }).click();
  await expect(page.getByText("₹13,520", { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "Language" }).selectOption("mr");
  await expect(page.locator("html")).toHaveAttribute("lang", "mr");
  await expect(page.getByRole("heading", { name: "प्रस्ताव तयार करा" })).toBeVisible();
  await expect(page.getByText("₹13,520", { exact: true })).toBeVisible();
  await page.getByRole("combobox", { name: "भाषा", exact: true }).selectOption("hi");
  await expect(page.getByRole("heading", { name: "प्रस्ताव बनाएँ" })).toBeVisible();
  await expect(page.getByText("₹13,520", { exact: true })).toBeVisible();
  const publish = page.getByRole("button", { name: "स्वीकृति के लिए जारी करें" });
  for (let step = 0; step < 36; step++) {
    if (await publish.evaluate(button => document.activeElement === button)) break;
    await page.keyboard.press("Tab");
  }
  await expect(publish).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByText("स्वीकृतियों की प्रतीक्षा", { exact: true })).toBeVisible();
  await expect(page.getByRole("heading", { name: "समझौते" })).toBeFocused();
  await page.getByRole("combobox", { name: "नमूना भूमिका", exact: true }).selectOption({ label: "Anita Jadhav · किसान" });
  await page.getByRole("button", { name: "ये शर्तें स्वीकार करें" }).click();
  await expect(page.getByText("स्वीकृति दर्ज हुई")).toBeVisible();
  await expect(page.getByText("₹4,160", { exact: true }).first()).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  const accessibilityReport = testInfo.outputPath("accessibility-wcag-a-aa.json");
  await mkdir(dirname(accessibilityReport), { recursive: true });
  await writeFile(accessibilityReport, JSON.stringify(scan, null, 2));
  await testInfo.attach("accessibility-wcag-a-aa", { path: accessibilityReport, contentType: "application/json" });
  expect(scan.violations).toEqual([]);
});

test("manual entry remains available when Gemini is unconfigured", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open sample workspace" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Produce lots" }).click();
  await page.getByText("Record a lot", { exact: true }).click();
  await page.getByRole("textbox", { name: "Farmer’s original statement", exact: true }).fill("I have six crates at ₹26. Please pay quickly.");
  await page.route("**/api/gemini", route => route.fulfill({
    status: 503, json: { error: "Gemini is not configured. You can enter or review the terms manually." },
  }));
  await page.getByRole("button", { name: "Draft fields with Gemini" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "Gemini is not configured" })).toBeVisible();
  const quantity = page.getByRole("spinbutton", { name: "Firm quantity (kg)", exact: true });
  await quantity.fill("100");
  await expect(quantity).toHaveValue("100");
  await page.getByRole("button", { name: /Copy shared terms from/ }).click();
  await page.getByRole("combobox", { name: "Farmer", exact: true }).selectOption({ label: "Anita Jadhav" });
  await page.getByRole("spinbutton", { name: "Minimum rate (₹)", exact: true }).fill("26");
  await page.getByRole("combobox", { name: "Rate basis", exact: true }).selectOption("net");
  await page.getByRole("combobox", { name: "Minimum rate unit", exact: true }).selectOption("kg");
  await page.getByRole("button", { name: "Save for farmer review" }).click();
  await expect(page.getByText("Saved to the workspace.")).toBeVisible();
  await page.getByLabel("Sample role").selectOption({ label: "Anita Jadhav · farmer" });
  await expect(page.getByText("Sample role changed.")).toBeVisible();
  const draft = page.getByRole("article").filter({ hasText: "I have six crates at ₹26. Please pay quickly." });
  await draft.getByRole("button", { name: "Confirm statement" }).click();
  await draft.getByRole("button", { name: "Confirm availability" }).click();
  await expect(draft.getByText("active", { exact: true })).toBeVisible();
});
