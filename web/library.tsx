import { useMemo, useState, useRef, useLayoutEffect } from "preact/hooks";
import {
  CreditCard,
  Repeat2,
  Timer,
  Unplug,
  Cpu,
  Radio,
  GitBranch,
  Orbit,
  History,
  ArrowRight,
  Search,
  Check,
  Upload,
  ArrowUp,
  ArrowDown,
  CornerDownLeft,
  LibraryBig,
  X,
} from "lucide-preact";
import { parse } from "../core/trace.ts";
import { solve, verdict } from "../core/solve.ts";
import { color, signed } from "./chart.tsx";
import checkout from "../examples/checkout.skew";
import retry from "../examples/retry.skew";
import tie from "../examples/tie.skew";
import conflict from "../examples/conflict.skew";
import worker from "../examples/worker.skew";
import drift from "../examples/drift.skew";
import ci from "../examples/ci.skew";
import incident from "../examples/incident.skew";

function entry(
  source: string,
  Icon: typeof History,
  category: string,
  subtitle: string,
  question: string,
  index: number,
) {
  return {
    source,
    Icon,
    category,
    subtitle,
    question,
    index,
    title: parse(source).title,
  };
}
const examples = [
  entry(
    checkout,
    CreditCard,
    "Example",
    "Payment processing",
    "Did payment finish before the customer timed out?",
    0,
  ),
  entry(
    retry,
    Repeat2,
    "Example",
    "Queues and retries",
    "Had the database finished writing when the client retried?",
    1,
  ),
  entry(
    tie,
    Timer,
    "Example",
    "Simultaneous events",
    "Can both runners have crossed the line at exactly the same time?",
    2,
  ),
  entry(
    conflict,
    Unplug,
    "Example",
    "Contradictory logs",
    "Can the worker and both network hops fit inside the call?",
    3,
  ),
  entry(
    drift,
    Radio,
    "Example",
    "Clock drift and resets",
    "Can a sensor reading beat the timeout after a clock reset?",
    4,
  ),
  entry(
    worker,
    Cpu,
    "Injected skew",
    "Measured round trips",
    "Could the reply really arrive before the worker finished?",
    5,
  ),
  entry(
    incident,
    Orbit,
    "Reconstruction",
    "Public incident report",
    "How soon after connectivity returned did the alerts fire?",
    0,
  ),
  entry(
    ci,
    GitBranch,
    "Measured",
    "Deployment timings",
    "How long after browser tests did publishing start?",
    2,
  ),
];
export const initial = checkout;
export function scenario(source: string) {
  return examples.find((e) => e.source === source);
}

function Preview({ item }: { item: ReturnType<typeof entry> }) {
  const { t, s, rows } = useMemo(() => {
    const t = parse(item.source),
      s = solve(t);
    const rows =
      t.spans.length <= 8
        ? t.spans
        : t.spans.filter(
            (r) =>
              t.a.id.startsWith(r.id + ".") || t.b.id.startsWith(r.id + "."),
          );
    return { t, s, rows };
  }, [item.source]);
  const origin = Math.min(...rows.map((r) => Number(r.start)));
  const width = Math.max(
    1,
    Math.max(...rows.map((r) => Number(r.end))) - origin,
  );
  return (
    <aside class="preview">
      <div class="previewtop">
        <span>{item.category}</span>
        <span>
          {t.clocks.length} clocks · {t.spans.length} spans
        </span>
      </div>
      <div class="miniplot" aria-hidden="true">
        {rows.map((r) => (
          <div class={color(r.clock - 1)} key={r.id}>
            <i
              style={{
                left: ((Number(r.start) - origin) / width) * 100 + "%",
                width: (Number(r.end - r.start) / width) * 100 + "%",
              }}
            />
          </div>
        ))}
      </div>
      <div class="story" key={item.title}>
        <h3>{item.question}</h3>
        <div class="previewpair">
          <b class="p0">A</b>
          {t.a.id}
          <b class="p1">B</b>
          {t.b.id}
        </div>
        <div class="preanswer">
          <strong>{verdict(s)}</strong>
          <span>
            {s.kind === "range"
              ? s.min.delta === s.max.delta
                ? signed(s.min.delta) + " ms"
                : signed(s.min.delta) + " to " + signed(s.max.delta) + " ms"
              : "Lines " + s.cycle.map(Math.abs).join(", ")}
          </span>
        </div>
      </div>
    </aside>
  );
}

