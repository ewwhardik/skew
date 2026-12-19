import { createReadStream } from "node:fs";
import { parse, MAX_BYTES, ms } from "./core/trace.ts";
import { solve, verdict, alternatives } from "./core/solve.ts";
import { certificate, verify } from "./core/proof.ts";
import { fromJaeger } from "./core/jaeger.ts";
import { JSON_LIMIT } from "./core/json.ts";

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
Use - for stdin. Gaps are B minus A in milliseconds.
Exit: 0 success, 1 invalid input or proof, 2 contradictory trace.`;

async function main(args: string[]) {
  const [first, second, third] = args;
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
  if (
    !first ||
    (!proof && first.startsWith("--")) ||
    args.length !== (proof ? 2 : 1)
  )
    throw new Error(help);
  const source = await read(proof ? second : first, MAX_BYTES);
  const t = parse(source),
    s = solve(t);
  const report = certificate(source, s);
  verify(report, source);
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
