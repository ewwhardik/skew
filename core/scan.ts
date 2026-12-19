import type { Trace, Event } from "./trace.ts";
import type { Solution } from "./solve.ts";

export const categories = [
  "contradicted",
  "reversible",
  "tiePossible",
  "confirmed",
] as const;
export type Category = (typeof categories)[number];
export type Finding = { a: Event; b: Event; low: bigint; high: bigint };
export type Scan = Record<Category, Finding[]>;

function classify({ a, b, low, high }: Finding): Category {
  // Pair order is chronological by raw reading. If those readings coincide
  // the recorded claim is equality, not an arbitrary tie-break by span ID.
  const impossible = a.time === b.time ? low > 0n || high < 0n : high <= 0n;
  if (impossible) return "contradicted";
  if (low < 0n && high > 0n) return "reversible";
  if (low !== high && (low === 0n || high === 0n)) return "tiePossible";
  return "confirmed";
}

// All-pairs closure, independently of the proof-producing single-query solver.
// Eliminating the reference vertex gives an initial bound high[j] - low[i]
// for correction[j] - correction[i]. Every pair starts with a finite bound.
export function scan(trace: Trace): Scan | null {
  const d = trace.clocks.map((from, i) =>
    trace.clocks.map((to, j) => (i === j ? 0n : to.high - from.low)),
  );
  for (const { from, to, low, high } of trace.links) {
    const i = from.clock - 1,
      j = to.clock - 1,
      observed = to.time - from.time;
    if (high - observed < d[i][j]) d[i][j] = high - observed;
    if (observed - low < d[j][i]) d[j][i] = observed - low;
  }
  for (let k = 0; k < d.length; k++) {
    if (d[k][k] < 0n) return null;
    for (let i = 0; i < d.length; i++) {
      for (let j = 0; j < d.length; j++) {
        const via = d[i][k] + d[k][j];
        if (via < d[i][j]) d[i][j] = via;
      }
    }
  }
  const result: Scan = {
    contradicted: [],
    reversible: [],
    tiePossible: [],
    confirmed: [],
  };
  const events = [...trace.events.values()].sort((a, b) =>
    Number(a.time - b.time),
  );
  for (const [i, a] of events.entries()) {
    for (let j = i + 1; j < events.length; j++) {
      const b = events[j];
      if (a.clock === b.clock) continue;
      const gap = b.time - a.time;
      const pair = {
        a,
        b,
        low: gap - d[b.clock - 1][a.clock - 1],
        high: gap + d[a.clock - 1][b.clock - 1],
      };
      result[classify(pair)].push(pair);
    }
  }
  return result;
}

// Treat the verified single-pair result as a check on the independent scan.
// The UI can select either orientation, even for equal raw timestamps.
export function checkedScan(
  t: Trace,
  proof: Extract<Solution, { kind: "range" }>,
): Scan {
  const result = scan(t);
  if (!result)
    throw new Error("Scan found a contradiction in a verified trace.");
  if (t.a.clock === t.b.clock) return result;
  for (const key of categories) {
    for (const p of result[key]) {
      const direct = p.a === t.a && p.b === t.b;
      if (!direct && !(p.a === t.b && p.b === t.a)) continue;
      if (
        proof.min.delta === (direct ? p.low : -p.high) &&
        proof.max.delta === (direct ? p.high : -p.low)
      )
        return result;
      throw new Error("Scan and proof disagree on the selected gap.");
    }
  }
  throw new Error("The selected events are missing from the scan.");
}
