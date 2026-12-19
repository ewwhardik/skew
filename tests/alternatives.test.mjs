import test from "node:test";
import assert from "node:assert/strict";
import { parse, ms } from "../core/trace.ts";
import { alternatives, solve } from "../core/solve.ts";
import { verify, certificate } from "../core/proof.ts";
import { readFileSync } from "node:fs";

const sample = readFileSync("examples/conflict.skew", "utf8");
test("two alternatives restore the round trip independently", () => {
  const t = parse(sample),
    s = solve(t);
  const choices = alternatives(t, s.cycle);
  assert.deepEqual(choices.map((c) => [c.line, c.value, c.slack]).sort(), [
    [7, 0n, 1000n],
    [8, 0n, 1000n],
  ]);
});
test("an impossible negative delay cannot be fixed by allowing clock skew", () => {
  const t = parse(sample.replace("2 41", "2 43"));
  assert.deepEqual(alternatives(t, solve(t).cycle), []);
});
test("two independent contradictions require more than one change", () => {
  const t = parse(sample + "\nlink task.end task.start 0 1");
  assert.deepEqual(alternatives(t, solve(t).cycle), []);
});
test("clock or delay can each explain missing time", () => {
  const t = parse(
    "clock a 0 0\nclock b 0 0\nspan x a 0 1\nspan y b 0 1\nlink x.end y.end 2 4\ncompare x.end y.end",
  );
  assert.deepEqual(
    alternatives(t, solve(t).cycle)
      .map((c) => [c.line, c.side, c.value])
      .sort(),
    [
      [1, "lower", -2000n],
      [2, "upper", 2000n],
      [5, "lower", 0n],
    ],
  );
});
test("brute force every single-bound edit in 300 traces including parallel and self links", () => {
  let seed = 8312;
  const rand = (n) => {
    seed = (Math.imul(22695477, seed) + 1) >>> 0;
    return Math.floor((seed * n) / 2 ** 32);
  };
  const ticks = [-1n, 0n, 1n];
  const pairs = ticks.flatMap((a) => ticks.map((b) => [0n, a, b]));
  function feasible(t, rule, side, n) {
    const holds = (r, x) =>
      x >= (rule === r && side === "lower" ? n : r.low) &&
      x <= (rule === r && side === "upper" ? n : r.high);
    // If a clock alone is relaxed, enumerate all offsets in its extended interval.
    const offsets = [...pairs];
    const i = t.clocks.indexOf(rule) + 1;
    if (i)
      for (let v = 2n; v <= 12n; v++)
        for (const other of ticks) {
          const x = [0n, other, other];
          x[i] = side === "lower" ? -v : v;
          if (holds(rule, x[i])) offsets.push(x);
        }
    return offsets.some((x) =>
      t.links.every((l) =>
        holds(l, l.to.time + x[l.to.clock] - l.from.time - x[l.from.clock]),
      ),
    );
  }
  const e = () => ["x.start", "y.start", "x.end", "y.end"][rand(4)];
  let conflicts = 0;
  for (let i = 0; i < 300; i++) {
    let src =
      "clock a -0.001 0.001\nclock b -0.001 0.001\nspan x a 0 0.002\nspan y b 0 0.001\ncompare x.end y.end";
    for (let k = 1 + rand(4); k > 0; k--) {
      const n = BigInt(rand(5));
      src +=
        "\nlink " +
        e() +
        " " +
        e() +
        " " +
        ms(n) +
        " " +
        ms(n + BigInt(rand(3)));
    }
    const t = parse(src),
      s = solve(t);
    verify(certificate(src, s), src);
    if (s.kind !== "conflict") continue;
    conflicts++;
    const found = [];
    for (const r of [...t.clocks, ...t.links])
      for (const side of ["lower", "upper"]) {
        for (let slack = 1n; slack <= 10n; slack++) {
          const value = side === "lower" ? r.low - slack : r.high + slack;
          if ("from" in r && value < 0n) break;
          if (feasible(t, r, side, value)) {
            found.push({ line: r.line, side, value, slack });
            break;
          }
        }
      }
    assert.deepEqual(
      alternatives(t, s.cycle).sort((a, b) => a.line - b.line),
      found,
      src,
    );
  }
  assert.ok(conflicts > 100);
});
