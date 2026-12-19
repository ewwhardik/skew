import { test, expect, type Page } from "@playwright/test";
import { pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";
import { parse } from "../core/trace.ts";
import { solve } from "../core/solve.ts";
import { certificate, verify } from "../core/proof.ts";

async function openTrace(page: Page, name: string) {
  await page.locator("h1 button").click();
  await page.getByRole("option").filter({ hasText: name }).click();
  await expect(page.locator("h1")).toHaveText(name);
}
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
  await expect(page.locator(".event.p0")).toContainText("charge.end");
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
  await expect(page.locator(".event.p1")).toContainText("request.start");
  await page.getByText("View proof").click();
  await expect(page.getByRole("dialog")).toContainText("Same clock");
});
test("load conflict and recover via example chooser", async ({ page }) => {
  await openTrace(page, "Impossible handoff");
  await expect(page.getByText("Conflicting evidence")).toBeVisible();
  await page.getByText("Inspect contradiction").click();
  await expect(page.getByRole("dialog")).toContainText(
    "link task.end call.end",
  );
  await expect(page.getByRole("dialog")).toContainText("lower bound to 0 ms");
  await page.keyboard.press("Escape");
  await openTrace(page, "Photo finish");
  await expect(page.getByText("Always simultaneous")).toBeVisible();
  await expect(page.locator(".event.p0")).toContainText("red.end");
});
test("download a real proof, verify independently and reopen it", async ({
  page,
}) => {
  const download = page.waitForEvent("download");
  await page.locator("header .primary").click();
  const path = await (await download).path();
  const text = readFileSync(path, "utf8");
  expect(verify(text).b.id).toBe("charge.end");
  await openTrace(page, "Duplicate retry");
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
  await openTrace(page, "Duplicate retry");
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
  await openTrace(page, "Impossible handoff");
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
  await openTrace(page, "Worker round trips");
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

test("a hypothetical calibration settles a disputed order without changing the evidence", async ({
  page,
}) => {
  await page.getByText("What would settle it?").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("button", { name: /payments.*B first/ }).click();
  await expect(dialog).toContainText("Hypothetical · B always first");
  const pending = page.waitForEvent("download");
  await dialog.getByText("Export hypothetical proof").click();
  const proof = readFileSync(await (await pending).path(), "utf8");
  expect(proof).toContain("HYPOTHETICAL");
  const answer = solve(verify(proof));
  expect(answer.kind === "range" && answer.max.delta).toBe(-1n);
  await page.keyboard.press("Escape");
  await expect(page.getByText("Order uncertain")).toBeVisible();
  await expect(page.locator(".playhead strong")).toHaveText("+40 ms");
});
test("edit clock bounds, reject an inverted interval, then undo and redo", async ({
  page,
}) => {
  await page.getByLabel("Edit payments bounds").click();
  await page.getByLabel("Minimum (ms)").fill("51");
  await page.getByText("Apply bounds").click();
  await expect(page.getByRole("alert")).toContainText("Minimum");
  await page.getByLabel("Minimum (ms)").fill("-7.999");
  await page.getByText("Apply bounds").click();
  await expect(page.getByText("A always first")).toBeVisible();
  await page.getByLabel("Undo").click();
  await expect(page.getByText("Order uncertain")).toBeVisible();
  await page.getByLabel("Redo").click();
  await expect(page.getByText("A always first")).toBeVisible();
});
test("playback pauses, switches themes and stops on a new comparison", async ({
  page,
}) => {
  await page.getByLabel("Play replay").click();
  await expect(page.locator(".playhead strong")).not.toHaveText("+40 ms");
  await page.getByLabel("Pause replay").click();
  const frozen = await page.locator(".playhead strong").textContent();
  await page.getByLabel("Use light theme").click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator(".playhead strong")).toHaveText(frozen!);
  await page.getByLabel("Play replay").click();
  await page.getByLabel("Swap events").click();
  await expect(page.getByLabel("Play replay")).toBeVisible();
  await expect(page.locator(".playhead strong")).toHaveText("+20 ms");
});
test("motion preferences, drift evidence and reconstructed incident", async ({
  page,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 320, height: 800 });
  await openTrace(page, "Drifting sensor");
  await expect(page.locator(".playhead strong")).toHaveText("+1 ms");
  await expect(page.locator(".connectors g")).toHaveCount(1);
  await page.getByRole("button", { name: /Timing rules/ }).click();
  await expect(page.locator(".data")).toContainText("shift");
  await expect(page.locator(".data")).toContainText("-100 ms");
  await page.getByLabel("Filter evidence").fill("drift");
  await expect(page.locator(".data tbody tr")).toHaveCount(1);
  await openTrace(page, "GitHub outage - October 2018");
  await expect(page.locator(".playhead strong")).toHaveText("+136999.999 ms");
  await expect(page.getByText(/Reconstruction of/)).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(
    320,
  );
  expect(
    await page
      .locator(".atmosphere svg")
      .evaluate((el) => getComputedStyle(el).animationName),
  ).toBe("none");
});
test("maximum spans are searchable, selectable and scannable", async ({
  page,
}) => {
  const trace = [
    ...Array.from({ length: 128 }, (_, i) => "clock c" + i + " -1 1"),
    ...Array.from(
      { length: 2048 },
      (_, i) => "span s" + i + " c" + (i % 128) + " 0 0",
    ),
    "compare s1.start s0.end",
  ].join("\n");
  await page.getByText("Edit trace").click();
  await page.locator("input[type=file]").setInputFiles({
    name: "maximum.skew",
    mimeType: "text/plain",
    buffer: Buffer.from(trace),
  });
  await expect(page.getByLabel("Trace source")).toHaveValue(trace);
  await page.getByText("Apply trace").click();
  await expect(page.locator(".bar")).toHaveCount(2);
  await page.getByRole("button", { name: /Spans/ }).click();
  await page.getByLabel("Next entries").click();
  await expect(page.locator(".pagination")).toContainText("9–16 of 2048");
  await page.getByLabel("Filter evidence").fill("s2047");
  await page.getByLabel("Open s2047").click();
  await page.getByText("Set A", { exact: true }).first().click();
  await expect(page.locator(".event.p0")).toContainText("s2047.start");
  await page.locator(".event.p1").click();
  await page.getByLabel("Find event").fill("s101.end");
  await page.getByRole("button", { name: /s101.end/ }).click();
  await expect(page.locator(".event.p1")).toContainText("s101.end");
  await page.getByText("Scan pairs").click();
  await expect(page.getByRole("dialog")).toContainText(
    "8,323,072 cross-clock pairs",
  );
});
test("import real job times from Skew's deployment and inspect their precision", async ({
  page,
}) => {
  await page.locator("header .btn").first().click();
  await page.locator("input[type=file]").setInputFiles("examples/jobs.json");
  await page.getByText("Review JSON").click();
  await expect(page.getByRole("alert")).toContainText("truncated");
  await page.getByText("Apply trace").click();
  await expect(page.locator("h1")).toHaveText("GitHub Actions run 50462800499");
  await expect(page.locator(".playhead strong")).toHaveText("+8999.999 ms");
  await page.getByRole("button", { name: "+7000.001 ms" }).click();
  await expect(page.locator(".playhead strong")).toHaveText("+7000.001 ms");
});
test("focus rescales to the comparison and restores the surrounding trace", async ({
  page,
}) => {
  await page.getByText("Focus A/B").click();
  await expect(page.locator(".bar")).toHaveCount(2);
  await expect(page.locator(".pin")).toHaveCount(2);
  await page.getByText("All spans").click();
  await expect(page.locator(".bar")).toHaveCount(5);
});
test("timeline names include visible durations and table actions have headings", async ({
  page,
}) => {
  await expect(
    page.getByRole("button", {
      name: "Inspect POST /checkout 204 ms",
      exact: true,
    }),
  ).toBeVisible();
  await expect(
    page.getByRole("columnheader", { name: "Edit", exact: true }),
  ).toBeVisible();
  await page.getByRole("button", { name: /Spans/ }).click();
  await expect(
    page.getByRole("columnheader", { name: "Open", exact: true }),
  ).toBeVisible();
});
test("keyboard library navigation previews without mutation and remembers edits", async ({
  page,
}) => {
  await page.keyboard.press("/");
  const search = page.getByRole("combobox");
  await expect(search).toBeFocused();
  await search.press("ArrowDown");
  await expect(page.locator(".preview")).toContainText("database");
  await expect(page.locator("h1")).toHaveText("Checkout timeout");
  await search.fill("simultaneous");
  await search.press("Enter");
  await expect(page.locator("h1")).toHaveText("Photo finish");
  await page.getByRole("button", { name: /Trace library/ }).click();
  await page.getByRole("button", { name: "Recent" }).click();
  await expect(page.getByRole("option")).toHaveCount(1);
  await page.getByRole("option").click();
  await expect(page.locator("h1")).toHaveText("Checkout timeout");
  await expect(page.locator("select")).toHaveCount(0);
});
test("preview an event interval and filter only ambiguous choices", async ({
  page,
}) => {
  await page.locator(".event.p1").click();
  await page.getByText("Uncertain only").click();
  await expect(page.locator(".choices button")).toHaveCount(1);
  await expect(page.locator(".choices")).toContainText("-20 … +40 ms");
  await page.getByText("Uncertain only").click();
  await page.getByLabel("Find event").fill("stock.end");
  await page.getByLabel("Find event").press("Enter");
  await expect(page.locator(".event.p1")).toContainText("stock.end");
  await expect(page.locator(".playhead strong")).toHaveText("-78 ms");
});
test("rule experiments verify a new scenario while preserving the original", async ({
  page,
}) => {
  await openTrace(page, "Impossible handoff");
  await page.getByText("Test rules").click();
  const dialog = page.getByRole("dialog");
  await dialog.getByRole("checkbox").first().uncheck();
  await expect(dialog).toContainText("admits a valid timeline");
  const pending = page.waitForEvent("download");
  await dialog.getByText("Save proof").click();
  const proof = readFileSync(await (await pending).path(), "utf8");
  expect(verify(proof).links).toHaveLength(1);
  expect(proof).toContain("# HYPOTHETICAL omitted");
  await dialog.getByText("Open scenario").click();
  await expect(page.locator(".note")).toContainText("Hypothetical scenario");
  await page.getByLabel("Undo").click();
  await expect(page.getByText("Conflicting evidence")).toBeVisible();
});
test("drag a local trace, validate before applying and use the keyboard shortcut", async ({
  page,
}) => {
  await page.locator("header .btn").first().click();
  const data = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(
      new File(
        ["clock a 0 0\nspan x a 1 0\ncompare x.start x.end"],
        "bad.skew",
        { type: "text/plain" },
      ),
    );
    return d;
  });
  await page
    .locator(".sourcebox")
    .dispatchEvent("drop", { dataTransfer: data });
  await expect(page.getByRole("status")).toContainText("Line 2");
  await expect(page.locator("h1")).toHaveText("Checkout timeout");
  await page
    .getByLabel("Trace source")
    .fill("title My trace\nclock a 0 0\nspan x a 0 1\ncompare x.start x.end");
  await expect(page.getByRole("status")).toContainText("A always first");
  await page.getByLabel("Trace source").press("Control+Enter");
  await expect(page.locator("h1")).toHaveText("My trace");
});
test("mobile trace library and rule changes stay within the viewport", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 700 });
  await page.locator("h1 button").click();
  await page.getByRole("combobox").fill("unknown name");
  await expect(page.getByRole("status")).toContainText("No matching");
  await page.getByLabel("Clear search").click();
  await page.getByRole("button", { name: "Field data" }).click();
  await expect(page.getByRole("option")).toHaveCount(3);
  await page.keyboard.press("Escape");
  await page.getByText("Test rules").click();
  const modal = page.getByRole("dialog");
  await modal.getByRole("checkbox").nth(2).uncheck();
  await expect(modal).toContainText("widens by");
  expect(
    await modal.evaluate((el) => el.scrollWidth - el.clientWidth),
  ).toBeLessThanOrEqual(1);
  await modal.getByText("Reset").click();
  await expect(modal.getByText("Open scenario")).toBeDisabled();
});
