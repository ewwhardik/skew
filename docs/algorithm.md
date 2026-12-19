# How Skew proves an ordering

## From timestamps to inequalities

Each clock has an unknown integer correction x measured in microseconds. Actual time equals recorded time plus x. The reference vertex has correction zero. A clock interval [l, h] adds two inequalities, x ≤ h and −x ≤ −l.

For a link from clock u to clock v with recorded difference d and measured delay [l, h], the corrected delay is d + x[v] − x[u]. Rearranging gives two edges.

| Edge | Weight | Source citation |
| --- | --- | --- |
| u → v | h − d | Positive line number, upper bound |
| v → u | d − l | Negative line number, lower bound |

An edge u → v of weight w means x[v] − x[u] ≤ w. Adding inequalities along a path cancels the intermediate corrections. A negative cycle demands 0 ≤ a negative number, so the input is impossible.

This is a simple temporal network. The [distance-graph literature](https://cdn.aaai.org/AAAI/2002/AAAI02-071.pdf) describes the shortest-path interpretation. [Jaeger's clock skew discussion](https://github.com/jaegertracing/jaeger/issues/961) illustrates why it matters to distinguish recorded and adjusted time. Skew combines explicit uncertainty, interactive counterexamples and a portable certificate.

## Why the extrema are exact

Bellman–Ford from the reference reaches every clock because all clocks have finite bounds. If the Vth pass still relaxes an edge, walk V predecessors to enter a negative cycle, then return the cycle in forward order.

Otherwise, let D(u, v) be the shortest distance from u to v. For event clocks a and b and recorded gap g, every feasible corrected gap lies between g − D(b, a) and g + D(a, b). To attain the upper endpoint choose x[i] = D(a, i) − D(a, reference). The shortest path inequality makes every edge hold, and x[b] − x[a] equals D(a, b). Use b as the root for the lower endpoint. Distances from and to the reference give the upper and negated lower clock windows. Reversing all edges finds all return distances in one search.

### Checkout by hand

In [checkout.skew](../examples/checkout.skew), A occurs at 204 ms on the fixed gateway. B reads 212 ms on payments. The observed difference is +8 ms.

- Inventory can be as early as −16 ms. The recorded delay from stock end to charge start is 16 ms, and the minimum is 4 ms. Payments can move at most 12 ms earlier than inventory. Hence its correction is at least −28 ms, making the gap at least −20 ms.
- The first three links cap checkout at +10 ms, inventory at 8 ms later than checkout and payments at 14 ms later than inventory. Thus payments is at most +32 ms and the gap is at most +40 ms.

| History | Gateway | Checkout | Inventory | Payments | Ledger | B − A |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Minimum | 0 | −4 | −16 | −28 | −18 | −20 |
| Maximum | 0 | 10 | 18 | 32 | 26 | +40 |

Every entry is in ms. Substitution checks all five links, including the two unused by the upper-bound argument. This is the difference between a bound and an attainable bound.

## Every slider position has a witness

For a desired integer gap inside the interval, interpolate the two endpoint correction vectors using the exact rational fraction of the interval traversed. A convex combination preserves every linear inequality. Now floor each coordinate. For an integer w, p ≤ q + w implies floor(p) ≤ floor(q) + w. Both inequalities encoding the target gap are preserved too. JavaScript bigint division truncates toward zero, so a negative nonzero remainder needs one extra subtraction. If the interval is a point, reuse its witness.

## What a second machine checks

The JSON certificate carries the original trace and either two extremal assignments with signed input lines or a negative cycle. The checker in [proof.ts](../core/proof.ts) validates shape and encoding, substitutes every clock and link, checks the gap and walks each cited chain. The chain must start and end on the right clocks and its weight must equal the claimed correction difference. A cycle must close and sum to less than zero. This check never computes shortest paths. Intermediate replays and suggested edits are outside the certificate.

## Finding a possible measurement error

Any one-bound relaxation capable of fixing the trace must touch the displayed negative cycle. For each candidate edge u → v, remove it and search from v. Every vertex stays reachable because a simple path from v never returns to v. A remaining negative cycle eliminates this candidate. Otherwise the least allowed replacement weight is −D(v, u). A smaller value would recreate a negative cycle, and that value suffices because every new cycle must use the restored edge. Convert back to the line's units and reject negative delays or out-of-range values. Different candidates are alternatives. They cannot identify which measurement was actually wrong.

## Cost and limits

With C clocks and L links the graph has V = C + 1 vertices and E = 2(C + L) edges. Four Bellman–Ford searches cost O(VE) time and O(V + E) auxiliary space. Checking potential relaxations on a cycle takes at most V additional searches, O(V²E) worst case. A replay after solving uses O(V) arithmetic. The graph has at most 49 vertices and 1,120 edges. The UI recomputes chart layout from the spans. Very short spans can be narrower than a pixel, so use the event lists or inspect a span for exact times.

## Review path

1. Follow a clock and a link through [trace.ts](../core/trace.ts) and [solve.ts](../core/solve.ts).
2. Walk the two checkout histories in the table. Change the payment clock bounds and predict which endpoint changes.
3. Compare [proof.ts](../core/proof.ts) with the [substitution oracle](../tests/solve.test.mjs). The checker needs only two complete assignments and two short arguments. The oracle enumerates small domains independently.
4. Follow the same parsed data through [the editor](../web/editor.tsx), [timeline](../web/chart.tsx) and [evidence panel](../web/evidence.tsx). Only the pair selection changes the comparison. Replay changes the displayed assignment, leaving the evidence fixed.
