import { fromActions } from "./core/actions.ts";
import { createReadStream } from "node:fs";
import { parse, MAX_BYTES, ms } from "./core/trace.ts";
import { solve, verdict, alternatives } from "./core/solve.ts";
import { certificate, verify } from "./core/proof.ts";
import { fromJaeger } from "./core/jaeger.ts";
import { JSON_LIMIT } from "./core/json.ts";
import { checkedScan, categories } from "./core/scan.ts";
import type { Scan } from "./core/scan.ts";

async function read(file: string, limit: number) {
  const chunks: Buffer[] = [];
  let bytes = 0;
  for await (const chunk of file === "-"
    ? process.stdin
    : createReadStream(file)) {
    bytes += chunk.length;
    if (bytes > limit) throw new Error("Input exceeds " + limit + " bytes");
    chunks.push(chunk);
  }
  return new TextDecoder("utf-8", { fatal: true, ignoreBOM: true }).decode(
    Buffer.concat(chunks),
  );
}
const help = `node cli.ts [--proof] TRACE
node cli.ts --verify PROOF [TRACE]
node cli.ts --jaeger RADIUS_MS FILE
node cli.ts --actions FILE
node cli.ts --scan TRACE
Use - for stdin. Gaps are B minus A in milliseconds.
Exit: 0 success, 1 invalid input or proof, 2 contradictory trace.`;

function printScan(result: Scan) {
  const total = categories.reduce((n, c) => n + result[c].length, 0);
  console.log(`${total} cross-clock pairs. First 5 per category, gaps in ms.`);
  for (const category of categories) {
    const pairs = result[category];
    console.log(category + " " + pairs.length);
    for (const { a, b, low, high } of pairs.slice(0, 5)) {
      console.log(
        `  ${a.id} → ${b.id}  recorded ${ms(b.time - a.time)}  feasible [${ms(low)}, ${ms(high)}]`,
      );
    }
  }
}

async function main(args: string[]) {
  const [first, second, third] = args;
  if (first === "--actions" && args.length === 2) {
    process.stdout.write(fromActions(await read(second, JSON_LIMIT)));
    return;
  }
  if (first === "--jaeger" && args.length === 3) {
    process.stdout.write(fromJaeger(await read(third, JSON_LIMIT), second));
    return;
  }
  if (first === "--help" && args.length === 1) {
    console.log(help);
    return;
  }
  if (
    first === "--verify" &&
    second &&
    third !== "" &&
    args.length <= 3 &&
    !(second === "-" && third === "-")
  ) {
    const t = verify(
      await read(second, JSON_LIMIT),
      third ? await read(third, MAX_BYTES) : undefined,
    );
    console.log("Verified: " + t.title);
    return;
  }
  const proof = first === "--proof";
  const scanning = first === "--scan";
  if (
    !first ||
    (!proof && !scanning && first.startsWith("--")) ||
    args.length !== (proof || scanning ? 2 : 1)
  )
    throw new Error(help);
  const source = await read(proof || scanning ? second : first, MAX_BYTES);
  const t = parse(source),
    s = solve(t);
  const report = certificate(source, s);
  verify(report, source);
  if (scanning && s.kind === "range") {
    printScan(checkedScan(t, s));
    return;
  }
  if (proof) process.stdout.write(report);
  else {
    console.log(t.title + " / " + t.a.id + " (A) vs " + t.b.id + " (B)");
    console.log(verdict(s));
    if (s.kind === "range")
      console.log(
        "B - A: [" + ms(s.min.delta) + ", " + ms(s.max.delta) + "] ms",
      );
    else {
      console.log("Contradiction on lines " + s.cycle.map(Math.abs).join(", "));
      for (const c of alternatives(t, s.cycle)) {
        console.log(
          `Possible change: line ${c.line}, ${c.side} bound to ${ms(c.value)} ms`,
        );
      }
    }
  }
  if (s.kind === "conflict") process.exitCode = 2;
}
main(process.argv.slice(2)).catch((error) => {
  console.error("skew: " + error.message);
  process.exitCode = 1;
});
