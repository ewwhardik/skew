# Skew

**Code Olympics Winter 2026 · Precision** · [Open the interactive demo](https://ewwhardik.github.io/skew/) · [How the proof works](docs/algorithm.md)

**Did we capture a payment before the request timed out?** The gateway logged a timeout at 204 ms. The payment service finished at 212 ms. A retry looks reasonable until you realize the machines use different clocks.

Skew proves the tightest possible gap under the supplied clock and network bounds. In the [checkout trace](examples/checkout.skew), capture could have finished **20 ms before** the timeout or **40 ms after**. Both histories fit every recorded timestamp and every declared link. Skew lets you replay either history, try a tie and export a proof that another machine can check offline.

[![Skew showing the five checkout services, clock corrections and event comparison](docs/checkout.png)](https://ewwhardik.github.io/skew/)

## Run and test

Use Node **22.18+** with native TypeScript support, preferably Node 24 or 26. Run these commands from the repository root.

```sh
npm test
node cli.ts examples/checkout.skew
```

The Precision suite and CLI use only Node built-ins. They run directly in a fresh checkout without installing packages. For the **entire suite including the browser** in one command, run

```sh
npm run judge
```

This installs locked dependencies, uses local Chrome if available or downloads Playwright Chromium, then runs the Precision tests, type check, build and browser tests. It requires network access for installation and a machine capable of running Chrome. On minimal Linux images install the browser runtime dependencies with `npx playwright install --with-deps chromium` after `npm ci`.

To run the UI locally, use `npm ci` followed by `npm start` and visit [localhost](http://127.0.0.1:4173). Or run `npm run build` and open `dist/index.html` directly. That one file contains the application, icons, fonts, examples and dependency notices. Trace analysis happens locally. No account, backend or API key is required.

## Try to break it

Start with **Scan pairs**. Of 40 cross-clock endpoint pairs in Checkout timeout, exactly one can reverse. Select that pair to inspect it. In Duplicate retry, three recorded orderings are impossible. Each finding opens the same comparison and proof tools as a manual selection.

1. In the [demo](https://ewwhardik.github.io/skew/), switch to **Recorded**. The observed gap is +8 ms. Select **−20 ms**, **Tie**, then **+40 ms**. The offsets change while durations stay fixed. Stripes show the extent a span can occupy across all feasible settings.
2. Click a span to inspect its endpoints, or change either event below the chart. Compare the start and end of one span. Its clock error cancels completely.
3. Select **View proof** to see exactly which input lines bound the answer. **Export proof** downloads a self-contained JSON file including the trace and comments. Review sensitive data before sharing.
4. Open the title menu and select **Impossible handoff**. A 39 ms task and two mandatory 1 ms hops cannot fit inside a 40 ms call. Inspect the contradiction to see the smallest changes that would restore consistency. Skew never applies those changes automatically.
5. In **Edit trace**, try a duplicate ID, a reversed interval or `1.0001`. A failed edit keeps the previous working trace.

| Example | Expected result for B − A |
| --- | --- |
| [Checkout timeout](examples/checkout.skew) | −20 to +40 ms, either order or a tie |
| [Duplicate retry](examples/retry.skew) | +52 to +80 ms, A always first |
| [Photo finish](examples/tie.skew) | Exactly 0 ms despite different clock readings |
| [Impossible handoff](examples/conflict.skew) | No feasible history, lines 7 and 8 contradict each other |
| [Worker round trips](examples/worker.skew) | A measured exchange with an injected offset. Recorded +9.781 ms, feasible −0.332 to −0.073 ms |

### Test a known answer on your own machine

```sh
node examples/capture.mjs | node cli.ts --scan -
```

[The experiment](examples/capture.mjs) measures three actual round trips to a local Node worker. The parent and worker sample a shared monotonic timer. Then it adds a constant to the worker readings so the received reply appears to precede the start of its task. The input supplies only broad clock bounds and the fact that each message took between zero and the whole round trip. The shift is disclosed in a comment. [The test](tests/capture.test.mjs) checks the known correction against the inferred window and repeats the analysis without the comment. Exact timings vary.

## CLI

```sh
node cli.ts --proof examples/checkout.skew > proof.json
node cli.ts --verify proof.json examples/checkout.skew
node cli.ts --proof examples/checkout.skew | node cli.ts --verify -
node cli.ts --jaeger 1.25 examples/jaeger.json
node cli.ts --scan examples/retry.skew
node cli.ts examples/conflict.skew
```

Use `-` for stdin. The optional original trace in `--verify` requires an exact source match including line endings. Without it, verification concerns the embedded evidence. JSON spacing, key order and final newline may change. Duplicate keys, noninteger citation literals and rounded line references are rejected. Keep redirected files in UTF-8 without a BOM. Older Windows PowerShell versions may re-encode output. Use PowerShell 7.4+ or the browser download in that case.

`--scan` checks all unordered pairs on different clocks and prints counts plus the first five examples per category. The browser lists all findings with search and pagination. Both order endpoints by recorded time and break ties by input order. The recorded relation can be **ruled out**, **reversible** (both strict orders and a tie), a **possible tie** (one strict order and a tie), or **confirmed** for every feasible assignment. Ruled out takes precedence. Pairwise possibilities need not hold simultaneously. The exported proof covers the selected pair or the conflict.

Exit **0** means success, including verification of a valid contradiction. Exit **1** means invalid input, invalid proof or I/O failure. Exit **2** means analysis found conflicting evidence. In that case `--proof` still writes a contradiction certificate.

## Trace format

A small text format keeps assumptions visible. Every timestamp, correction and delay is in **milliseconds**, with at most three fractional digits. A correction is **added** to a timestamp. Endpoints and interval bounds are inclusive.

```text
title Read latency
clock api 0 0
clock db -5 5
span read api 0 10 Read
span query db 3 12 Query
link read.start query.start 0 6
compare read.end query.end
```

| Instruction | Meaning |
| --- | --- |
| `title words…` | Optional, once, up to 64 characters |
| `clock name low high` | One constant correction shared by every span on this clock |
| `span id clock start end [label…]` | Recorded interval, zero duration allowed, optional label up to 64 characters |
| `link from.event to.event low high` | Declared nonnegative elapsed time from one endpoint to another |
| `compare A.event B.event` | Exactly one pair. Use `id.start` or `id.end`. Repeating an endpoint is valid. |

Declare names before use. Clock and span IDs occupy separate namespaces. Each starts with an ASCII letter and continues with up to 31 letters, digits, underscores or hyphens. IDs are case sensitive. Use printable ASCII, spaces or tabs, LF or CRLF. Blank lines and full-line comments beginning with `#` are allowed. Label whitespace is normalized. Numbers permit an optional minus sign, 1–12 integer digits without leading zeros and optionally a decimal point followed by 1–3 digits. No exponent, plus sign, unit suffix or rounding.

**Limits** are 64 KiB per trace, 512 characters per line, 48 clocks, 256 spans and 512 links. JSON inputs are capped at 256 KiB. The model assumes accurate durations on each clock and trusted interval bounds. It cannot infer clock drift, jumps, unknown network delays, missing spans or the probability of a history. A possible ordering alone establishes no causal relationship. A wrong assumption can produce a perfectly valid proof about the wrong system.

### Jaeger imports

Use **Import trace** with the [included fixture](examples/jaeger.json) or the [Jaeger query JSON shape](https://grafana.com/docs/grafana/latest/datasources/jaeger/query-editor/). Supply an uncertainty radius per process in milliseconds. Review the conversion before applying.

Supported input is one trace in `data`, a `processes` map with service names and 1–256 spans with matching `traceID`, distinct `spanID`, `processID`, `operationName`, `startTime` and `duration`. Times are unsigned integer microseconds within the JavaScript safe integer range. The earliest start is subtracted before conversion. String fields used for labels and IDs must be printable ASCII up to 64 characters. Span IDs use 1–30 letters, digits, underscores or hyphens. Duplicate keys and nesting beyond 64 levels are rejected. The converted trace must fit the same limits.

Processes receive separate clocks even if their service names match. Skew prefixes span IDs with `s`, normalizes service names and initially compares the first span's end with the first other process's end, falling back to the last span. Tags, logs and parent references are ignored. Parentage alone supplies no measured delay interval. Add links only when you have evidence. Use raw timestamps if your tracing system already adjusts skew. OTLP and multi-trace batches are outside this importer.

## Engineering decisions

- **Exact integer time.** [The parser](core/trace.ts) converts decimal strings straight to bigint microseconds. Pixels and slider positions use numbers only for display and interaction.
- **A graph of clocks.** [The solver](core/solve.ts) uses one vertex per clock plus a reference. It finds both extreme histories, all individual clock windows and a contradictory cycle when no history fits. [The derivation](docs/algorithm.md) includes a worked example, complexity and the replay rounding argument.
- **Two searches with different representations.** [The scan](core/scan.ts) eliminates the reference and uses Floyd–Warshall to check all pairs. Before returning the scan, Skew cross-checks the selected cross-clock interval against the separately verified Bellman–Ford result.
- **Independent checks.** [The verifier](core/proof.ts) substitutes offsets into the original inequalities and sums cited bounds. It shares parsing and formatting with the solver and has no runtime dependency on the search algorithm. A proof establishes mathematical consistency relative to its input. It does not authenticate the source.
- **One engine.** [The CLI](cli.ts) and [browser](web/app.tsx) use the same TypeScript. The UI uses Preact, Lucide and locally bundled Geist fonts. The build uses esbuild. No trace is persisted on refresh. Save the trace or export a proof before leaving.

## Test evidence

| Test | What would make it fail |
| --- | --- |
| [Exhaustive comparison](tests/solve.test.mjs) | A mismatch against 250,000 explicit clock assignments across 2,000 seeded networks, including any intermediate replay or clock window |
| [Scan](tests/scan.test.mjs) | A missed or repeated pair at maximum dimensions, reversed bounds, a wrong tie category or failure to detect a one-microsecond disagreement |
| [Interchange](tests/interchange.test.mjs) | A bypassed source check, loss of precision, rejection of harmless formatting or confusion between Jaeger metadata and timestamps |
| [Worker capture](tests/capture.test.mjs) | Exclusion of the known correction on either the saved example or a newly recorded exchange |
| [Single-bound diagnostics](tests/alternatives.test.mjs) | A missed or nonminimal single-bound change in 300 additional small networks |
| [Proof and CLI](tests/proof.test.mjs) | Altered witnesses, invented paths, malformed JSON, a source mismatch, incorrect process status or failure on the maximum network dimensions |
| [Parsing](tests/parse.test.mjs) and [Jaeger](tests/jaeger.test.mjs) | Invalid decimals, encoding problems, rounding, duplicate keys, resource limits or unexpected errors during 1,500 seeded edits |
| [Browser](browser/app.spec.ts) | Broken replay controls, span selection, conflict recovery, proof download and reimport, unsafe label rendering, Jaeger conversion or mobile layout |

Reproduce coverage with `node --experimental-test-coverage --test tests/*.test.mjs`. On Node 26.13.1 the core and CLI report 100% line, branch and function coverage. Browser tests are separate. Coverage measures execution. The exhaustive checks test the answers.

## AI disclosure

OpenAI Codex researched the competition and prior work, chose the design, wrote the implementation, UI, tests and documentation, and ran the checks and deployment under participant direction. No AI service participates in analysis. The worker experiment uses measured local timings with an injected offset. Other examples are synthetic. The repository includes the [technical walkthrough](docs/algorithm.md) for reviewing the reasoning and limitations.
