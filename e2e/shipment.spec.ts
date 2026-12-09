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

test("a withdrawal recomputes the group cost and requires fresh approvals", async ({ page }) => {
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
});
