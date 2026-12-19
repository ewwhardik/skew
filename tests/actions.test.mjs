import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { fromActions } from "../core/actions.ts";
import { parse } from "../core/trace.ts";
import { solve } from "../core/solve.ts";
import { certificate, verify } from "../core/proof.ts";
const raw = readFileSync("examples/jobs.json", "utf8");
const expected = readFileSync("examples/ci.skew", "utf8");
test("real workflow job timestamps produce the checked-in example, including CLI stdin", () => {
  assert.equal(fromActions(raw), expected);
  assert.equal(
    execFileSync(process.execPath, ["cli.ts", "--actions", "-"], {
      encoding: "utf8",
      input: raw,
    }),
    expected,
  );
  const s = solve(parse(expected));
  assert.deepEqual([s.min.delta, s.max.delta], [7000001n, 8999999n]);
  verify(certificate(expected, s), expected);
});
test("the same second admits zero duration but never negative job duration", () => {
  const job = JSON.parse(raw).jobs[0];
  job.completed_at = job.started_at;
  const t = parse(fromActions(JSON.stringify({ total_count: 1, jobs: [job] })));
  const s = solve(t);
  assert.deepEqual([s.min.delta, s.max.delta], [-999999n, 0n]);
});
for (const [title, fn] of Object.entries({
  pagination: (d) => d.total_count++,
  "null job": (d) => (d.jobs[0] = null),
  "in progress": (d) => (d.jobs[0].completed_at = null),
  reversed: (d) => (d.jobs[0].started_at = "2027-01-01T00:00:00Z"),
  "bad date": (d) => (d.jobs[0].started_at = "2026-02-30T12:00:00Z"),
  "mixed run": (d) => d.jobs[2].run_id++,
  "duplicate id": (d) => (d.jobs[1].id = d.jobs[0].id),
  "unsafe id": (d) => (d.jobs[0].id = 2 ** 60),
  "invalid name": (d) => (d.jobs[0].name = "test\nclock x 0 0"),
  "empty response": (d) => {
    d.total_count = 0;
    d.jobs = [];
  },
  "too many jobs": (d) => {
    d.jobs = Array(65).fill(d.jobs[0]);
    d.total_count = 65;
  },
})) {
  test("jobs reject " + title, () => {
    const doc = JSON.parse(raw);
    fn(doc);
    assert.throws(() => fromActions(JSON.stringify(doc)));
  });
}
