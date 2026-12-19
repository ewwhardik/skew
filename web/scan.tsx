import { useMemo, useState } from "preact/hooks";
import { ArrowRight, ChevronLeft, ChevronRight, Search } from "lucide-preact";
import type { Trace } from "../core/trace.ts";
import { checkedScan, categories } from "../core/scan.ts";
import type { Solution } from "../core/solve.ts";
import type { Category } from "../core/scan.ts";
import { signed } from "./chart.tsx";

const groups = {
  contradicted: [
    "Ruled out",
    "The recorded order or tie is impossible under the supplied bounds.",
  ],
  reversible: [
    "Reversible",
    "Either event can come first. The same evidence also permits a tie.",
  ],
  tiePossible: [
    "Possible tie",
    "A tie and one strict ordering are possible. The reverse ordering is ruled out.",
  ],
  confirmed: [
    "Confirmed",
    "Every valid clock setting preserves the recorded order or tie.",
  ],
};
const pageSize = 6;
export function ScanDialog({
  t,
  solution,
  select,
}: {
  t: Trace;
  solution: Extract<Solution, { kind: "range" }>;
  select: (a: string, b: string) => void;
}) {
  const result = useMemo(() => {
    try {
      return checkedScan(t, solution);
    } catch {
      return null;
    }
  }, [t, solution]);
  const [group, setGroup] = useState<Category>(
    () => categories.find((c) => result?.[c].length) ?? "confirmed",
  );
  const [filter, setFilter] = useState(""),
    [page, setPage] = useState(0);
  const names = useMemo(
    () =>
      new Map(
        [...t.events.values()].map((e) => [
          e.id,
          (t.clocks[e.clock - 1].name + " " + e.id).toLowerCase(),
        ]),
      ),
    [t],
  );
  const matches = useMemo(() => {
    const list = result?.[group] ?? [];
    const query = filter.trim().toLowerCase();
    return query
      ? list.filter(
          ({ a, b }) =>
            names.get(a.id)!.includes(query) ||
            names.get(b.id)!.includes(query),
        )
      : list;
  }, [result, group, filter, names]);
  if (!result)
    return (
      <p role="alert">
        Scan withheld. Its result disagrees with the verified pair.
      </p>
    );
  const count = categories.reduce((sum, k) => sum + result[k].length, 0);
  if (!count)
    return (
      <p>
        All events share one clock. Its correction cannot change their order.
      </p>
    );
  const start = page * pageSize;
  return (
    <div class="scanbody">
      <p>
        Checked {count.toLocaleString("en-US")} cross-clock pairs. Choose a pair
        to inspect its exact gap and proof.
      </p>
      <div class="groups">
        {categories.map((k) => (
          <button
            key={k}
            aria-pressed={group === k}
            disabled={!result[k].length}
            onClick={() => {
              setGroup(k);
              setFilter("");
              setPage(0);
            }}
          >
            <strong>{result[k].length.toLocaleString("en-US")}</strong>
            {groups[k][0]}
          </button>
        ))}
      </div>
      <p>{groups[group][1]}</p>
      <label class="filter">
        <Search />
        <input
          type="search"
          placeholder="Filter by service or event"
          aria-label="Filter by service or event"
          value={filter}
          onInput={(e) => {
            setFilter(e.currentTarget.value);
            setPage(0);
          }}
        />
      </label>
      <div class="findings">
        {matches.slice(start, start + pageSize).map(({ a, b, low, high }) => (
          <button key={a.id + " " + b.id} onClick={() => select(a.id, b.id)}>
            <span>
              <strong>
                {a.id} → {b.id}
              </strong>
              <small>Recorded {signed(b.time - a.time)} ms</small>
            </span>
            <span class="mono">
              {low === high ? signed(low) : signed(low) + " to " + signed(high)}{" "}
              ms
            </span>
            <ArrowRight />
          </button>
        ))}
        {!matches.length && <p>No matching events in this group.</p>}
      </div>
      {matches.length > pageSize && (
        <div class="pagination">
          <button
            class="btn"
            aria-label="Previous pairs"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          {start + 1}–{Math.min(start + pageSize, matches.length)} of{" "}
          {matches.length}
          <button
            class="btn"
            aria-label="Next pairs"
            disabled={start + pageSize >= matches.length}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
    </div>
  );
}
