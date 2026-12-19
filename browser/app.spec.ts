import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { verify } from "../core/proof.ts";

test.beforeEach(async ({ page }) => {
  page.on("pageerror", (error) => {
    throw error;
  });
  await page.goto(
    process.env.SKEW_URL || pathToFileURL("dist/index.html").href,
  );
  await expect(page.locator("h1")).toHaveText("Checkout timeout");
});
test("replay both orders, tie, raw times and keyboard increments", async ({
  page,
}) => {
  const gap = page.locator(".playhead strong");
  const slider = page.getByRole("slider");
  await expect(gap).toHaveText("+40 ms");
  await page.getByText("Recorded", { exact: true }).click();
  await expect(gap).toHaveText("+8 ms");
  await page.getByRole("button", { name: "-20 ms" }).click();
  await expect(gap).toHaveText("-20 ms");
  await expect(page.locator(".service").nth(3)).toContainText("-28 ms");
  await page.getByText("Tie", { exact: true }).click();
  await expect(gap).toHaveText("0 ms");
  await slider.press("ArrowRight");
  await expect(gap).toHaveText("+0.001 ms");
  await page.getByLabel("Swap events").click();
  await expect(gap).toHaveText("+20 ms");
  await expect(page.getByLabel("Event A", { exact: true })).toHaveValue(
    "charge.end",
  );
});
test("chart zoom, connector toggle and span selection", async ({ page }) => {
  const chart = page.locator(".chart"),
    initial = (await chart.boundingBox())!.width;
  await page.getByLabel("Zoom in").click();
  expect((await chart.boundingBox())!.width).toBeGreaterThan(initial);
  await page.getByLabel("Fit timeline").click();
  await page.getByRole("switch").click();
  await expect(page.locator(".connectors")).toHaveCount(0);
  await page.getByLabel("Inspect POST /checkout").click();
  await page.getByText("Set B", { exact: true }).first().click();
  await expect(page.getByText("B always first")).toBeVisible();
  await expect(page.getByLabel("Event B", { exact: true })).toHaveValue(
    "request.start",
  );
  await page.getByText("View proof").click();
  await expect(page.getByRole("dialog")).toContainText("Same clock");
});
test("load conflict and recover via example chooser", async ({ page }) => {
  const menu = page.getByLabel("Load example");
  await menu.selectOption({ label: "Impossible handoff" });
  await expect(page.getByText("Conflicting evidence")).toBeVisible();
  await page.getByText("Inspect contradiction").click();
  await expect(page.getByRole("dialog")).toContainText(
    "link task.end call.end",
  );
  await expect(page.getByRole("dialog")).toContainText("lower bound to 0 ms");
  await page.keyboard.press("Escape");
  await menu.selectOption({ label: "Photo finish" });
  await expect(page.getByText("Always simultaneous")).toBeVisible();
  await expect(page.getByLabel("Event A", { exact: true })).toHaveValue(
    "red.end",
  );
});
test("download a real proof, verify independently and reopen it", async ({
  page,
}) => {
  const download = page.waitForEvent("download");
  await page.locator("header .primary").click();
  const path = await (await download).path();
  const text = readFileSync(path, "utf8");
  expect(verify(text).b.id).toBe("charge.end");
  await page.getByLabel("Load example").selectOption("1");
  await page.locator("header .btn").first().click();
  await page.locator("input[type=file]").setInputFiles(path);
  await expect(page.getByRole("alert")).toContainText("Proof verified");
  await page.getByText("Apply trace").click();
  await expect(page.locator("h1")).toHaveText("Checkout timeout");
});
test("failed edits keep the prior trace, labels are inert text", async ({
  page,
}) => {
  await page.getByText("Edit trace").click();
  const input = page.getByLabel("Trace source");
  await input.fill("clock a 3 0");
  await page.getByText("Apply trace").click();
  await expect(page.getByRole("alert")).toContainText("Line 1");
  await expect(page.locator("h1")).toHaveText("Checkout timeout");
  await input.fill(
    "title <img src=x>\nclock a 0 0\nspan s a 1 1\ncompare s.start s.end",
  );
  await page.getByText("Apply trace").click();
  await expect(page.locator("h1")).toHaveText("<img src=x>");
  await expect(page.locator("img")).toHaveCount(0);
  await expect(page.getByText("Always simultaneous")).toBeVisible();
});
test("convert Jaeger file and inspect assumptions before applying", async ({
  page,
}) => {
  await page.locator("header .btn").first().click();
  await page.locator("input[type=file]").setInputFiles("examples/jaeger.json");
  await page
    .getByLabel("Jaeger clock uncertainty", { exact: false })
    .fill("1.25");
  await page.getByText("Review JSON").click();
  await expect(page.getByLabel("Trace source")).toHaveValue(
    /clock c1-cart -1.25 1.25/,
  );
  await page.getByText("Apply trace").click();
  await expect(page.locator(".playhead strong")).toHaveText("+0.901 ms");
});
test("small screens fit both pins, editor and full trace offline", async ({
  page,
}) => {
  await page.context().setOffline(true);
  for (const width of [320, 390, 720, 1024]) {
    await page.setViewportSize({ width, height: 800 });
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth),
    ).toBeLessThanOrEqual(width);
    for (const pin of await page.locator(".pin").all())
      await expect(pin).toBeInViewport();
  }
  await page.getByText("Guide").click();
  await expect(page.getByRole("dialog")).toContainText("Reading the timeline");
});
