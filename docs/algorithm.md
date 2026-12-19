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

## Scanning a trace without solving each pair

The scan initializes a C by C matrix directly from clock bounds. An upper bound on x[j] − x[i] is high[j] − low[i]. This is the weight of the two-edge path through the reference. Set the diagonal to zero, tighten entries using every declared link, then use Floyd–Warshall to take the minimum over intermediate clocks. A negative diagonal means the trace contradicts itself.

For every pair of endpoints on different clocks, add the forward bound to the recorded gap for the maximum. Subtract the reverse bound for the minimum. The recorded ordering is impossible when its sign does not occur anywhere in that interval. Zero is its own sign. If the observed relation survives, count the distinct possible signs to distinguish confirmed, two-way and three-way outcomes. Each interval is a separate statement. The witnesses for two pairs can require incompatible settings.

This costs O(C³ + L + N²) time and O(C² + N) auxiliary space for N endpoints. For each first endpoint we store cumulative counts per category. To read a page we skip rows outside the requested ranks, reconstruct the remaining pairs and compute their exact bounds. Filtering rebuilds the counts. At the input limits 4,096 endpoints distributed evenly over 128 clocks yield 8,323,072 cross-clock pairs. The selected comparison is checked against its proof-producing solution. Small-network tests compare every pair with enumeration.

The matrix uses bigint. Each timestamp and each feasible clock correction has magnitude below 10¹⁵ ticks. Differences are below 2 × 10¹⁵ and adjusted gaps below 4 × 10¹⁵, safely inside the exact integer range of binary64. The scan uses this fact for classification. Returned bounds always use bigint.

## Comparing a set of candidate events

The [event picker](../core/investigate.ts) computes one closure, holds one endpoint fixed and substitutes each candidate for the other. For recorded gap g and ordered clocks a,b it returns [g − D(b,a), g + D(a,b)]. This takes O(C³ + L + N) time. The preview always reports B minus A even when choosing A. Selecting an event sends the pair through the independent proof-producing solver.

A rule experiment works in the opposite direction. It keeps the pair fixed and removes a chosen set of constraints. Every feasible assignment from the original remains feasible, so neither extreme can move inward. We preserve the excluded lines as comments in the hypothetical trace, solve again, and verify the resulting certificate against that exact text. Conflicts may disappear or persist. Relaxation alone cannot introduce a new contradiction. A rule appearing in one proof may be redundant if another equally tight path exists.

## Which measurement would settle the order?

Suppose the order is ambiguous. A new measurement could pin the correction of clock k to an integer m within its feasible window. This adds edges 0 → k with weight m and k → 0 with weight −m. A shortest simple path can use at most one new edge. To guarantee that A precedes B, the lower gap g − D(b,a) must be at least one tick. The two new routes from b to a have lengths

- D(b,0) + m + D(k,a)
- D(b,k) − m + D(0,a)

At least one must be at most g − 1. Solve each inequality for m and intersect with the feasible window. Reverse the pair for the other direction. The result covers every single feasible clock reading that forces a strict order. A measurement with an error interval contained in such a range suffices too. The [planner](../core/calibrate.ts) checks all clocks, including clocks outside the comparison. The [oracle](../tests/solve.test.mjs) groups feasible assignments by each individual reading and checks the predicted outcomes.

For checkout, ledger ≥ +2.001 ms forces payments ≥ −7.999 ms because the last hop into the ledger allows at most 56 ms against a recorded 46 ms. The timeout therefore leads by at least 0.001 ms. A preview changes a **copy** of the input and exports its own proof. This proves a conditional implication. An operator would still have to obtain that measurement.

## Clock segments

A shift is a difference constraint directly on the corrections. Drift between two increasing recorded readings t₁ and t₂ limits the absolute change in correction to floor((t₂ − t₁) × ppm / 1,000,000) ticks. We use elapsed **recorded** time as the denominator. The floor is exact because corrections are integer ticks. For 60 seconds at 50 ppm this gives ±3 ms. A clock jump of +100 ms reduces the next correction by 100 ms. A separate sample segment permits another ±2 ms without changing earlier readings. These are explicit constraints between segments. No drift can occur inside a single span.

## Measured example

In [worker.skew](../examples/worker.skew), call 1 returned at 4.104 ms, yet its worker completion reads 13.885 ms. The recorded difference is +9.781 ms. Call 2 constrains the same worker clock. Its send time and the worker start require a correction of at least 4.232 − 14.345 = −10.113 ms. The worker end and reply require at most 4.918 − 14.772 = −9.854 ms. Substituting these limits gives [−0.332, −0.073] ms for call 1. The known correction, −9.918 ms, lies inside. The true end preceded the reply by 0.137 ms.

## Finding a possible measurement error

Any one-bound relaxation capable of fixing the trace must touch the displayed negative cycle. For each candidate edge u → v, remove it and search from v. Every vertex stays reachable because a simple path from v never returns to v. A remaining negative cycle eliminates this candidate. Otherwise the least allowed replacement weight is −D(v, u). A smaller value would recreate a negative cycle, and that value suffices because every new cycle must use the restored edge. Convert back to the line's units and reject negative delays or out-of-range values. Signed shifts can be negative. A drift rate changes two bounds together, so the diagnostic holds these rates fixed. Different candidates are alternatives. They cannot identify which measurement was actually wrong.

## Cost and limits

With C clocks and L timing rules the graph has V = C + 1 vertices and E = 2(C + L) edges. Four Bellman–Ford searches cost O(VE) time and O(V + E) auxiliary space. Checking potential relaxations on a cycle takes at most V additional searches, O(V²E) worst case. A replay after solving uses O(V) arithmetic. The graph has at most 129 vertices and 8,448 edges. The UI recomputes chart layout from the spans. Very short spans can be narrower than a pixel, so use the event lists or inspect a span for exact times.

## Review path

1. Follow a clock and a link through [trace.ts](../core/trace.ts) and [solve.ts](../core/solve.ts).
2. Walk the two checkout histories in the table. Change the payment clock bounds and predict which endpoint changes.
3. Compare [proof.ts](../core/proof.ts) with the [substitution oracle](../tests/solve.test.mjs). The checker needs only two complete assignments and two short arguments. The oracle enumerates small domains independently.
4. Follow the same parsed data through [the editor](../web/editor.tsx), [timeline](../web/chart.tsx) and [evidence panel](../web/evidence.tsx). Only the pair selection changes the comparison. Replay changes the displayed assignment, leaving the evidence fixed.
