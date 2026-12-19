# Skew

**Code Olympics Winter 2026 · Precision** · [Open the interactive demo](https://ewwhardik.github.io/skew/) · [How the proof works](docs/algorithm.md)

[![Verify and publish](https://github.com/ewwhardik/skew/actions/workflows/verify.yml/badge.svg)](https://github.com/ewwhardik/skew/actions/workflows/verify.yml)

**Did we capture a payment before the request timed out?** The gateway logged a timeout at 204 ms. The payment service finished at 212 ms. A retry looks reasonable until you realize the machines use different clocks.

Skew proves the tightest possible gap under the supplied clock and network bounds. In the [checkout trace](examples/checkout.skew), capture could have finished **20 ms before** the timeout or **40 ms after**. Both histories fit every recorded timestamp and every declared link. Skew lets you replay either history, try a tie and export a proof that another machine can check offline.

**What would settle it?** In the demo, open that question under the verdict. A payment clock correction of −8 ms would tie the events. One microsecond either side changes the answer. Even a measurement on a third machine can settle the dispute. For example, a ledger correction above +2 ms guarantees the timeout happened first. Select a range to get a separate, explicitly hypothetical proof.

[![Skew showing the five checkout services, clock corrections and event comparison](docs/checkout.png)](https://ewwhardik.github.io/skew/)

## Run and test

Use Node **22.18+** with native TypeScript support, preferably Node 24 or 26. Run these commands from the repository root.

```sh
npm test
node cli.ts examples/checkout.skew
```

The Precision suite and CLI use only Node built-ins. They run directly in a fresh checkout without installing packages. For the **entire suite including browser scenarios** in one command, run

```sh
npm run judge
```

This installs locked dependencies, uses local Chrome if available or downloads Playwright Chromium, then runs the Precision tests, type check, build and browser tests. It requires network access for installation and a machine capable of running Chrome. On minimal Linux images install the browser runtime dependencies with `npx playwright install --with-deps chromium` after `npm ci`.

[Hosted checks](.github/workflows/verify.yml) run the no-install suite on Node 22.18, 24 and 26 and repeat all browser scenarios in Chromium, Firefox and WebKit before deploying. To repeat those three engines locally after installation, run `npx playwright install --with-deps chromium firefox webkit` and `npm run ci` with `SKEW_BROWSER=chromium` in the environment. By default the Chromium project uses Chrome.

Download the [standalone app](https://ewwhardik.github.io/skew/index.html) using **Download offline app** in the demo footer. The download is a clean copy without your data. To run the UI locally, use `npm ci` followed by `npm start` and visit [localhost](http://127.0.0.1:4173). Or run `npm run build` and open `dist/index.html` directly. That one file contains the application, icons, fonts, examples and dependency notices. Trace analysis happens locally. No account, backend or API key is required.

## Explore the evidence

Open **Trace library** from the title or press `/`. Type a search, move with ↑ and ↓, then press Enter. On desktop the preview shows recorded spans alongside the computed order and tight gap. Recent lists earlier versions in this tab's undo and redo history. Everything in that history disappears on refresh.

[![Trace library with a scenario preview and the proven range for the selected pair](docs/library.png)](https://ewwhardik.github.io/skew/)

- **Compare events** shows the possible B − A interval for every candidate before you choose one. Filter uncertain comparisons or search by service, label or endpoint. The ruler beneath the chart follows the two events in the displayed replay.
- **Test rules** opens an isolated copy of the analysis. Uncheck one or more constraints. The result and proof are recalculated from the remaining evidence. Save a separate hypothetical proof or open that scenario, then Undo to return. The omitted rules stay visible as comments. A wider interval measures how much the assumptions mattered to this comparison. An unchanged result may mean other rules enforce the same bound.
- **Import trace** supports dropping a file into the dialog. The editor checks your draft as you type. Press Ctrl or Command with Enter to review JSON or apply a trace. Only applying a valid trace changes the workspace.

## Try to break it

Start with **Scan pairs**. Of 40 cross-clock endpoint pairs in Checkout timeout, exactly one can reverse. Select that pair to inspect it. In Duplicate retry, three recorded orderings are impossible. Each finding opens the same comparison and proof tools as a manual selection.

1. In the [demo](https://ewwhardik.github.io/skew/), switch to **Recorded**. The observed gap is +8 ms. Select **−20 ms**, **Tie**, then **+40 ms**. The offsets change while durations stay fixed. Stripes show the extent a span can occupy across all feasible settings.
2. Click a span to inspect its endpoints, or change either event in Compare events. Compare the start and end of one span. Its clock error cancels completely.
3. Select **View proof** to see exactly which input lines bound the answer. **Export proof** downloads a self-contained JSON file including the trace and comments. Review sensitive data before sharing.
4. Open Trace library and select **Impossible handoff**. A 39 ms task and two mandatory 1 ms hops cannot fit inside a 40 ms call. Inspect the contradiction to see the smallest changes that would restore consistency. Skew never applies those changes automatically.
5. In **Edit trace**, try a duplicate ID, a reversed interval or `1.0001`. A failed edit keeps the previous working trace.
6. In **Clock bounds**, change the payments minimum to `-7.999`. The order becomes certain. Undo restores both histories. The last 20 changes stay in memory until you refresh. Use the Timing rules and Spans tabs to search the evidence.

| Example | Expected result for B − A |
| --- | --- |
| [Checkout timeout](examples/checkout.skew) | −20 to +40 ms, either order or a tie |
| [Duplicate retry](examples/retry.skew) | +52 to +80 ms, A always first |
| [Photo finish](examples/tie.skew) | Exactly 0 ms despite different clock readings |
| [Impossible handoff](examples/conflict.skew) | No feasible history, lines 7 and 8 contradict each other |
| [Worker round trips](examples/worker.skew) | A measured exchange with an injected offset. Recorded +9.781 ms, feasible −0.332 to −0.073 ms |
| [Drifting sensor](examples/drift.skew) | −9 to +1 ms with a 50 ppm rate limit, a clock reset and sample jitter |
| [GitHub outage](examples/incident.skew) | +17000.001 to +136999.999 ms under the stated reporting assumptions |
| [GitHub Actions](examples/ci.skew) | +7000.001 to +8999.999 ms between browser checks ending and publication starting |

### Two public timelines

The [first hosted deployment](https://github.com/ewwhardik/skew/actions/runs/50462800499) reports the browser job finishing at 08:02:31 UTC and the publishing job starting at 08:02:39 UTC. The [saved job fields](examples/jobs.json) reproduce this example. Each label is assumed truncated to a whole second. The eight-second gap could be shorter or longer by up to 999,999 microseconds.

The [2018 incident report](https://github.blog/news-insights/company-news/oct21-post-incident-analysis/) gives a 43-second connectivity interruption starting at 22:52 UTC and alerts at 22:54. This example reconstructs a question from the report. It assumes an exact duration and independent timestamps truncated to the minute. Widening each reporting window to ±60 seconds changes the answer to [−43, +197] seconds. The report supplies no raw event trace.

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
node cli.ts --actions examples/jobs.json | node cli.ts -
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
| `shift clock1 clock2 low high` | Signed change in correction from clock1 to clock2, including a clock jump or sample uncertainty |
| `drift earlier.event later.event ppm` | Bound correction change by a whole number of parts per million of increasing recorded elapsed time, from 0 to 999999 ppm |
| `compare A.event B.event` | Exactly one pair. Use `id.start` or `id.end`. Repeating an endpoint is valid. |

Declare names before use. Clock and span IDs occupy separate namespaces. Each starts with an ASCII letter and continues with up to 31 letters, digits, underscores or hyphens. IDs are case sensitive. Use printable ASCII, spaces or tabs, LF or CRLF. Blank lines and full-line comments beginning with `#` are allowed. Label whitespace is normalized. Numbers permit an optional minus sign, 1–12 integer digits without leading zeros and optionally a decimal point followed by 1–3 digits. No exponent, plus sign, unit suffix or rounding.

**Limits** are 512 KiB per trace, 512 characters per line, 128 clocks, 2,048 spans and 4,096 combined timing rules. JSON inputs are capped at 2 MiB. Use Focus A/B to rescale the chart around the two selected spans. Above 80 spans that view is automatic. The chart draws up to 128 distinct connections between visible endpoints. Search the event selectors or Spans tab to navigate. Every rule still participates in the proof.

Use separate clocks for distinct segments or readings. The model assumes accurate durations within each segment and trusted bounds. It cannot discover unknown jumps, continuous drift within a span, missing events, or the probability of a history. Possible order alone establishes no causation. A wrong assumption can produce a valid proof about the wrong system.

### GitHub Actions imports

Paste a jobs response into **Import trace**, or run the following with the GitHub CLI.

```sh
gh api "repos/ewwhardik/skew/actions/runs/50462800499/jobs?per_page=100" | node cli.ts --actions - | node cli.ts -
```

Use a complete page with 1–64 completed jobs from the same run, distinct positive safe integer IDs, names of 1–54 printable ASCII characters and whole UTC seconds ending in Z. Skew gives each start and end its own 0–999.999 ms rounding window, constrains the job to end no earlier than its start, and compares the first job’s end with the last job’s start in file order. It assumes no other timestamp error or dependency between jobs. Check these assumptions before use.

### Jaeger imports

Use **Import trace** with the [included fixture](examples/jaeger.json) or the [Jaeger query JSON shape](https://grafana.com/docs/grafana/latest/datasources/jaeger/query-editor/). Supply an uncertainty radius per process in milliseconds. Review the conversion before applying.

Supported input is one trace in `data`, a `processes` map with service names and 1–2048 spans with matching `traceID`, distinct `spanID`, `processID`, `operationName`, `startTime` and `duration`. Times are unsigned integer microseconds within the JavaScript safe integer range. The earliest start is subtracted before conversion. String fields used for labels and IDs must be printable ASCII up to 64 characters. Span IDs use 1–30 letters, digits, underscores or hyphens. Duplicate keys and nesting beyond 64 levels are rejected. The converted trace must fit the same limits.

Processes receive separate clocks even if their service names match. Skew prefixes span IDs with `s`, normalizes service names and initially compares the first span's end with the first other process's end, falling back to the last span. Tags, logs and parent references are ignored. Parentage alone supplies no measured delay interval. Add links only when you have evidence. Use raw timestamps if your tracing system already adjusts skew. OTLP and multi-trace batches are outside this importer.

## Engineering decisions

- **Exact integer time.** [The parser](core/trace.ts) converts decimal strings straight to bigint microseconds. The scan classifies pairs using exact safe integers with a [documented bound](docs/algorithm.md). Displayed bounds are recomputed with bigint.
- **A graph of clocks.** [The solver](core/solve.ts) uses one vertex per clock plus a reference. It finds both extreme histories, all individual clock windows and a contradictory cycle when no history fits. [The derivation](docs/algorithm.md) includes a worked example, complexity and the replay rounding argument.
- **Two searches with different representations.** [The scan](core/scan.ts) eliminates the reference and uses Floyd–Warshall to check all pairs. Before returning the scan, Skew cross-checks the selected cross-clock interval against the separately verified Bellman–Ford result.
- **Designing a measurement.** [The calibration planner](core/calibrate.ts) computes which additional clock readings would force either strict order. It checks each selected hypothetical trace with the ordinary solver and verifier.
- **Independent checks.** [The verifier](core/proof.ts) substitutes offsets into the original inequalities and sums cited bounds. It shares parsing and formatting with the solver and has no runtime dependency on the search algorithm. A proof establishes mathematical consistency relative to its input. It does not authenticate the source.
- **One engine.** [The CLI](cli.ts) and [browser](web/app.tsx) use the same TypeScript. The UI uses Preact, Lucide and locally bundled Geist fonts. The build uses esbuild. No trace is persisted on refresh. Save the trace or export a proof before leaving.

## Test evidence

| Test | What would make it fail |
| --- | --- |
| [Exhaustive comparison](tests/solve.test.mjs) | A mismatch against 250,000 explicit clock assignments across 2,000 seeded networks, including any intermediate replay, calibration recommendation or clock window |
| [Scan](tests/scan.test.mjs) | A missed or repeated pair at maximum dimensions, reversed bounds, a wrong tie category or failure to detect a one-microsecond disagreement |
| [Time and scale](tests/time.test.mjs) | Incorrect drift rounding, failing to compose rate and step constraints, incorrect pagination or counts over 8,323,072 cross-clock pairs |
| [Workflow timings](tests/actions.test.mjs) | Mixed runs, incomplete pages, calendar errors or a disagreement with the checked-in workflow |
| [Investigation](tests/investigate.test.mjs) | A disagreement between event previews and direct solutions in either direction, or a narrower interval after removing any subset of checkout rules |
| [Interchange](tests/interchange.test.mjs) | A bypassed source check, loss of precision, rejection of harmless formatting or confusion between Jaeger metadata and timestamps |
| [Worker capture](tests/capture.test.mjs) | Exclusion of the known correction on either the saved example or a newly recorded exchange |
| [Single-bound diagnostics](tests/alternatives.test.mjs) | A missed or nonminimal single-bound change in 300 additional small networks |
| [Proof and CLI](tests/proof.test.mjs) | Altered witnesses, invented paths, malformed JSON, a source mismatch, incorrect process status or failure on the maximum network dimensions |
| [Parsing](tests/parse.test.mjs) and [Jaeger](tests/jaeger.test.mjs) | Invalid decimals, encoding problems, rounding, duplicate keys, resource limits or unexpected errors during 1,500 seeded edits |
| [Browser](browser/app.spec.ts) | Broken replay controls, span selection, conflict recovery, proof download and reimport, unsafe label rendering, Jaeger conversion or mobile layout |

Reproduce coverage with `node --experimental-test-coverage --test tests/*.test.mjs`. On Node 26.13.1 the core and CLI report 100% line, branch and function coverage. Browser tests are separate. Coverage measures execution. The exhaustive checks test the answers.

## AI disclosure

OpenAI Codex researched the competition and prior work, chose the design, wrote the implementation, UI, tests and documentation, and ran the checks and deployment under participant direction. No AI service participates in analysis. The worker experiment uses measured local timings with an injected offset. The workflow example uses public run data and the incident example reconstructs a published timeline under explicit assumptions. The remaining examples are synthetic. The repository includes the [technical walkthrough](docs/algorithm.md) for reviewing the reasoning and limitations.
