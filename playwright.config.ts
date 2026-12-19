import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "browser",
  workers: 2,
  timeout: 15000,
  expect: { timeout: 3000 },
  use: {
    channel: process.env.SKEW_BROWSER || "chrome",
    viewport: { width: 1280, height: 800 },
  },
});
