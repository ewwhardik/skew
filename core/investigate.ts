import { parse } from "./trace.ts";
import type { Trace } from "./trace.ts";
import { solve } from "./solve.ts";
import { distances } from "./scan.ts";
import { certificate, verify } from "./proof.ts";

// One closure answers every candidate comparison with the fixed endpoint,
// including same-clock pairs. The sign is always B minus A, even when editing A.
export function candidates(t: Trace, replace: "a" | "b") {
  const d = distances(t);
  if (!d)
    throw new Error("Resolve conflicting evidence before comparing events.");
  const labels = new Map(t.spans.map((span) => [span.id, span.label]));
  return Array.from(t.events.values(), (event) => {
    const a = replace === "a" ? event : t.a,
      b = replace === "b" ? event : t.b;
    const observed = b.time - a.time;
    const low = observed - d[b.clock - 1][a.clock - 1],
      high = observed + d[a.clock - 1][b.clock - 1];
    const label = labels.get(event.id.split(".")[0])!;
    const clock = t.clocks[event.clock - 1].name;
    const order =
      low > 0n
        ? "A first"
        : high < 0n
          ? "B first"
          : low === high
            ? "Tie"
            : low === 0n
              ? "A or tie"
              : high === 0n
                ? "B or tie"
                : "Either order";
    return { event, label, clock, low, high, order };
  });
}

// Keep line numbers stable for the original proof. Comments in the new source
// retain what was left out and flag the exported scenario on reimport.
export function omitRules(source: string, omit: ReadonlySet<number>) {
  const t = parse(source);
  const rules = new Set(t.links.map((l) => l.line));
  const lines = source.split("\n");
  for (const line of omit) {
    if (!rules.has(line)) throw new Error("Only timing rules may be excluded.");
    const original = lines[line - 1];
    lines[line - 1] =
      "# HYPOTHETICAL omitted " +
      original.trim().split(/\s+/).join(" ") +
      (original.endsWith("\r") ? "\r" : "");
  }
  const text = lines.join("\n");
  const result = solve(parse(text));
  const proof = certificate(text, result);
  verify(proof, text);
  return { text, result, proof };
}
