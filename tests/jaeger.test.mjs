import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fromJaeger } from "../core/jaeger.ts";
import { parse } from "../core/trace.ts";
import { solve } from "../core/solve.ts";

const sample = readFileSync("examples/jaeger.json", "utf8");
test("out-of-order spans from one process share a correction", () => {
  const raw = JSON.parse(sample);
  raw.data[0].spans.reverse();
  raw.data[0].spans[0].processID = "p1";
  const t = parse(fromJaeger(JSON.stringify(raw), "2"));
  assert.equal(t.clocks.length, 1);
  assert.equal(t.spans[1].start, 0n);
  assert.equal(solve(t).min.delta, 1599n);
});
test("Jaeger conversion uses process IDs, exact epoch subtraction and no implicit links", () => {
  const t = parse(fromJaeger(sample.replace('"store"', '"cart"'), "1.25"));
  assert.equal(t.clocks.length, 2);
  assert.equal(t.links.length, 0);
  assert.equal(t.spans[1].start, 2400n);
  assert.equal(t.b.time, 18401n);
  const s = solve(t);
  assert.deepEqual([s.min.delta, s.max.delta], [-4099n, 901n]);
});
test("escaped keys, quotes and object punctuation in labels", () => {
  const t = parse(
    fromJaeger(
      sample
        .replace("Update cart", 'a \\"x\\": [] {}')
        .replace("startTime", "start\\u0054ime"),
      "0",
    ),
  );
  assert.equal(t.spans[0].label, 'a "x": [] {}');
});
for (const [match, replacement, why] of [
  ["1750100000000000", "1750100000000000.1", /unsigned/],
  ["16001", "16e3", /unsigned/],
  ["16001", "-1", /unsigned/],
  ["16001", "9007199254740992", /safe/],
  ["16001", '"10"', /unsigned/],
  ["16001", '16001,"durat\\u0069on":2', /Duplicate/],
  ["b222222200000000", "a111111100000000", /duplicate/],
  ['"p1"', '"p3"', /Unknown process/],
  ['"p1"', '"__proto__"', /Unknown process/],
  ["a12041b2948d33c0", "abc", /Mixed/],
  ["Update cart", "bad\\nclock x 0 1", /printable/],
  ['"data"', '"traces"', /exactly one/],
  ['"spans"', '"rows"', /2048 spans/],
])
  test("reject Jaeger " + replacement, () =>
    assert.throws(
      () => fromJaeger(sample.replace(match, replacement), "1"),
      why,
    ),
  );
test("limit nesting, size, invalid JSON, radius", () => {
  assert.throws(
    () => fromJaeger("[".repeat(65) + "]".repeat(65), "1"),
    /nesting/,
  );
  assert.throws(() => fromJaeger(" ".repeat(2097153), "1"), /2 MiB/);
  assert.throws(() => fromJaeger("{", "1"), /Invalid JSON/);
  assert.throws(() => fromJaeger(sample, "-1"), /nonnegative/);
});
