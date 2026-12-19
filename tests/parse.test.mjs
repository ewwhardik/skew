import test from "node:test";
import assert from "node:assert/strict";
import { parse, TraceError, ms, micros, withPair } from "../core/trace.ts";

const base =
  "clock api -1 1\nspan get api -2.01 0.000 GET /cart\ncompare get.start get.end";
test("changing a comparison preserves comments, evidence and line endings", () => {
  const src = "# compare x y\r\n" + base.replaceAll("\n", "\r\n") + "\r\n";
  assert.equal(
    withPair(src, "get.end", "get.start"),
    src.replace("get.start get.end", "get.end get.start"),
  );
});
test("CRLF, whitespace, full-line comments, negative time, labels", () => {
  const t = parse(
    "# comment\r\n\t" + base.replaceAll(" ", "\t").replaceAll("\n", "\r\n"),
  );
  assert.equal(t.a.time, -2010n);
  assert.equal(t.spans[0].label, "GET /cart");
});
test("exact decimals including signed zero and both extremes", () => {
  for (const v of [
    "-999999999999.999",
    "999999999999.999",
    "0.001",
    "-0.01",
    "30.12",
    "100",
    "0",
  ])
    assert.equal(ms(micros(v)), v);
  assert.equal(ms(micros("-0.000")), "0");
});
for (const token of [
  "01",
  "1e3",
  "1.0000",
  "NaN",
  "1.",
  "+1",
  "1,2",
  "0x10",
  "1000000000000",
  "-Infinity",
  ".3",
  "1_0",
]) {
  test("reject ambiguous numeric token " + token, () =>
    assert.throws(
      () => parse(base.replace("-1", token)),
      /Line 1: Expected milliseconds/,
    ),
  );
}
for (const [input, why] of [
  ["", /compare/],
  [base.repeat(2), /Expected/],
  [base + "\nclock api 1 1", /Duplicate clock/],
  [base + "\nspan get api 1 1", /Duplicate span/],
  [base.replace("api -2.01", "x -2.01"), /Declare clock/],
  [base.replace("get.end", "get.End"), /Unknown event/],
  [base + "\ncompare get.end get.start", /Only one/],
  [base.replace("-1", "2"), /Lower bound/],
  [base.replace("-2.01", "2"), /ends before/],
  [base + "\nlink get.start get.end -1 3", /nonnegative/],
  [base + "\nlink get.end", /Expected/],
  [base + "\nunknown", /Unknown instruction/],
  [base + "\n#\x00", /ASCII/],
  [base + "\r", /ASCII/],
  [base + "\n#\u202e", /ASCII/],
  [base + "\ntitle " + "x".repeat(65), /title/],
  ["#".repeat(513), /512 characters/],
  [" ".repeat(524289), /512 KiB/],
  ["☃".repeat(175000), /512 KiB/],
  ["clock 1api 0 1", /letter/],
  ["clock a 0", /Expected/],
  ["span x", /Expected/],
  [base + "\nspan x api 0 1 " + "x".repeat(65), /label/],
  [
    base +
      "\n" +
      Array.from({ length: 128 }, (_, i) => "clock c" + i + " 0 0").join("\n"),
    /128 clocks/,
  ],
  [
    base +
      "\n" +
      Array.from({ length: 2048 }, (_, i) => "span x" + i + " api 0 1").join(
        "\n",
      ),
    /2048 spans/,
  ],
  [base + "\nlink get.start get.end 0 3".repeat(4097), /4096 links/],
])
  test("reject " + why + " (" + input.length + " chars)", () =>
    assert.throws(() => parse(input), why),
  );
test("identifiers are safe Map keys", () =>
  assert.equal(
    parse(base.replaceAll("get", "constructor")).a.id,
    "constructor.start",
  ));
test("hostile strings fail only with domain errors", () => {
  let seed = 17;
  for (let i = 0; i < 1500; i++) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    const at = seed % base.length;
    try {
      parse(
        base.slice(0, at) + String.fromCharCode(seed % 256) + base.slice(at),
      );
    } catch (e) {
      assert.ok(e instanceof TraceError);
    }
  }
});
