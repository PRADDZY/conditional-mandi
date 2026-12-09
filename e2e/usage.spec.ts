import { expect, test } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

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
  await page.getByRole("button", { name: "स्वीकृति के लिए जारी करें" }).focus();
  await page.keyboard.press("Enter");
  await expect(page.getByText("स्वीकृतियों की प्रतीक्षा", { exact: true })).toBeVisible();
  const scan = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"]).analyze();
  await testInfo.attach("accessibility-wcag-a-aa", { body: JSON.stringify(scan, null, 2), contentType: "application/json" });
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
});
