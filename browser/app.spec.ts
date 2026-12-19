import { test, expect } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { parse } from "../core/trace.ts";
import { solve } from "../core/solve.ts";
import { certificate, verify } from "../core/proof.ts";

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
test("scan drills into the recorded order that cannot have happened and verifies its proof", async ({
  page,
}) => {
  await page
    .getByLabel("Load example")
    .selectOption({ label: "Duplicate retry" });
  await page.getByText("Scan pairs").click();
  const box = page.getByRole("dialog");
  await expect(box).toContainText("24 cross-clock pairs");
  await expect(box.getByRole("button", { name: /Ruled out/ })).toHaveAttribute(
    "aria-pressed",
    "true",
  );
  await box.getByRole("button", { name: /Confirmed/ }).click();
  await box.getByLabel("Next pairs").click();
  await expect(box).toContainText("7–12 of 20");
  await box.getByLabel("Previous pairs").click();
  await box.getByRole("button", { name: /Ruled out/ }).click();
  await box.getByRole("searchbox").fill("missing");
  await expect(box).toContainText("No matching");
  await box.getByRole("searchbox").fill("save");
  await box.getByRole("button", { name: /save.start.*work.end/ }).click();
  await expect(page.getByText("B always first")).toBeVisible();
  await page.getByText("Recorded", { exact: true }).click();
  await expect(page.locator(".playhead")).toContainText(
    "Outside feasible range",
  );
  await expect(page.locator(".playhead strong")).toHaveText("+32 ms");
  await page.getByText("View proof").click();
  await expect(box).toContainText("Minimum · -16 ms");
  await expect(box).toContainText("Maximum · -6 ms");
  const download = page.waitForEvent("download");
  await box.getByText("Export proof").click();
  const trace = verify(readFileSync(await (await download).path(), "utf8"));
  expect([trace.a.id, trace.b.id]).toEqual(["save.start", "work.end"]);
});
test("microsecond replay and labels survive maximum timestamps on a 320px screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 820 });
  const x = "999999999999.999";
  await page.getByText("Edit trace").click();
  await page
    .getByLabel("Trace source")
    .fill(
      [
        "clock a -" + x + " " + x,
        "clock b -" + x + " " + x,
        "span a a -" + x + " -" + x,
        "span b b " + x + " " + x,
        "compare a.end b.end",
      ].join("\n"),
    );
  await page.getByText("Apply trace").click();
  await page.evaluate(() => document.fonts.ready);
  const axis = (await page.locator(".plot .axis").boundingBox())!;
  for (const tick of await page.locator(".tick").all()) {
    const rect = (await tick.boundingBox())!;
    expect(rect.y).toBeGreaterThanOrEqual(axis.y);
    expect(rect.y + rect.height).toBeLessThanOrEqual(axis.y + axis.height);
  }
  await expect(page.locator(".playhead strong")).toHaveText(
    "+3999999999999.996 ms",
  );
  await page.getByRole("slider").press("ArrowLeft");
  await expect(page.locator(".playhead strong")).toHaveText(
    "+3999999999999.995 ms",
  );
  await page.getByText("Scan pairs").click();
  await expect(page.getByRole("dialog")).toContainText("4 cross-clock pairs");
  expect(
    await page
      .getByRole("dialog")
      .evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBe(0);
});
test("conflicts disable pair choices and single clocks explain why a scan is empty", async ({
  page,
}) => {
  await page
    .getByLabel("Load example")
    .selectOption({ label: "Impossible handoff" });
  await page.getByLabel("Inspect Process task").click();
  await expect(
    page.getByRole("dialog", { name: "Process task" }),
  ).toBeVisible();
  await expect(page.getByText("Set A")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.getByText("Edit trace").click();
  await page
    .getByLabel("Trace source")
    .fill("clock a 0 0\nspan a a 1 3\ncompare a.start a.end");
  await page.getByText("Apply trace").click();
  await page.getByText("Scan pairs").click();
  await expect(page.getByRole("dialog")).toContainText(
    "All events share one clock",
  );
});
test("measured worker capture shows the arithmetic behind both bounds", async ({
  page,
}) => {
  await page
    .getByLabel("Load example")
    .selectOption({ label: "Worker round trips" });
  await page.getByText("Recorded", { exact: true }).click();
  await expect(page.locator(".playhead strong")).toHaveText("+9.781 ms");
  await page.getByText("View proof").click();
  const box = page.getByRole("dialog");
  await expect(box).toContainText("worker − main ≥ -10.113 ms");
  await expect(box).toContainText("9.781 − 10.113 = -0.332 ms");
  await expect(box).toContainText("9.781 − 9.854 = -0.073 ms");
});
test("reformatted proof import verifies math and rejects a changed witness", async ({
  page,
}) => {
  await page.locator("header .btn").first().click();
  const editor = page.getByLabel("Trace source");
  const source = readFileSync("examples/checkout.skew", "utf8");
  const doc = JSON.parse(certificate(source, solve(parse(source))));
  doc.max.correctionsMs[0] = "100";
  await editor.fill(JSON.stringify(doc));
  await page.getByText("Review JSON").click();
  await expect(page.getByRole("alert")).toContainText(
    "outside bounds for gateway",
  );
  doc.max.correctionsMs[0] = "0";
  await editor.fill(JSON.stringify(doc));
  await page.getByText("Review JSON").click();
  await expect(page.getByRole("alert")).toContainText("Proof verified");
  await expect(editor).toHaveValue(source);
});
