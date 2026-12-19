import { defineConfig } from "@playwright/test";
export default defineConfig({
  testDir: "browser",
  workers: 2,
  timeout: 30000,
  expect: { timeout: 6000 },
  projects: [
    {
      name: "chromium",
      use: {
        browserName: "chromium",
        channel: process.env.SKEW_BROWSER || "chrome",
      },
    },
    { name: "firefox", use: { browserName: "firefox" } },
    { name: "webkit", use: { browserName: "webkit" } },
  ],
  use: {
    viewport: { width: 1280, height: 800 },
  },
});
