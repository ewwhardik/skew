import type { Trace } from "./trace.ts";

// Edge u -> v with weight w means correction[v] - correction[u] <= w.
// A positive reference means the source line's upper bound, a negative one its lower.
type Edge = { u: number; v: number; w: bigint; ref: number };
function edgesOf(t: Trace) {
  const edges: Edge[] = [];
  t.clocks.forEach(({ low, high, line }, i) => {
    edges.push(
      { u: 0, v: i + 1, w: high, ref: line },
      { u: i + 1, v: 0, w: -low, ref: -line },
    );
  });
  for (const { from, to, low, high, line } of t.links) {
    const delta = to.time - from.time;
    edges.push(
      { u: from.clock, v: to.clock, w: high - delta, ref: line },
      { u: to.clock, v: from.clock, w: delta - low, ref: -line },
    );
  }
  return edges;
}

function shortest(size: number, edges: Edge[], root: number) {
  const d: Array<bigint | undefined> = Array(size),
    prev: Edge[] = [];
  d[root] = 0n;
  let last = -1;
  for (let pass = 0; pass < size; pass++) {
    last = -1;
    for (const e of edges) {
      const from = d[e.u],
        to = d[e.v];
      if (from !== undefined && (to === undefined || from + e.w < to)) {
        d[e.v] = from + e.w;
        prev[e.v] = e;
        last = e.v;
      }
    }
    if (last === -1) break;
  }
  // All callers select a root from which every vertex is reachable.
  return { d: d as bigint[], prev, last };
}

function path(prev: Edge[], root: number, end: number) {
  const refs: number[] = [];
  for (let v = end; v !== root; v = prev[v].u) refs.push(prev[v].ref);
  return refs.reverse();
}

export type Bound = { delta: bigint; offsets: bigint[]; path: number[] };
export type Solution =
  | { kind: "conflict"; cycle: number[] }
  | {
      kind: "range";
      min: Bound;
      max: Bound;
      windows: { low: bigint; high: bigint }[];
    };

export function solve(t: Trace): Solution {
  const size = t.clocks.length + 1,
    edges = edgesOf(t);
  const ref = shortest(size, edges, 0);
  if (ref.last !== -1) {
    // The final relaxation may be downstream. Walking n predecessors reaches the cycle.
    let v = ref.last;
    for (let i = 0; i < size; i++) v = ref.prev[v].u;
    const e = ref.prev[v];
    return { kind: "conflict", cycle: [...path(ref.prev, v, e.u), e.ref] };
  }
  const { a, b } = t;
  function bound(root: number, end: number): Bound {
    const { d, prev } = shortest(size, edges, root);
    // Shortest distances themselves satisfy all inequalities. Translating by d[0]
    // pins the reference and leaves every pairwise difference unchanged.
    const offsets = d.map((x) => x - d[0]);
    return {
      delta: b.time - a.time + offsets[b.clock] - offsets[a.clock],
      offsets,
      path: path(prev, root, end),
    };
  }
  const reverse = shortest(
    size,
    edges.map((e) => ({ ...e, u: e.v, v: e.u })),
    0,
  );
  const windows = ref.d.map((high, i) => ({ low: -reverse.d[i], high }));
  return {
    kind: "range",
    min: bound(b.clock, a.clock),
    max: bound(a.clock, b.clock),
    windows,
  };
}

// Integer interpolation must floor negative coordinates too. Rounding every
// coordinate down preserves x <= y + k for integer k, including the target gap.
export function replay(s: Extract<Solution, { kind: "range" }>, delta: bigint) {
  const { min, max } = s;
  if (delta < min.delta || delta > max.delta)
    throw new RangeError("Gap outside feasible interval");
  const width = max.delta - min.delta;
  if (!width) return min.offsets;
  return min.offsets.map((x, i) => {
    const n = x * (max.delta - delta) + max.offsets[i] * (delta - min.delta);
    return n / width - (n % width < 0n ? 1n : 0n);
  });
}

export function verdict(s: Solution) {
  if (s.kind === "conflict") return "Conflicting evidence";
  const a = s.min.delta,
    b = s.max.delta;
  if (a > 0n) return "A always first";
  if (b < 0n) return "B always first";
  if (a === b) return "Always simultaneous";
  if (a === 0n) return "A first or tied";
  if (b === 0n) return "B first or tied";
  return "Order uncertain";
}

// A single inequality can resolve a contradiction only if it lies on this
// negative cycle. Without u -> v, every vertex remains reachable from v:
// a simple path starting at v never uses an edge back into v.
export function alternatives(t: Trace, cycle: number[]) {
  const edges = edgesOf(t);
  return cycle.flatMap((ref) => {
    // A rate couples two bounds. Diagnostics only suggest independently
    // editable clock, delay and shift bounds, keeping measured rates fixed.
    if (t.links.some((l) => l.line === Math.abs(ref) && l.kind === "drift"))
      return [];
    const e = edges.find((edge) => edge.ref === ref)!;
    const rest = shortest(
      t.clocks.length + 1,
      edges.filter((edge) => edge !== e),
      e.v,
    );
    if (rest.last !== -1) return [];
    // Reinstating the edge cannot make a negative cycle exactly when
    // its new weight plus the shortest return path is nonnegative.
    const slack = -rest.d[e.u] - e.w;
    const line = Math.abs(ref);
    const link = t.links.find((l) => l.line === line);
    const rule = link ?? t.clocks.find((c) => c.line === line)!;
    const value = ref < 0 ? rule.low - slack : rule.high + slack;
    if (
      (link?.kind === "link" && value < 0n) ||
      value < -999999999999999n ||
      value > 999999999999999n
    )
      return [];
    return [{ line, side: ref < 0 ? "lower" : "upper", value, slack }];
  });
}
