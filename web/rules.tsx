import { useMemo, useState } from "preact/hooks";
import {
  ArrowRight,
  Download,
  Search,
  RotateCcw,
  ChevronLeft,
  ChevronRight,
} from "lucide-preact";
import { omitRules } from "../core/investigate.ts";
import type { Trace } from "../core/trace.ts";
import { verdict } from "../core/solve.ts";
import type { Solution } from "../core/solve.ts";
import { signed } from "./chart.tsx";
import { save } from "./editor.tsx";

function Reading({ label, s }: { label: string; s: Solution }) {
  return (
    <div>
      <small>{label}</small>
      <strong>{verdict(s)}</strong>
      <span class="mono">
        {s.kind === "range"
          ? s.min.delta === s.max.delta
            ? signed(s.min.delta) + " ms"
            : signed(s.min.delta) + " to " + signed(s.max.delta) + " ms"
          : "Lines " + s.cycle.map(Math.abs).join(", ")}
      </span>
    </div>
  );
}
const size = 6;
export function Rules({
  t,
  s,
  source,
  load,
}: {
  t: Trace;
  s: Solution;
  source: string;
  load: (text: string) => void;
}) {
  const [omit, setOmit] = useState(new Set<number>()),
    [q, filter] = useState(""),
    [page, setPage] = useState(0);
  const lines = useMemo(() => source.split("\n"), [source]);
  const refs = useMemo(
    () =>
      new Set(
        (s.kind === "range" ? [...s.min.path, ...s.max.path] : s.cycle).map(
          Math.abs,
        ),
      ),
    [s],
  );
  const matches = t.links.filter(
    (l) =>
      lines[l.line - 1].toLowerCase().includes(q.trim().toLowerCase()) ||
      String(l.line) === q.trim(),
  );
  const start = page * size;
  const trial = useMemo(() => {
    if (!omit.size) return null;
    try {
      return omitRules(source, omit);
    } catch (e) {
      return String(e);
    }
  }, [source, omit]);
  const after = trial && typeof trial !== "string" ? trial.result : s;
  const width = (x: Extract<Solution, { kind: "range" }>) =>
    x.max.delta - x.min.delta;
  return (
    <div class="rules">
      <p>
        Uncheck timing rules to see what the remaining evidence proves. The
        original stays in history if you open a scenario.
      </p>
      <div class="comparisonstrip" aria-live="polite">
        <Reading s={s} label="Original" />
        <ArrowRight />
        <Reading s={after} label="Scenario" />
      </div>
      {typeof trial === "string" ? (
        <p role="alert">{trial}</p>
      ) : (
        <div class="outcomehint">
          {!trial
            ? "Rules cited in the current proof are marked below."
            : after.kind === "conflict"
              ? "The remaining evidence still contains a contradiction."
              : s.kind === "conflict"
                ? "The remaining evidence admits a valid timeline."
                : width(after) === width(s)
                  ? "The same bounds still hold for this pair."
                  : "The possible gap widens by " +
                    signed(width(after) - width(s)) +
                    " ms."}
        </div>
      )}
      {t.links.length > size && (
        <div class="lookup">
          <Search />
          <input
            aria-label="Find rule"
            placeholder="Line number, clock or endpoint"
            value={q}
            onInput={(e) => {
              filter(e.currentTarget.value);
              setPage(0);
            }}
          />
        </div>
      )}
      <div class="ruletop">
        <span>
          {t.links.length - omit.size} of {t.links.length} included
        </span>
        <button disabled={!omit.size} onClick={() => setOmit(new Set())}>
          <RotateCcw />
          Reset
        </button>
      </div>
      <div class="ruleitems">
        {matches.slice(start, start + size).map((l) => (
          <label key={l.line}>
            <input
              type="checkbox"
              checked={!omit.has(l.line)}
              onChange={(e) => {
                const next = new Set(omit);
                if (e.currentTarget.checked) next.delete(l.line);
                else next.add(l.line);
                setOmit(next);
              }}
            />
            <span>L{l.line}</span>
            <code>{lines[l.line - 1].trim()}</code>
            {refs.has(l.line) && <small>Cited</small>}
          </label>
        ))}
      </div>
      {!matches.length && <p>No matching rules.</p>}
      {matches.length > size && (
        <div class="pagination">
          <button
            class="btn"
            aria-label="Previous rules"
            disabled={!page}
            onClick={() => setPage(page - 1)}
          >
            <ChevronLeft />
          </button>
          {start + 1}–{Math.min(start + size, matches.length)} of{" "}
          {matches.length}
          <button
            class="btn"
            aria-label="Next rules"
            disabled={start + size >= matches.length}
            onClick={() => setPage(page + 1)}
          >
            <ChevronRight />
          </button>
        </div>
      )}
      <div class="ruleactions">
        <button
          class="btn"
          disabled={!trial || typeof trial === "string"}
          onClick={() => {
            if (trial && typeof trial !== "string")
              save("skew-scenario-proof.json", trial.proof);
          }}
        >
          <Download />
          Save proof
        </button>
        <button
          class="btn primary"
          disabled={!trial || typeof trial === "string"}
          onClick={() => {
            if (trial && typeof trial !== "string") load(trial.text);
          }}
        >
          Open scenario
          <ArrowRight />
        </button>
      </div>
    </div>
  );
}
