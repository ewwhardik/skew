import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { solve } from "../core/solve.ts";
import { parse } from "../core/trace.ts";
import { verify, certificate } from "../core/proof.ts";

function example(id) {
  return readFileSync("examples/" + id + ".skew", "utf8");
}
function prove(src) {
  return certificate(src, solve(parse(src)));
}
function run(args, input) {
  return spawnSync(process.execPath, ["cli.ts", ...args], {
    input,
    encoding: "utf8",
  });
}
for (const [id, range] of [
  ["checkout", [-20000n, 40000n]],
  ["conflict", null],
  ["retry", [52000n, 80000n]],
  ["tie", [0n, 0n]],
]) {
  test("fixture and independent proof: " + id, () => {
    const src = example(id),
      s = solve(parse(src));
    assert.deepEqual(
      s.kind === "range" ? [s.min.delta, s.max.delta] : null,
      range,
    );
    assert.equal(verify(prove(src), src).title, parse(src).title);
  });
}
const good = prove(example("checkout"));
for (const [name, change] of [
  ["wrong gap", (p) => (p.min.gapMs = "0")],
  ["infeasible witness", (p) => (p.max.correctionsMs[0] = "1")],
  ["broken path", (p) => p.min.path.pop()],
  ["backwards chain", (p) => p.max.path.reverse()],
  ["fabricated edge", (p) => (p.max.path = [50000])],
  ["invalid value", (p) => (p.min.correctionsMs[3] = "NaN")],
  ["swapped endpoints", (p) => ([p.max, p.min] = [p.min, p.max])],
  ["empty path", (p) => (p.min.path = [])],
  ["extra claim", (p) => (p.forged = true)],
  ["missing witness", (p) => delete p.min],
  [
    "cycle on a feasible trace",
    (p) => {
      delete p.min;
      delete p.max;
      p.cycle = [3, -3];
    },
  ],
]) {
  test("reject " + name, () => {
    const p = JSON.parse(good);
    change(p);
    assert.throws(
      () => verify(JSON.stringify(p, null, 2) + "\n"),
      /Invalid proof/,
    );
  });
}
test("source binding, malformed JSON, duplicate keys, pathological nesting", () => {
  assert.throws(() => verify(good, example("retry")), /different trace/);
  for (const v of [
    "{",
    "null",
    good.replace("{", '{"format":"skew/1",'),
    "[".repeat(60000) + "]".repeat(60000),
  ])
    assert.throws(() => verify(v), /Invalid proof/);
});
test("CLI file and pipe round trip", () => {
  const result = run(["--proof", "examples/checkout.skew"]);
  assert.equal(result.stdout, good);
  assert.equal(result.status, 0);
  assert.equal(
    run(["--verify", "-", "examples/checkout.skew"], result.stdout).status,
    0,
  );
  assert.equal(run(["--verify", "-"], "{}").status, 1);
  assert.match(run(["-"], example("retry")).stdout, /A always first/);
  assert.equal(run(["examples/conflict.skew"]).status, 2);
});
test("CLI help, Jaeger conversion and argument handling", () => {
  assert.match(run(["--help"]).stdout, /--verify/);
  assert.match(
    run(["--jaeger", "2", "examples/jaeger.json"]).stdout,
    /clock c1-cart -2 2/,
  );
  for (const args of [
    [],
    ["--verify", "-", "-"],
    ["--proof"],
    ["--unk"],
    ["x", "y"],
  ])
    assert.equal(run(args).status, 1);
  assert.equal(run(["--verify", "-"], good).status, 0);
  assert.match(run(["--proof", "-"], example("conflict")).stdout, /"cycle"/);
});
test("CLI reports invalid inputs on stderr with no result", () => {
  for (const source of [
    "",
    "a".repeat(65537),
    Buffer.from([0xff]),
    "clock x 1 0",
  ]) {
    const r = run(["-"], source);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /^skew: /);
  }
});
test("maximum-size network, reversed dependency order and late contradiction", () => {
  const src = [
    ...Array.from(
      { length: 48 },
      (_, i) => `clock c${i} 0 ${i ? 100 : 0}\nspan s${i} c${i} 0 0`,
    ),
    ...Array.from({ length: 208 }, (_, i) => `span t${i} c0 0 0`),
    ...Array.from(
      { length: 47 },
      (_, i) => `link s${46 - i}.start s${47 - i}.end 1 1`,
    ),
    ...Array(464).fill("link s0.end s1.start 1 1"),
    "compare s0.start s47.end",
  ].join("\n");
  for (const n of [47, 48]) {
    const source = src + "\nlink s0.start s47.end " + n + " " + n;
    const doc = prove(source);
    verify(doc, source);
    assert.equal("cycle" in JSON.parse(doc), n === 48);
  }
});
