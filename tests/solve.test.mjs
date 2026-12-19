import test from "node:test";
import assert from "node:assert/strict";
import { parse, ms } from "../core/trace.ts";
import { solve, verdict, replay } from "../core/solve.ts";

function pair(lo, hi) {
  return parse(`clock a 0 0
clock b ${lo} ${hi}
span a a 0 0
span b b 0 0
compare a.start b.end`);
}
for (const [lo, hi, expected] of [
  [-1, 0, "B first or tied"],
  [0, 1, "A first or tied"],
  [0, 0, "Always simultaneous"],
  [-1, 1, "Order uncertain"],
  [1, 2, "A always first"],
  [-2, -1, "B always first"],
]) {
  test(expected, () => assert.equal(verdict(solve(pair(lo, hi))), expected));
}
test("same clock cancels uncertainty at the largest allowed timestamp", () => {
  const t = parse(
    "clock a -100 100\nspan s a 999999999999.998 999999999999.999\ncompare s.start s.end",
  );
  const s = solve(t);
  assert.deepEqual([s.min.delta, s.max.delta, s.max.path], [1n, 1n, []]);
  assert.throws(() => replay(s, 2n), RangeError);
});
test("a network round trip tightens a wide prior even when logs run backwards", () => {
  const t = parse(`clock edge 0 0
clock pay -500 500
span x edge 10 30
span y pay -40 -30
link x.start y.start 2 7
link y.end x.end 6 9
compare x.start y.start`);
  const s = solve(t);
  assert.equal(s.min.delta, 2000n);
  assert.equal(s.max.delta, 4000n);
  assert.deepEqual(s.windows[2], { low: 52000n, high: 54000n });
});
test("one impossible self link is a one-edge cycle", () => {
  const s = solve(
    parse(
      "clock a 0 0\nspan x a 1 2\nlink x.end x.start 0 1\ncompare x.start x.start",
    ),
  );
  assert.deepEqual(s, { kind: "conflict", cycle: [-3] });
});
test("combined bounds can exceed the input digit limit without lost ticks", () => {
  const t = pair("999999999999.999", "999999999999.999");
  t.a.time = -999999999999999n;
  t.b.time = 999999999999999n;
  assert.equal(solve(t).max.delta, 2999999999999997n);
});

// This oracle knows nothing about graphs. Try actual clock readings at every
// integer microsecond, keeping only assignments that satisfy the original links.
export function legal(t, x) {
  return (
    t.clocks.every(({ low, high }, i) => x[i + 1] >= low && x[i + 1] <= high) &&
    t.links.every(({ from, to, low, high }) => {
      const gap = to.time + x[to.clock] - from.time - x[from.clock];
      return low <= gap && gap <= high;
    })
  );
}
function gap(t, x) {
  return t.b.time + x[t.b.clock] - t.a.time - x[t.a.clock];
}
const ticks = [-2n, -1n, 0n, 1n, 2n];
const all = ticks.flatMap((x) =>
  ticks.flatMap((y) => ticks.map((z) => [0n, x, y, z])),
);
test("differential oracle: 2000 networks, 250000 assignments, every feasible gap and clock window", () => {
  let seed = 617;
  function pick(n) {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return Math.floor((seed / 2 ** 32) * n);
  }
  const event = () => "abc"[pick(3)] + (pick(2) ? ".start" : ".end");
  let feasible = 0;
  for (let run = 0; run < 2000; run++) {
    const rows = [..."abc"].flatMap((id) => [
      `clock ${id} -0.002 0.002`,
      `span ${id} ${id} ${ms(BigInt(pick(3) - 2))} ${ms(BigInt(pick(3)))}`,
    ]);
    for (let i = pick(6); i > 0; i--) {
      const low = BigInt(pick(3));
      rows.push(
        `link ${event()} ${event()} ${ms(low)} ${ms(low + BigInt(pick(6)))}`,
      );
    }
    rows.push(`compare ${event()} ${event()}`);
    const src = rows.join("\n"),
      t = parse(src),
      s = solve(t),
      ok = all.filter((x) => legal(t, x));
    assert.equal(s.kind, ok.length ? "range" : "conflict", src);
    if (!ok.length) continue;
    feasible++;
    const gaps = new Set(ok.map((x) => gap(t, x)));
    assert.equal(
      s.min.delta,
      BigInt(Math.min(...Array.from(gaps, Number))),
      src,
    );
    assert.equal(
      s.max.delta,
      BigInt(Math.max(...Array.from(gaps, Number))),
      src,
    );
    s.windows.forEach(({ low, high }, i) => {
      const vals = ok.map((x) => Number(x[i]));
      assert.deepEqual(
        [low, high],
        [BigInt(Math.min(...vals)), BigInt(Math.max(...vals))],
        src,
      );
    });
    for (let d = s.min.delta; d <= s.max.delta; d++) {
      const x = replay(s, d);
      assert.ok(gaps.has(d) && legal(t, x), src);
      assert.equal(gap(t, x), d, src);
    }
  }
  assert.ok(feasible > 400 && feasible < 1600);
});
