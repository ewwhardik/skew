import test from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { parse, micros } from "../core/trace.ts";
import { solve } from "../core/solve.ts";
import { scan } from "../core/scan.ts";
import { certificate, verify } from "../core/proof.ts";

for (const variant of ["saved", "fresh"]) {
  test(
    "worker round trips: " +
      variant +
      " measured timings contain the known correction",
    () => {
      const src =
        variant === "saved"
          ? readFileSync("examples/worker.skew", "utf8")
          : execFileSync(process.execPath, ["examples/capture.mjs"], {
              timeout: 15000,
              encoding: "utf8",
            });
      const t = parse(src);
      const shift = micros(/shift of ([0-9.]+) ms/.exec(src)[1]);
      const s = solve(t);
      assert.equal(s.kind, "range");
      assert.ok(s.windows[2].low <= -shift && -shift <= s.windows[2].high);
      const corrected = (e) => e.time - (e.clock === 2 ? shift : 0n);
      for (const { from, to, low, high } of t.links) {
        const actual = corrected(to) - corrected(from);
        assert.ok(low <= actual && actual <= high);
      }
      assert.ok(t.b.time > t.a.time);
      assert.ok(s.max.delta <= 0n);
      const audit = scan(t);
      assert.ok(
        audit.contradicted
          .slice()
          .some(({ a, b }) => a.id === t.a.id && b.id === t.b.id),
      );
      verify(certificate(src, s), src);
      // Removing the explanatory comment changes no data or line references.
      assert.deepEqual(solve(parse(src.replace(/^#.*$/m, ""))), s);
    },
  );
}
