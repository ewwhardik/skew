import type { Trace } from "./trace.ts";
import { distances } from "./scan.ts";

export type Measurement = {
  index: number;
  first: "A" | "B";
  low: bigint;
  high: bigint;
};

// For an ambiguous comparison, find every subinterval of a single clock's
// feasible window on which a measurement would force one strict order.
export function calibrate(t: Trace): Measurement[] {
  const d = distances(t);
  if (!d) return [];
  const a = t.a.clock - 1,
    b = t.b.clock - 1,
    gap = t.b.time - t.a.time;
  const min = gap - d[b][a],
    max = gap + d[a][b];
  if (min > 0n || max < 0n || min === max) return [];
  // Recover distances to and from the reference after its elimination.
  const windows = t.clocks.map((c, i) => {
    let low = c.low,
      high = c.high;
    t.clocks.forEach((v, j) => {
      const floor = v.low - d[i][j],
        ceil = v.high + d[j][i];
      if (floor > low) low = floor;
      if (ceil < high) high = ceil;
    });
    return { low, high };
  });
  const choices: Measurement[] = [];
  windows.forEach(({ low, high }, index) => {
    // Pinning x[index]=m adds ref->index (m) and index->ref (-m).
    // A shortest simple path uses at most one of these two new edges.
    const force = (u: number, v: number, g: bigint, first: "A" | "B") => {
      // Require corrected v - u >= 1 tick. One of the two
      // shortcuts must reduce D(v,u) to at most g-1.
      const upper = g - 1n + windows[v].low - d[index][u];
      const lower = 1n - g + d[v][index] + windows[u].high;
      if (upper >= low) choices.push({ index, first, low, high: upper });
      if (lower <= high) choices.push({ index, first, low: lower, high });
    };
    force(a, b, gap, "A");
    force(b, a, -gap, "B");
  });
  return choices;
}
