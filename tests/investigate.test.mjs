import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { parse, withPair } from "../core/trace.ts";
import { solve } from "../core/solve.ts";
import { candidates, omitRules } from "../core/investigate.ts";
import { verify } from "../core/proof.ts";

const load = (name) => readFileSync("examples/" + name + ".skew", "utf8");
for (const name of [
  "checkout",
  "worker",
  "retry",
  "tie",
  "ci",
  "drift",
  "incident",
]) {
  test(
    "event previews agree with direct proof-producing queries for " + name,
    () => {
      const source = load(name);
      const t = parse(source);
      for (const side of ["a", "b"]) {
        const list = candidates(t, side);
        assert.equal(list.length, t.events.size);
        for (const { event, low, high, order } of list) {
          const direct = solve(
            parse(
              withPair(
                source,
                side === "a" ? event.id : t.a.id,
                side === "b" ? event.id : t.b.id,
              ),
            ),
          );
          assert.deepEqual([low, high], [direct.min.delta, direct.max.delta]);
          if (low === 0n && high === 0n) assert.equal(order, "Tie");
        }
      }
    },
  );
}
test("event previews distinguish the two possible one-sided ties", () => {
  const t = parse(
    "clock a 0 0\nclock b 0 1\nspan x a 0 0\nspan y b 0 0\ncompare x.start x.end",
  );
  assert.equal(candidates(t, "a").at(-1).order, "B or tie");
  assert.equal(candidates(t, "b").at(-1).order, "A or tie");
  assert.throws(() => candidates(parse(load("conflict")), "a"), /conflicting/);
});
test("for every subset of checkout rules the exact range can only expand", () => {
  const src = load("checkout").replaceAll("\n", "\r\n");
  const t = parse(src),
    s = solve(t);
  for (let mask = 0; mask < 32; mask++) {
    const lines = new Set(
      t.links.filter((_, i) => mask & (1 << i)).map((l) => l.line),
    );
    const { text, proof, result } = omitRules(src, lines);
    assert.equal(verify(proof, text).links.length, 5 - lines.size);
    assert.ok(
      result.min.delta <= s.min.delta && result.max.delta >= s.max.delta,
    );
    assert.equal(text.split("\r\n").length, src.split("\r\n").length);
    if (mask === 31)
      assert.deepEqual([result.min.delta, result.max.delta], [-34000n, 44000n]);
    if (mask) assert.throws(() => verify(proof, src));
  }
});
test("only timing evidence may be omitted, including under a contradiction", () => {
  const conflict = load("conflict");
  for (const line of [0, -1, 1, 2, 4, 6, 9, 1.5, 400000])
    assert.throws(() => omitRules(conflict, new Set([line])), /Only timing/);
  assert.equal(omitRules(conflict, new Set()).result.kind, "conflict");
  assert.equal(omitRules(conflict, new Set([7])).result.kind, "range");
  const drift = load("drift").trimEnd();
  const lines = new Set(parse(drift).links.map((l) => l.line));
  const trial = omitRules(drift, lines);
  assert.equal(verify(trial.proof).links.length, 0);
  assert.equal(trial.text.endsWith("\n"), false);
});
