import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.{ts,tsx}"],
    reporters: ["default", "json"],
    outputFile: { json: "verification/vitest.json" },
    testTimeout: 25_000,
    hookTimeout: 45_000,
    coverage: {
      provider: "v8",
      include: ["src/**/*.{ts,tsx}", "app/**/*.{ts,tsx}"],
      reporter: ["text", "json-summary", "json", "html"],
    },
  },
});
