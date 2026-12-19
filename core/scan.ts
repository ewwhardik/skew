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

export type Bucket = {
  length: number;
  slice: (start?: number, end?: number) => Finding[];
  matching: (test: (event: Event) => boolean) => Bucket;
};
export type Scan = Record<Category, Bucket>;

// All-pairs closure, independently of the proof-producing single-query solver.
// Eliminating the reference vertex gives an initial bound high[j] - low[i]
// for correction[j] - correction[i]. Every pair starts with a finite bound.
export function distances(trace: Trace) {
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

  return d;
}

// Store a count per first endpoint and category. A page is reconstructed
// from just the rows it intersects. No per-pair allocations during indexing.
function index(trace: Trace, d: bigint[][]): Scan {
  const events = [...trace.events.values()].sort((a, b) =>
    Number(a.time - b.time),
  );
  const n = events.length,
    times = events.map((e) => Number(e.time)),
    clocks = events.map((e) => e.clock - 1);
  // The format bounds all readings and corrections below 10^15 ticks.
  // Feasible differences are <2*10^15 and adjusted gaps <4*10^15, so
  // all integer operations in this hot loop fit exactly within 53 bits.
  const limits = d.map((row) => row.map(Number));
  function group(i: number, j: number) {
    const x = clocks[i],
      y = clocks[j],
      gap = times[j] - times[i];
    const low = gap - limits[y][x],
      high = gap + limits[x][y];
    if (gap === 0 ? low > 0 || high < 0 : high <= 0) return 0;
    if (low < 0 && high > 0) return 1;
    if (low !== high && (low === 0 || high === 0)) return 2;
    return 3;
  }
  function build(allowed?: boolean[]): Scan {
    const rows = categories.map(() => new Uint32Array(n + 1));
    for (let i = 0; i < n; i++) {
      for (const counts of rows) counts[i + 1] = counts[i];
      for (let j = i + 1; j < n; j++) {
        if (clocks[i] === clocks[j] || (allowed && !allowed[i] && !allowed[j]))
          continue;
        rows[group(i, j)][i + 1]++;
      }
    }
    function bucket(k: number): Bucket {
      const counts = rows[k];
      return {
        length: counts[n],
        matching: (test) => build(events.map(test))[categories[k]],
        slice(start = 0, end = counts[n]) {
          const found: Finding[] = [];
          for (let i = 0; i < n && counts[i] < end; i++) {
            if (counts[i + 1] <= start || counts[i] === counts[i + 1]) continue;
            let rank = counts[i];
            for (let j = i + 1; j < n && rank < end; j++) {
              if (
                clocks[i] === clocks[j] ||
                (allowed && !allowed[i] && !allowed[j]) ||
                group(i, j) !== k
              )
                continue;
              if (rank++ < start) continue;
              const a = events[i],
                b = events[j],
                gap = b.time - a.time;
              found.push({
                a,
                b,
                low: gap - d[clocks[j]][clocks[i]],
                high: gap + d[clocks[i]][clocks[j]],
              });
            }
          }
          return found;
        },
      };
    }
    return {
      contradicted: bucket(0),
      reversible: bucket(1),
      tiePossible: bucket(2),
      confirmed: bucket(3),
    };
  }
  return build();
}

export function scan(t: Trace) {
  const d = distances(t);
  return d ? index(t, d) : null;
}

export function checkedScan(
  t: Trace,
  proof: Extract<Solution, { kind: "range" }>,
): Scan {
  const d = distances(t);
  if (!d) throw new Error("Scan found a contradiction in a verified trace.");
  const { a, b } = t;
  if (t.events.get(a.id) !== a || t.events.get(b.id) !== b)
    throw new Error("The selected events are missing from the scan.");
  const gap = b.time - a.time;
  if (
    proof.min.delta !== gap - d[b.clock - 1][a.clock - 1] ||
    proof.max.delta !== gap + d[a.clock - 1][b.clock - 1]
  )
    throw new Error("Scan and proof disagree on the selected gap.");
  return index(t, d);
}
