import { execFileSync } from "node:child_process";
import { chromium } from "@playwright/test";

// Prefer existing local Chrome. Fall back to Playwright's pinned Chromium.
if (!process.env.SKEW_BROWSER) {
  try {
    const browser = await chromium.launch({ channel: "chrome" });
    await browser.close();
  } catch {
    execFileSync(
      process.execPath,
      ["node_modules/@playwright/test/cli.js", "install", "chromium"],
      { stdio: "inherit" },
    );
    process.env.SKEW_BROWSER = "chromium";
  }
}
execFileSync(process.execPath, [process.env.npm_execpath, "run", "verify"], {
  stdio: "inherit",
});
