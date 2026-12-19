import test from "node:test";
import { strict as assert } from "node:assert";
import { readFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { verify, certificate } from "../core/proof.ts";
import { fromJaeger } from "../core/jaeger.ts";
import { parse } from "../core/trace.ts";
import { solve } from "../core/solve.ts";

const src = readFileSync("examples/checkout.skew", "utf8");
const sample = readFileSync("examples/jaeger.json", "utf8");
const proof = certificate(src, solve(parse(src)));
test("Jaeger rejects scalar documents, missing objects and null spans", () => {
  for (const source of [
    "null",
    '{"data":[null]}',
    sample.replace('"processes"', '"ignored"'),
    sample.replace('"spans": [', '"spans": [null,'),
  ])
    assert.throws(() => fromJaeger(source, "1"), /trace|processes|span/);
});
test("JSON transport: spacing, key order and final newline don't change the proof", () => {
  const { format, source, min, max } = JSON.parse(proof);
  assert.equal(
    verify(JSON.stringify({ source, max, min, format }), src).title,
    "Checkout timeout",
  );
  assert.equal(
    verify(proof.replaceAll("\n", "\r\n")).title,
    "Checkout timeout",
  );
});
test("reformat tolerance never accepts duplicate, rounded or fractional proof references", () => {
  const obj = JSON.parse(proof);
  const first = obj.max.path[0];
  for (const ref of [
    first + "e0",
    first + ".000000000000000001",
    "1e999",
    "null",
    "-0",
  ]) {
    const invalid = JSON.stringify(obj).replace(
      '"path":[' + first + ",",
      '"path":[' + ref + ",",
    );
    assert.notEqual(invalid, JSON.stringify(obj));
    assert.throws(() => verify(invalid), /Invalid proof/);
  }
  assert.throws(
    () => verify(proof.replace('"min":', '"m\\u0069n":{}, "min":')),
    /Duplicate/,
  );
});
test("the error identifies the witness or the faulty citation", () => {
  const obj = JSON.parse(proof);
  obj.min.correctionsMs[0] = "1";
  assert.throws(() => verify(JSON.stringify(obj)), /gateway/);
  obj.min.correctionsMs[0] = "0";
  obj.max.path[0] = 1;
  assert.throws(() => verify(JSON.stringify(obj)), /line 1/i);
});
test("Jaeger process names and unrelated tag metadata may be named duration", () => {
  const input = sample
    .replaceAll('"p1"', '"duration"')
    .replace(
      '"data":',
      '"metadata":{"duration":0.234,"startTime":"free text"},"data":',
    );
  assert.equal(fromJaeger(input, "3"), fromJaeger(sample, "3"));
});
test("timestamps cannot hide fractional input behind escapes or rounding", () => {
  for (const token of ["-0", "1.000000000000000001", "1e-999", '"1"']) {
    const invalid = sample.replace(
      '"duration": 16001',
      '"dura\\u0074ion": ' + token,
    );
    assert.notEqual(invalid, sample);
    assert.throws(() => fromJaeger(invalid, "1"), /unsigned/);
  }
});
test("CLI rejects an empty source path instead of silently skipping the source check", () => {
  const r = spawnSync(process.execPath, ["cli.ts", "--verify", "-", ""], {
    input: proof,
    encoding: "utf8",
  });
  assert.equal(r.status, 1);
  assert.equal(r.stdout, "");
});