export function Library({
  source,
  recent,
  load,
  upload,
}: {
  source: string;
  recent: string[];
  load: (text: string) => void;
  upload: () => void;
}) {
  const [tab, setTab] = useState(0),
    [q, setQ] = useState(""),
    [index, setIndex] = useState(
      Math.max(
        0,
        examples.findIndex((item) => item.source === source),
      ),
    );
  const field = useRef<HTMLInputElement>(null),
    list = useRef<HTMLDivElement>(null);
  const entries = useMemo(
    () =>
      tab === 0
        ? examples
        : tab === 1
          ? examples.slice(5)
          : [...new Set(recent)].map(
              (src, i) =>
                scenario(src) ??
                entry(
                  src,
                  History,
                  "Session",
                  "Earlier version " + (i + 1),
                  "Revisit this comparison from your session.",
                  i % 6,
                ),
            ),
    [tab, recent],
  );
  const options = entries.filter((e) =>
    (e.title + " " + e.category + " " + e.subtitle + " " + e.question)
      .toLowerCase()
      .includes(q.trim().toLowerCase()),
  );
  const active = options[index];
  useLayoutEffect(() => {
    field.current?.focus();
    list.current?.children[index]?.scrollIntoView({ block: "nearest" });
  }, []);
  function navigate(i: number) {
    if (!options.length) return;
    const next = (i + options.length) % options.length;
    setIndex(next);
    list.current?.children[next]?.scrollIntoView({ block: "nearest" });
  }
  return (
    <div class="library">
      <div class="lookup">
        <Search />
        <input
          type="text"
          role="combobox"
          aria-autocomplete="list"
          aria-controls="traces"
          aria-expanded="true"
          aria-activedescendant={active ? "trace-" + index : undefined}
          ref={field}
          value={q}
          placeholder="Search traces, topics or questions…"
          aria-label="Find a trace"
          onInput={(e) => {
            setQ(e.currentTarget.value);
            setIndex(0);
            list.current!.scrollTop = 0;
          }}
          onKeyDown={(e) => {
            if (e.isComposing) return;
            if (e.key === "ArrowDown" || e.key === "ArrowUp") {
              e.preventDefault();
              navigate(index + (e.key === "ArrowDown" ? 1 : -1));
            }
            if (e.key === "Enter" && active) {
              e.preventDefault();
              load(active.source);
            }
          }}
        />
        {q && (
          <button
            aria-label="Clear search"
            onClick={() => {
              setQ("");
              setIndex(0);
              field.current?.focus();
            }}
          >
            <X />
          </button>
        )}
      </div>
      <div class="collections">
        {["Examples", "Field data", "Recent"].map((name, i) => {
          const Icon = [LibraryBig, Radio, History][i];
          return (
            <button
              key={i}
              aria-pressed={tab === i}
              onClick={() => {
                setTab(i);
                setIndex(0);
                setQ("");
                list.current!.scrollTop = 0;
                field.current?.focus();
              }}
            >
              <Icon />
              {name}
            </button>
          );
        })}
        <button class="bring" onClick={upload}>
          <Upload /> Import
        </button>
      </div>
      <div class="shelf">
        <div
          class="traces"
          id="traces"
          role="listbox"
          aria-label="Traces"
          ref={list}
        >
          {options.map((item, i) => (
            <div
              key={item.title + i}
              id={"trace-" + i}
              role="option"
              aria-selected={i === index}
              class={"book " + color(item.index)}
              onPointerMove={(e) => {
                if (e.pointerType === "mouse" && index !== i) setIndex(i);
              }}
              onClick={() => load(item.source)}
            >
              <span class="tile">
                <item.Icon />
              </span>
              <span class="booktitle">
                <strong>{item.title}</strong>
                <small>{item.subtitle}</small>
              </span>
              {source === item.source ? (
                <Check class="selected" aria-label="Current trace" />
              ) : (
                <ArrowRight class="go" />
              )}
            </div>
          ))}
        </div>
        {active ? (
          <Preview item={active} />
        ) : (
          <div class="nothing" role="status">
            {q
              ? "No matching traces. Try drift, incident or retry."
              : "Your previous traces will appear here during this session."}
          </div>
        )}
      </div>
      <div class="libfoot">
        <span>
          <kbd>
            <ArrowUp />
          </kbd>
          <kbd>
            <ArrowDown />
          </kbd>{" "}
          Preview{" "}
          <kbd>
            <CornerDownLeft />
          </kbd>{" "}
          Open
        </span>
        <span>
          <kbd>Esc</kbd> Close
        </span>
      </div>
    </div>
  );
}
