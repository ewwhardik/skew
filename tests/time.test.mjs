import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse } from "../core/trace.ts";
import { solve, replay, alternatives } from "../core/solve.ts";
import { certificate, verify } from "../core/proof.ts";
import { checkedScan, scan } from "../core/scan.ts";

function check(src, min, max) {
  const t = parse(src),
    s = solve(t);
  assert.equal(s.kind, "range");
  assert.deepEqual([s.min.delta, s.max.delta], [min, max]);
  verify(certificate(src, s), src);
  checkedScan(t, s);
  return [t, s];
}
const base =
  "clock a 0 0\nclock b -99 99\nspan x a 0 0\nspan y b 1000 1000\ncompare x.end y.start\n";
test("ppm is a bound on correction change per recorded interval, rounded inward", () => {
  check(base + "drift x.end y.start 1", 999999n, 1000001n);
  check(
    base.replaceAll("1000", "999.999") + "drift x.end y.start 1",
    999999n,
    999999n,
  );
  check(base + "drift x.end y.start 0", 1000000n, 1000000n);
  check(base + "shift a b -4 -2", 996000n, 998000n);
});
test("rate and step compose with independent sample jitter at every feasible tick", () => {
  const src = readFileSync("examples/drift.skew", "utf8");
  const [t, s] = check(src, -9000n, 1000n);
  for (let n = -9000n; n <= 1000n; n++) {
    const x = replay(s, n);
    assert.ok(x[3] >= -3000n && x[3] <= 3000n);
    assert.equal(x[4] - x[3], -100000n);
    assert.ok(x[5] - x[4] >= -2000n && x[5] - x[4] <= 2000n);
    assert.equal(t.b.time + x[5] - t.a.time, n);
  }
  const p = JSON.parse(certificate(src, s));
  p.max.correctionsMs[2] = "4";
  assert.throws(() => verify(JSON.stringify(p)), /violates/);
});
test("fixed drift rule and impossible clock step produce a verifiable cycle", () => {
  const src = base + "shift a b -10 -9\ndrift x.end y.start 1";
  const t = parse(src),
    s = solve(t);
  assert.equal(scan(t), null);
  verify(certificate(src, s), src);
  assert.deepEqual(alternatives(t, s.cycle), [
    { line: 6, side: "upper", value: -1n, slack: 8999n },
  ]);
});
for (const [rule, reason] of [
  ["drift x.start x.end 0", /distinct/],
  ["drift y.end x.start 0", /increasing/],
  ["shift a a 1 2", /different/],
  ["shift a q 0 1", /Declare/],
  ...["-1", "1.5", "1000000", "01"].map((v) => [
    "drift x.end y.start " + v,
    /ppm/,
  ]),
]) {
  test("reject " + rule, () => assert.throws(() => parse(base + rule), reason));
}
test("minute buckets from GitHub report imply alerts after restoration under truncation assumptions", () => {
  const src = readFileSync("examples/incident.skew", "utf8");
  check(src, 17000001n, 136999999n);
  // Cross-check with deliberately wider reporting windows.
  check(src.replaceAll("0 59999.999", "-60000 60000"), -43000000n, 197000000n);
});
test("maximum input: exact count and last page over 8,323,072 cross-clock pairs", () => {
  const src = [
    ...Array.from({ length: 128 }, (_, i) => "clock c" + i + " -1 1"),
    ...Array.from(
      { length: 2048 },
      (_, i) => "span s" + i + " c" + (i % 128) + " 0 0",
    ),
    ...Array(4096).fill("link s0.start s1.start 0 0"),
    "compare s1.start s0.end",
  ].join("\n");
  const t = parse(src),
    s = solve(t);
  verify(certificate(src, s), src);
  const r = checkedScan(t, s);
  assert.equal(r.confirmed.length, 1024);
  assert.equal(r.reversible.length, 8323072 - 1024);
  const last = r.reversible.slice(r.reversible.length - 1);
  assert.deepEqual(
    last.map((p) => [p.a.id, p.b.id]),
    [["s2046.end", "s2047.end"]],
  );
  const match = r.reversible.matching((e) => e.id === "s2047.end");
  assert.equal(match.length, 4064);
  assert.deepEqual(match.slice(4063), last);
  assert.equal(match.slice(0, 6).length, 6);
});
