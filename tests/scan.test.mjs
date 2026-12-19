import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parse } from "../core/trace.ts";
import { solve } from "../core/solve.ts";
import { scan, categories, checkedScan } from "../core/scan.ts";

test("runtime cross-check compares reversed and tied endpoints and detects a one-tick disagreement", () => {
  const original = two(0, -1, 4);
  const t = { ...original, a: original.b, b: original.a };
  const s = solve(t);
  assert.equal(checkedScan(t, s).reversible.length, 4);
  assert.throws(
    () => checkedScan(t, { ...s, max: { ...s.max, delta: s.max.delta + 1n } }),
    /disagree/,
  );
  assert.throws(() => checkedScan({ ...t, a: { ...t.a } }, s), /missing/);
  const conflict = parse(readFileSync("examples/conflict.skew", "utf8"));
  assert.throws(() => checkedScan(conflict, s), /contradiction/);
  const self = { ...t, a: t.b };
  assert.equal(checkedScan(self, solve(self)).reversible.length, 4);
});

function two(gap, min, max) {
  return parse(`clock a 0 0
clock b ${min} ${max}
span a a 0 0
span b b ${gap} ${gap}
compare a.start b.end`);
}
for (const [gap, l, h, group] of [
  [2, -4, -3, "contradicted"],
  [2, -2, -2, "contradicted"],
  [0, 1, 3, "contradicted"],
  [0, -1, 0, "tiePossible"],
  [0, 0, 1, "tiePossible"],
  [2, -2, 0, "tiePossible"],
  [2, -3, 1, "reversible"],
  [0, -1, 1, "reversible"],
  [-2, -5, 1, "confirmed"],
  [0, 0, 0, "confirmed"],
]) {
  test("scan " + [gap, l, h, group].join(" "), () => {
    const result = scan(two(gap, l, h));
    assert.equal(result[group].length, 4);
    assert.equal(
      Object.values(result).flatMap((bucket) => bucket.slice()).length,
      4,
    );
  });
}
test("no ordering claims on conflicts or within one clock", () => {
  assert.equal(
    scan(parse(readFileSync("examples/conflict.skew", "utf8"))),
    null,
  );
  const one = "clock a 0 0\nspan s a 0 10\ncompare s.start s.end";
  assert.equal(
    Object.values(scan(parse(one))).flatMap((bucket) => bucket.slice()).length,
    0,
  );
  assert.equal(scan(parse(one + "\nlink s.end s.start 0 10")), null);
});
test("256 spans retain every distinct cross-clock pair exactly once", () => {
  const t = parse(
    [
      ...Array.from({ length: 48 }, (_, i) => "clock c" + i + " -1 1"),
      ...Array.from(
        { length: 256 },
        (_, i) => "span x" + i + " c" + (i % 48) + " 0 0",
      ),
      ...Array(512).fill("link x0.start x1.end 0 0"),
      "compare x0.end x1.start",
    ].join("\n"),
  );
  const result = scan(t);
  // 16 clocks have 12 endpoints and the other 32 have 10. Remove within-clock pairs.
  const size = (512 * 511 - 16 * 12 * 11 - 32 * 10 * 9) / 2;
  const pairs = Object.values(result).flatMap((bucket) => bucket.slice());
  assert.equal(pairs.length, size);
  assert.equal(new Set(pairs.map((p) => p.a.id + "/" + p.b.id)).size, size);
  assert.equal(result.confirmed.length, 12 * 12);
});
test("all-pairs and single-query searches agree on asymmetric large networks, including negative times", () => {
  for (let n = 2; n <= 24; n++) {
    const rows = [];
    for (let i = 0; i < n; i++)
      rows.push(
        `clock c${i} -999999999990 999999999990\nspan s${i} c${i} ${-2 * i} ${-2 * i + 1}`,
      );
    for (let i = 1; i < n; i++)
      rows.push(`link s${i - 1}.end s${i}.start 1.001 2.009`);
    const t = parse([...rows, "compare s0.start s1.end"].join("\n"));
    for (const bucket of Object.values(scan(t))) {
      for (const p of bucket.slice().filter((_, i) => i % 13 === 0)) {
        const s = solve({ ...t, a: p.a, b: p.b });
        assert.deepEqual([s.min.delta, s.max.delta], [p.low, p.high]);
      }
    }
  }
});
test("scan CLI lists findings in priority order and refuses a contradictory history", () => {
  const run = (example) =>
    spawnSync(
      process.execPath,
      ["cli.ts", "--scan", "examples/" + example + ".skew"],
      { encoding: "utf8" },
    );
  const r = run("checkout");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /40 cross-clock pairs/);
  assert.match(r.stdout, /request.end.*charge.end.*-20.*40/);
  assert.equal(run("conflict").status, 2);
  assert.equal(categories.length, 4);
});
