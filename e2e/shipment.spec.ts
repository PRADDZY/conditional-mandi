import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

export async function role(page: Page, label: string) {
  await page.getByLabel("Sample role").selectOption({ label });
  await expect(page.getByText("Sample role changed.")).toBeVisible();
}

export async function calculate(page: Page, offer: string) {
  await page.getByRole("combobox", { name: "Buyer offer", exact: true }).selectOption({ label: offer });
  await page.getByRole("button", { name: "Calculate proposal" }).click();
  await expect(page.getByRole("region", { name: "Calculation result" })).toBeVisible();
}

test("a withdrawal requires new approvals and the repaired shipment settles", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open sample workspace" }).click();
  await expect(page.getByRole("heading", { name: "Shipment desk" })).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Build a proposal" }).click();
  await calculate(page, "Sahyadri · ₹28/kg");
  await expect(page.getByText("Bhaskar More is ₹140 below their minimum net proceeds")).toBeVisible();
  await calculate(page, "Sahyadri · ₹29/kg");
  await expect(page.getByText("Feasible proposal", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Publish for acceptance" }).click();
  await expect(page.getByText("Awaiting approvals", { exact: true })).toBeVisible();
  for (const label of ["Anita Jadhav · farmer", "Bhaskar More · farmer", "Chhaya Shinde · farmer", "Datta Pawar · farmer", "Sahyadri Produce · buyer"]) {
    await role(page, label);
    await page.getByRole("button", { name: "Accept these terms" }).click();
    await expect(page.getByText("Acceptance recorded")).toBeVisible();
  }
  await role(page, "Meera Patil · coordinator");
  await expect(page.getByText("Awaiting transport confirmation", { exact: true })).toBeVisible();
  await page.getByLabel("Carrier booking reference").fill("KF-SAMPLE-520");
  await page.getByRole("button", { name: "Confirm carrier booking" }).click();
  await expect(page.getByText("Ready for pickup", { exact: true })).toBeVisible();
  await role(page, "Chhaya Shinde · farmer");
  await page.getByRole("navigation").getByRole("button", { name: "Produce lots" }).click();
  await page.getByRole("button", { name: "Withdraw lot" }).click();
  await expect(page.getByText("withdrawn", { exact: true })).toBeVisible();
  await role(page, "Meera Patil · coordinator");
  await page.getByRole("navigation").getByRole("button", { name: "Agreements" }).click();
  await expect(page.getByText("Needs a new revision")).toBeVisible();
  await page.getByRole("button", { name: "Preview revised terms" }).click();
  await calculate(page, "Sahyadri · ₹29/kg");
  await expect(page.getByText("100 kg below the buyer minimum")).toBeVisible();
  await expect(page.getByText("Bhaskar More is ₹84 below their minimum net proceeds")).toBeVisible();
  await role(page, "Esha Kale · farmer");
  await page.getByRole("navigation").getByRole("button", { name: "Produce lots" }).click();
  await page.getByRole("button", { name: "Confirm availability" }).click();
  await expect(page.getByText("active", { exact: true })).toBeVisible();
  await role(page, "Meera Patil · coordinator");
  await page.getByRole("navigation").getByRole("button", { name: "Agreements" }).click();
  await page.getByRole("button", { name: "Preview revised terms" }).click();
  await calculate(page, "Sahyadri · ₹29/kg");
  await expect(page.getByText("Bhaskar More is ₹11.20 below their minimum net proceeds")).toBeVisible();
  await calculate(page, "Sahyadri · ₹29.08/kg");
  await expect(page.getByText("₹13,000", { exact: true })).toBeVisible();
  await page.getByRole("button", { name: "Publish for acceptance" }).click();
  await expect(page.getByText("Awaiting approvals", { exact: true })).toBeVisible();
  await expect(page.getByText("Proposal version 2", { exact: false })).toBeVisible();
  const participants = ["Anita Jadhav", "Bhaskar More", "Datta Pawar", "Esha Kale"];
  for (const label of [...participants.map(name => name + " · farmer"), "Sahyadri Produce · buyer"]) {
    await role(page, label);
    await page.getByRole("button", { name: "Accept these terms" }).click();
    await expect(page.getByText("Acceptance recorded")).toBeVisible();
  }
  await role(page, "Meera Patil · coordinator");
  await page.getByLabel("Carrier booking reference").fill("KF-SAMPLE-500");
  await page.getByRole("button", { name: "Confirm carrier booking" }).click();
  await page.getByLabel("Handover evidence reference").fill("WEIGH-500");
  await page.getByRole("button", { name: "Record handover", exact: true }).click();
  await expect(page.getByText("In transit", { exact: true })).toBeVisible();
  await role(page, "Sahyadri Produce · buyer");
  await expect(page.getByText("Deadline has not started", { exact: true })).toBeVisible();
  await page.getByLabel("Delivery evidence reference").fill("INSPECT-500");
  await page.getByRole("button", { name: "Record delivery", exact: true }).click();
  await expect(page.getByText("Settlement in progress", { exact: true })).toBeVisible();
  const buyerBalance = page.locator("details").filter({ has: page.getByText(/Buyer to FPO · Receipt pending/) });
  await expect(buyerBalance.getByText(/6:00\s*pm IST/i)).toBeVisible();
  await page.getByText("Report buyer payment", { exact: false }).click();
  await page.getByLabel("Payment reference").fill("FPO-PAYMENT-1");
  await page.getByRole("button", { name: "Report payment", exact: true }).click();
  await expect(page.getByText("Payment reported", { exact: true })).toBeVisible();
  await expect(buyerBalance.locator("dt").filter({ hasText: /^Confirmed received$/ }).locator("+ dd")).toHaveText("₹0");
  await expect(buyerBalance.locator("dt").filter({ hasText: /^Still unreported$/ }).locator("+ dd")).toHaveText("₹0");
  await role(page, "Meera Patil · coordinator");
  await page.getByRole("button", { name: "Confirm receipt", exact: true }).click();
  await expect(page.getByText("Receipt confirmed", { exact: true })).toBeVisible();
  await expect(page.getByText(/Buyer to FPO · Received in full/)).toBeVisible();
  for (const farmer of participants) {
    const details = page.locator("details").filter({ hasText: "Report payment for " + farmer });
    await details.locator("summary").click();
    await details.getByLabel("Payment reference").fill("PAYOUT-" + farmer.split(" ")[0]);
    await details.getByRole("button", { name: "Report payment", exact: true }).click();
    await expect(details).toHaveCount(0);
  }
  for (const farmer of participants) {
    await role(page, farmer + " · farmer");
    await page.getByRole("button", { name: "Confirm receipt", exact: true }).click();
    await expect(page.getByText("Receipt confirmed", { exact: true })).toBeVisible();
  }
  await expect(page.getByText("Closed", { exact: true })).toBeVisible();
});

test("a lost acceptance response stays unconfirmed until an idempotent retry", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Open sample workspace" }).click();
  await page.getByRole("navigation").getByRole("button", { name: "Build a proposal" }).click();
  await calculate(page, "Sahyadri · ₹29/kg");
  await page.getByRole("button", { name: "Publish for acceptance" }).click();
  await expect(page.getByText("Awaiting approvals", { exact: true })).toBeVisible();
  await role(page, "Anita Jadhav · farmer");
  let lost = false;
  await page.route("**/api/workspace", async route => {
    if (route.request().method() === "POST" && route.request().postDataJSON()?.envelope?.command?.type === "accept" && !lost) {
      lost = true;
      const response = await route.fetch();
      expect(response.ok()).toBe(true);
      await route.abort("failed");
      return;
    }
    await route.continue();
  });
  await page.getByRole("button", { name: "Accept these terms" }).click();
  await expect(page.getByRole("button", { name: "Retry last action" })).toBeVisible();
  await expect(page.getByText("Acceptance recorded")).toHaveCount(0);
  await page.getByRole("button", { name: "Retry last action" }).click();
  await expect(page.getByText("Acceptance recorded")).toBeVisible();
  await page.getByRole("navigation").getByRole("button", { name: "Activity log" }).click();
  await expect(page.getByRole("row", { name: /accept Anita Jadhav/ })).toHaveCount(1);
});
