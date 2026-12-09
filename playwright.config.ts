import { defineConfig, devices } from "@playwright/test";

const deployedUrl = process.env.MANDI_TEST_URL;

export default defineConfig({
  testDir: "./e2e",
  timeout: 90_000,
  expect: { timeout: 8_000 },
  use: { baseURL: deployedUrl ?? "http://127.0.0.1:3260", trace: "retain-on-failure" },
  projects: [{ name: "chromium", use: { ...devices["Desktop Chrome"], channel: "chromium" } }],
  webServer: deployedUrl ? undefined : {
    command: process.env.MANDI_TEST_BUILD ? "node --import tsx scripts/demo.ts --production" : "node --import tsx scripts/demo.ts",
    url: "http://127.0.0.1:3260",
    timeout: 120_000,
    env: { PORT: "3260" },
    reuseExistingServer: false,
  },
});
