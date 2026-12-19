import { useMemo, useState } from "preact/hooks";
import {
  Pencil,
  ChevronLeft,
  ChevronRight,
  ArrowUpRight,
  Search,
  SlidersHorizontal,
  Link2,
  ChartGantt,
} from "lucide-preact";
import type { Clock, Span, Trace } from "../core/trace.ts";
import { ms, micros } from "../core/trace.ts";
import type { Solution } from "../core/solve.ts";
import { color, signed } from "./chart.tsx";

export function EditClock({
  clock,
  source,
  load,
}: {
  clock: Clock;
  source: string;
  load: (s: string) => void;
}) {
  const [error, setError] = useState("");
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        try {
          const data = new FormData(e.currentTarget);
          const low = micros(String(data.get("low")).trim()),
            high = micros(String(data.get("high")).trim());
          if (low > high) throw Error("Minimum must be at or below maximum.");
          const sep = source.includes("\r\n") ? "\r\n" : "\n";
          const lines = source.replaceAll("\r\n", "\n").split("\n");
          lines[clock.line - 1] = ["clock", clock.name, ms(low), ms(high)].join(
            " ",
          );
          load(lines.join(sep));
        } catch (err) {
          setError((err as Error).message);
        }
      }}
    >
      <p>
        Skew adds one correction to every timestamp on this clock. Enter the
        smallest and largest plausible corrections in milliseconds.
      </p>
      <div class="bounds">
        {(["low", "high"] as const).map((side) => (
          <label key={side}>
            {side === "low" ? "Minimum" : "Maximum"} (ms)
            <input required name={side} defaultValue={ms(clock[side])} />
          </label>
        ))}
      </div>
      {error && (
        <p role="alert" class="error">
          {error}
        </p>
      )}
      <button class="btn primary" type="submit">
        Apply bounds
      </button>
    </form>
  );
}
const tabs = ["Clock bounds", "Timing rules", "Spans"];
const pageSize = 8;
function interval(low: bigint, high: bigint) {
  return low === high
    ? signed(low) + " ms"
    : signed(low) + " … " + signed(high) + " ms";
}
export function Constraints({
  t,
  s,
  raw,
  offsets,
  inspect,
}: {
  t: Trace;
  s: Solution;
  raw: boolean;
  offsets: bigint[];
  inspect: (x: Span | Clock) => void;
}) {
  const [tab, setTab] = useState(0),
    [page, setPage] = useState(0),
    [query, setQuery] = useState("");
  const { results, radius } = useMemo(() => {
    const names = [
      t.clocks.map((c) => c.name),
      t.links.map((l) => [l.kind, l.from.id, l.to.id].join(" ")),
      t.spans.map((sp) =>
        [sp.id, sp.label, t.clocks[sp.clock - 1].name].join(" "),
      ),
    ][tab];
    const q = query.trim().toLowerCase();
    return {
      results: names
        .map((_, i) => i)
        .filter((i) => names[i].toLowerCase().includes(q)),
      radius: Math.max(
        1,
        ...t.clocks.map((c) =>
          Math.max(Math.abs(Number(c.low)), Math.abs(Number(c.high))),
        ),
      ),
    };
  }, [t, query, tab]);
  const pct = (v: bigint) => 50 + (50 * Number(v)) / radius;
  const offset = page * pageSize;
  const columns = [
    [
      "Clock",
      "Declared",
      "Feasible",
      "Correction range",
      raw ? "Recorded" : "Applied",
      "",
    ],
    ["Rule", "From", "To", "Allowed change", "Current", "Source"],
    ["Span", "Clock", "Start", "End", "Duration", ""],
  ][tab];
  return (
    <section class="card evidence" aria-label="Trace evidence">
      <div class="tabs">
        {tabs.map((name, i) => {
          const Icon = [SlidersHorizontal, Link2, ChartGantt][i];
          return (
            <button
              key={i}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                setPage(0);
                setQuery("");
              }}
            >
              <Icon />
              {name}
              <span>{[t.clocks, t.links, t.spans][i].length}</span>
            </button>
          );
        })}
        <label class="filter">
          <Search />
          <input
            type="search"
            aria-label="Filter evidence"
            placeholder={"Filter " + ["clocks", "rules", "spans"][tab]}
            value={query}
            onInput={(e) => {
              setQuery(e.currentTarget.value);
              setPage(0);
            }}
          />
        </label>
      </div>
      <div class="tablewrap">
        <table class={"data data" + tab}>
          <thead>
            <tr>
              {columns.map((x, i) => (
                <th key={i} scope="col">
                  {x || (tab === 0 ? "Edit" : "Open")}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {results.slice(offset, offset + pageSize).map((i) => {
              if (tab === 1) {
                const l = t.links[i],
                  delta =
                    l.to.time +
                    offsets[l.to.clock] -
                    l.from.time -
                    offsets[l.from.clock];
                return (
                  <tr key={i}>
                    <th scope="row">{l.kind}</th>
                    <td>{l.from.id}</td>
                    <td>{l.to.id}</td>
                    <td>{interval(l.low, l.high)}</td>
                    <td
                      class={delta < l.low || delta > l.high ? "uncertain" : ""}
                    >
                      {signed(delta)} ms
                    </td>
                    <td>L{l.line}</td>
                  </tr>
                );
              }
              if (tab === 2) {
                const sp = t.spans[i],
                  d = offsets[sp.clock];
                return (
                  <tr key={i}>
                    <th scope="row">
                      {sp.label}
                      <small>{sp.id}</small>
                    </th>
                    <td>{t.clocks[sp.clock - 1].name}</td>
                    <td>{ms(sp.start + d)} ms</td>
                    <td>{ms(sp.end + d)} ms</td>
                    <td>{ms(sp.end - sp.start)} ms</td>
                    <td>
                      <button
                        aria-label={"Open " + sp.id}
                        onClick={() => inspect(sp)}
                      >
                        <ArrowUpRight />
                      </button>
                    </td>
                  </tr>
                );
              }
              const c = t.clocks[i],
                w = s.kind === "range" ? s.windows[i + 1] : null;
              return (
                <tr key={i} class={color(i)}>
                  <th scope="row">
                    <i class="dot" />
                    {c.name}
                  </th>
                  <td>{interval(c.low, c.high)}</td>
                  <td>{w ? interval(w.low, w.high) : "Infeasible"}</td>
                  <td>
                    <div class="gauge" aria-hidden="true">
                      <i
                        class="declared"
                        style={{
                          left: pct(c.low) + "%",
                          width: pct(c.high) - pct(c.low) + "%",
                        }}
                      />
                      {w && (
                        <i
                          class="possible"
                          style={{
                            left: pct(w.low) + "%",
                            width: pct(w.high) - pct(w.low) + "%",
                          }}
                        />
                      )}
                      {!raw && (
                        <b style={{ left: pct(offsets[i + 1]) + "%" }} />
                      )}
                    </div>
                  </td>
                  <td>{signed(offsets[i + 1])} ms</td>
                  <td>
                    <button
                      aria-label={"Edit " + c.name + " bounds"}
                      title="Edit clock bounds"
                      onClick={() => inspect(c)}
                    >
                      <Pencil />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {!results.length && (
        <p class="note">
          {query ? "No matching entries." : "No timing rules in this trace."}
        </p>
      )}
      {results.length > pageSize && (
        <div class="pagination">
          <button
            class="btn"
            aria-label="Previous entries"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          {offset + 1}–{Math.min(offset + pageSize, results.length)} of{" "}
          {results.length}
          <button
            class="btn"
            aria-label="Next entries"
            disabled={offset + pageSize >= results.length}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </section>
  );
}
export function EventPicker({
  t,
  choose,
}: {
  t: Trace;
  choose: (id: string) => void;
}) {
  const [q, setQuery] = useState(""),
    [page, setPage] = useState(0);
  const options = useMemo(
    () =>
      Array.from(t.events.values()).filter((e) =>
        (e.id + " " + t.clocks[e.clock - 1].name)
          .toLowerCase()
          .includes(q.trim().toLowerCase()),
      ),
    [t, q],
  );
  const start = page * pageSize;
  return (
    <>
      <label class="filter">
        <Search />
        <input
          aria-label="Find event"
          type="search"
          placeholder="Clock or endpoint"
          autoFocus
          value={q}
          onInput={(e) => {
            setPage(0);
            setQuery(e.currentTarget.value);
          }}
        />
      </label>
      <div class="findings">
        {options.slice(start, start + pageSize).map((e) => (
          <button key={e.id} onClick={() => choose(e.id)}>
            <span>
              {e.id}
              <small>{t.clocks[e.clock - 1].name}</small>
            </span>
            <span class="mono">{ms(e.time)} ms</span>
            <ArrowUpRight />
          </button>
        ))}
      </div>
      {!options.length ? (
        <p>No matching events.</p>
      ) : (
        <div class="pagination">
          <button
            class="btn"
            aria-label="Previous events"
            disabled={page === 0}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          {start + 1}–{Math.min(options.length, start + pageSize)} of{" "}
          {options.length} · Recorded times
          <button
            class="btn"
            aria-label="Next events"
            disabled={start + pageSize >= options.length}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </>
  );
}
