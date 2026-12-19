import type { Bound, Solution } from "./solve.ts";
import { ms, parse } from "./trace.ts";
import type { Trace } from "./trace.ts";
import { record, readIntegerDocument } from "./json.ts";

function pack({ delta, offsets, path }: Bound) {
  return { gapMs: ms(delta), correctionsMs: offsets.slice(1).map(ms), path };
}
export function certificate(source: string, s: Solution) {
  const evidence =
    s.kind === "conflict"
      ? { cycle: s.cycle }
      : { min: pack(s.min), max: pack(s.max) };
  return (
    JSON.stringify({ format: "skew/1", source, ...evidence }, null, 2) + "\n"
  );
}

function requireProof(
  condition: unknown,
  reason = "Malformed certificate.",
): asserts condition {
  if (!condition) throw new Error("Invalid proof: " + reason);
}
function decimal(value: unknown) {
  requireProof(
    typeof value === "string" &&
      /^-?(0|[1-9]\d{0,15})(\.\d{1,3})?$/.test(value),
  );
  const [integer, fraction = ""] = value.split(".");
  const exact = BigInt(integer + fraction.padEnd(3, "0"));
  requireProof(ms(exact) === value);
  return exact;
}

// The UI presents the same inequalities checked here. Reconstruct them
// from the cited input lines without importing the search algorithm.
export function inequality(t: Trace, ref: number) {
  requireProof(Number.isSafeInteger(ref) && ref !== 0);
  const line = Math.abs(ref);
  const link = t.links.find((l) => l.line === line);
  const clock = t.clocks.findIndex((c) => c.line === line);
  const rule = link ?? t.clocks[clock];
  requireProof(rule, "No bound on line " + line + ".");
  const x = link ? link.from.clock : 0,
    y = link ? link.to.clock : clock + 1;
  const recorded = link ? link.to.time - link.from.time : 0n;
  return ref > 0
    ? { from: x, to: y, limit: rule.high - recorded }
    : { from: y, to: x, limit: recorded - rule.low };
}

function chain(t: Trace, refs: unknown, start?: number, end?: number) {
  requireProof(Array.isArray(refs) && refs.length <= t.clocks.length + 1);
  let first = start,
    cursor = start,
    total = 0n;
  for (const ref of refs) {
    const { from, to, limit } = inequality(t, ref);
    first ??= from;
    requireProof(
      cursor === undefined || cursor === from,
      "Disconnected path at line " + Math.abs(ref) + ".",
    );
    cursor = to;
    total += limit;
  }
  requireProof(cursor === (end ?? first), "Path ends on the wrong clock.");
  return total;
}

function fields(
  value: unknown,
  keys: string[],
): asserts value is Record<string, unknown> {
  requireProof(
    record(value) &&
      Object.keys(value).length === keys.length &&
      keys.every((key) => Object.hasOwn(value, key)),
    "Expected fields " + keys.join(", ") + ".",
  );
}
function checkBound(t: Trace, b: unknown, upper: boolean) {
  fields(b, ["correctionsMs", "gapMs", "path"]);
  const values = b.correctionsMs;
  requireProof(Array.isArray(values) && values.length === t.clocks.length);
  const x = [0n, ...values.map(decimal)];
  t.clocks.forEach((c, i) =>
    requireProof(
      c.low <= x[i + 1] && x[i + 1] <= c.high,
      "Correction outside bounds for " + c.name + ".",
    ),
  );
  for (const l of t.links) {
    const gap = l.to.time + x[l.to.clock] - l.from.time - x[l.from.clock];
    requireProof(
      l.low <= gap && gap <= l.high,
      "Delay violates line " + l.line + ".",
    );
  }
  const { a, b: event } = t;
  const diff = x[event.clock] - x[a.clock];
  requireProof(
    decimal(b.gapMs) === event.time - a.time + diff,
    "Gap does not match witness.",
  );
  requireProof(
    upper
      ? chain(t, b.path, a.clock, event.clock) === diff
      : chain(t, b.path, event.clock, a.clock) === -diff,
    "Path weight does not establish the bound.",
  );
}

export function verify(text: string, expected?: string) {
  let doc: unknown;
  try {
    doc = readIntegerDocument(text);
  } catch (error) {
    throw new Error("Invalid proof: " + (error as Error).message);
  }
  requireProof(
    record(doc) && doc.format === "skew/1" && typeof doc.source === "string",
  );
  if (expected !== undefined && expected !== doc.source)
    throw new Error("Proof belongs to a different trace");
  const t = parse(doc.source);
  if (Object.hasOwn(doc, "cycle")) {
    fields(doc, ["cycle", "format", "source"]);
    requireProof(chain(t, doc.cycle) < 0n, "Cycle must have negative weight.");
  } else {
    fields(doc, ["format", "max", "min", "source"]);
    checkBound(t, doc.min, false);
    checkBound(t, doc.max, true);
  }
  return t;
}
