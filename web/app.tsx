import { render } from "preact";
import { useEffect, useRef, useState, useMemo } from "preact/hooks";
import {
  BookOpen,
  Upload,
  Download,
  ChevronDown,
  Pencil,
  ArrowUpDown,
  Shuffle,
  ArrowUpRight,
  Check,
  Layers,
  Link2,
  ChartGantt,
  X,
  FileCode2,
  TriangleAlert,
  GitCompareArrows,
  ShieldCheck,
  ArrowRight,
  RotateCcw,
} from "lucide-preact";
import { parse, ms, withPair, TraceError } from "../core/trace.ts";
import type { Span, Trace } from "../core/trace.ts";
import { solve, replay, verdict, alternatives } from "../core/solve.ts";
import type { Solution } from "../core/solve.ts";
import { certificate, verify, PROOF_BYTES } from "../core/proof.ts";
import { fromJaeger } from "../core/jaeger.ts";
import { Timeline, SpanInfo, signed } from "./chart.tsx";
import checkout from "../examples/checkout.skew";
import retry from "../examples/retry.skew";
import tie from "../examples/tie.skew";
import conflict from "../examples/conflict.skew";
import "./style.css";

const scenarios = [checkout, retry, tie, conflict];
type Modal = "guide" | "edit" | "proof" | "import" | Span | null;

function save(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: "application/octet-stream" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function App() {
  const [source, setSource] = useState(checkout);
  const [modal, setModal] = useState<Modal>(null);
  const [notice, setNotice] = useState("");
  const [recorded, setRecorded] = useState(false);
  const [target, setTarget] = useState<bigint | null>(null);
  const [version, setVersion] = useState(0);
  const dialog = useRef<HTMLDialogElement>(null);
  const { t, s, proof } = useMemo(() => {
    const t = parse(source),
      s = solve(t),
      proof = certificate(source, s);
    verify(proof, source);
    return { t, s, proof };
  }, [source]);
  useEffect(() => {
    if (modal) dialog.current?.showModal();
    else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4200);
    return () => clearTimeout(id);
  }, [notice]);
  const raw = s.kind === "conflict" || recorded;
  const delta = s.kind === "range" ? (target ?? s.max.delta) : 0n;
  const offsets = raw ? Array(t.clocks.length + 1).fill(0n) : replay(s, delta);
  function load(text: string, reset = true) {
    parse(text);
    setSource(text);
    setRecorded(false);
    setTarget(null);
    if (reset) setVersion((v) => v + 1);
    setModal(null);
  }
  function compare(a: string, b: string) {
    try {
      load(withPair(source, a, b), false);
    } catch (e) {
      setNotice(String(e));
    }
  }
  function choose(which: "a" | "b", id: string) {
    compare(which === "a" ? id : t.a.id, which === "b" ? id : t.b.id);
  }
  const exportProof = () => save("skew-proof.json", proof);
  const title =
    typeof modal === "object"
      ? modal?.label
      : {
          guide: "How Skew works",
          edit: "Edit trace",
          proof: "Order proof",
          import: "Import trace",
        }[modal];
  return (
    <>
      <header>
        <div class="wrap nav">
          <div class="brand">
            <svg viewBox="0 0 34 32" aria-hidden="true">
              <path d="M11 2H34L29 9H6ZM6 12H29L24 19H1ZM5 22H24L19 29H0Z" />
            </svg>
            Skew
          </div>
          <div class="actions">
            <button class="help" onClick={() => setModal("guide")}>
              <BookOpen />
              Guide
            </button>
            <i class="divider" />
            <button class="btn" onClick={() => setModal("import")}>
              <Upload />
              Import<span class="wide"> trace</span>
            </button>
            <button class="btn primary" onClick={exportProof}>
              <Download />
              Export<span class="wide"> proof</span>
            </button>
          </div>
        </div>
      </header>
      <div class="wrap workspace">
        <div class="intro">
          <div class="identity">
            <div class="heading">
              <h1>{t.title}</h1>
              <ChevronDown />
              <select
                aria-label="Load example"
                value=""
                onChange={(e) => {
                  load(scenarios[Number(e.currentTarget.value)]);
                  e.currentTarget.value = "";
                }}
              >
                <option value="" disabled>
                  Load an example
                </option>
                {scenarios.map((src, i) => (
                  <option key={i} value={i}>
                    {parse(src).title}
                  </option>
                ))}
              </select>
            </div>
            {scenarios.includes(source) && <span class="sample">Example</span>}
            <div class="meta">
              <span>
                <Layers />
                {t.clocks.length} services
              </span>
              <span>
                <ChartGantt />
                {t.spans.length} spans
              </span>
              <span>
                <Link2 />
                {t.links.length} links
              </span>
            </div>
          </div>
          <button class="btn edit" onClick={() => setModal("edit")}>
            <Pencil />
            Edit trace
          </button>
        </div>
        <Timeline
          key={version}
          t={t}
          s={s}
          offsets={offsets}
          recorded={raw}
          setRecorded={setRecorded}
          inspect={setModal}
        />
        {s.kind === "conflict" ? (
          <div class="card warning">
            <h2>
              <TriangleAlert />
              Conflicting evidence
            </h2>
            <p>
              No clock settings satisfy lines {s.cycle.map(Math.abs).join(", ")}{" "}
              together. The timeline shows recorded times.
            </p>
            <button class="btn" onClick={() => setModal("proof")}>
              Inspect contradiction
              <ArrowRight />
            </button>
          </div>
        ) : (
          <section class="card comparison">
            <div class="selects">
              <h2>
                <GitCompareArrows />
                Compare events
              </h2>
              <div class="pairs">
                {(["a", "b"] as const).map((key, i) => (
                  <label class={"event p" + i} key={key}>
                    <b>{key.toUpperCase()}</b>
                    <select
                      aria-label={"Event " + key.toUpperCase()}
                      value={t[key].id}
                      onChange={(e) => choose(key, e.currentTarget.value)}
                    >
                      {Array.from(t.events.values()).map((e) => (
                        <option key={e.id} value={e.id}>
                          {t.clocks[e.clock - 1].name} · {e.id}
                        </option>
                      ))}
                    </select>
                    <ChevronDown />
                  </label>
                ))}
                <button
                  aria-label="Swap events"
                  title="Swap events"
                  class="swap btn"
                  onClick={() => compare(t.b.id, t.a.id)}
                >
                  <ArrowUpDown />
                </button>
              </div>
            </div>
            <Result
              s={s}
              delta={delta}
              raw={raw}
              observed={t.b.time - t.a.time}
              showProof={() => setModal("proof")}
              seek={(n) => {
                setTarget(n);
                setRecorded(false);
              }}
            />
          </section>
        )}
        <footer>
          <span>
            <ShieldCheck />
            Verified locally · No data uploaded
          </span>
          <a
            href="https://github.com/ewwhardik/skew"
            target="_blank"
            rel="noreferrer"
          >
            Source code
            <ArrowUpRight />
          </a>
        </footer>
      </div>
      <dialog
        ref={dialog}
        onCancel={() => setModal(null)}
        onClick={(e) => {
          if (e.target === dialog.current) setModal(null);
        }}
      >
        {modal && (
          <div class="dialogbody">
            <div class="modalhead">
              <h2>{title}</h2>
              <button aria-label="Close" onClick={() => setModal(null)}>
                <X />
              </button>
            </div>
            {modal === "guide" ? (
              <Guide />
            ) : modal === "edit" || modal === "import" ? (
              <Editor
                source={source}
                load={load}
                importing={modal === "import"}
              />
            ) : modal === "proof" ? (
              <Proof source={source} s={s} t={t} exportProof={exportProof} />
            ) : (
              <SpanInfo span={modal} t={t} choose={choose} offsets={offsets} />
            )}
          </div>
        )}
      </dialog>
      {notice && (
        <div role="alert" class="toast">
          {notice}
        </div>
      )}
    </>
  );
}

type ResultProps = {
  s: Extract<Solution, { kind: "range" }>;
  delta: bigint;
  raw: boolean;
  observed: bigint;
  showProof: () => void;
  seek: (n: bigint) => void;
};
function Result({ s, delta, raw, observed, showProof, seek }: ResultProps) {
  const low = s.min.delta,
    high = s.max.delta;
  const ambiguous = low <= 0n && high >= 0n && low !== high;
  const explanation =
    low < 0n && high > 0n
      ? `B could happen ${ms(-low)} ms before A or ${ms(high)} ms after it.`
      : low === high && low === 0n
        ? "Both events must happen at the same time."
        : `${low >= 0n ? "B" : "A"} follows ${low >= 0n ? "A" : "B"} by ${ms(low >= 0n ? low : -high)} to ${ms(low >= 0n ? high : -low)} ms.`;
  const gap = raw ? observed : delta;
  const position = gap < low ? low : gap > high ? high : gap;
  return (
    <div class="result">
      <div class="resulthead">
        <h2 aria-live="polite" class={ambiguous ? "uncertain" : "certain"}>
          {ambiguous ? <Shuffle /> : <Check />}
          {verdict(s)}
        </h2>
        <button class="prooflink" onClick={showProof}>
          View proof
          <ArrowRight />
        </button>
      </div>
      <p>{explanation}</p>
      <div class="playhead">
        <span>
          {raw ? "Recorded gap" : "Replay gap"} <span class="mono">B − A</span>
        </span>
        <strong class="mono">{signed(gap)} ms</strong>
      </div>
      {low !== high ? (
        <>
          <input
            class="scrub"
            type="range"
            aria-label="Replay gap"
            aria-valuetext={signed(position) + " milliseconds"}
            min={String(low)}
            max={String(high)}
            step="1"
            value={String(position)}
            style={{
              "--progress":
                (100 * Number(position - low)) / Number(high - low) + "%",
            }}
            onInput={(e) => seek(BigInt(e.currentTarget.value))}
          />
          <div class="ends">
            <button onClick={() => seek(low)}>{signed(low)} ms</button>
            {low < 0n && high > 0n && (
              <button class="tie" onClick={() => seek(0n)}>
                Tie
              </button>
            )}
            <button onClick={() => seek(high)}>{signed(high)} ms</button>
          </div>
        </>
      ) : (
        <small>The evidence fixes this gap exactly.</small>
      )}
    </div>
  );
}

function Proof({
  source,
  s,
  t,
  exportProof,
}: {
  source: string;
  s: Solution;
  t: Trace;
  exportProof: () => void;
}) {
  const lines = source.replaceAll("\r\n", "\n").split("\n");
  const choices = s.kind === "conflict" ? alternatives(t, s.cycle) : [];
  function citations(path: number[]) {
    return path.length ? (
      path.map((ref) => (
        <p class="cite" key={ref}>
          <small>
            L{Math.abs(ref)} · {ref < 0 ? "lower" : "upper"}
          </small>
          <code>{lines[Math.abs(ref) - 1]}</code>
        </p>
      ))
    ) : (
      <p>Same clock. Its correction cancels.</p>
    );
  }
  return (
    <>
      <h3>
        <ShieldCheck />
        Verified · {verdict(s)}
      </h3>
      {s.kind === "conflict" ? (
        <>
          <p>
            These bounds form a cycle requiring a time to be earlier than
            itself. Check their delay and clock assumptions.
          </p>
          {citations(s.cycle)}
          <h3>What would make this possible?</h3>
          {choices.length ? (
            <>
              <p>
                Each option shows the smallest change to one bound that would
                allow a valid timeline. Check the measurement before editing the
                trace.
              </p>
              {choices.map((c) => (
                <p class="cite" key={c.line}>
                  Line {c.line} · Move the {c.side} bound to {ms(c.value)} ms
                  (change of {ms(c.slack)} ms).
                </p>
              ))}
            </>
          ) : (
            <p>
              No single clock or delay bound can restore consistency within the
              input limits.
            </p>
          )}
        </>
      ) : (
        <>
          <p>
            Compare {t.b.id} minus {t.a.id}. Each bound follows from these input
            lines and is attained by the corrections shown.
          </p>
          {[s.min, s.max].map(({ delta, path, offsets }, i) => (
            <div key={i}>
              <h3>
                {i ? "Maximum" : "Minimum"} · {signed(delta)} ms
              </h3>
              {citations(path)}
              <p>
                {t.clocks
                  .map((c, i) => c.name + " " + signed(offsets[i + 1]) + " ms")
                  .join(" · ")}
              </p>
            </div>
          ))}
        </>
      )}
      <p>
        The exported proof includes the entire trace. Verify it with{" "}
        <code>node cli.ts --verify skew-proof.json</code>.
      </p>
      <button class="btn primary" onClick={exportProof}>
        <Download />
        Export proof
      </button>
    </>
  );
}

function Editor({
  source,
  load,
  importing,
}: {
  source: string;
  load: (src: string) => void;
  importing: boolean;
}) {
  const [value, setValue] = useState(importing ? "" : source),
    [error, setError] = useState("");
  const [radius, setRadius] = useState("");
  const json = value.trimStart().startsWith("{");
  const input = useRef<HTMLInputElement>(null),
    editor = useRef<HTMLTextAreaElement>(null);
  async function open(file: File) {
    try {
      if (file.size > PROOF_BYTES)
        throw new Error(
          "File too large. Use a trace up to 64 KiB or JSON up to 256 KiB.",
        );
      const text = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(await file.arrayBuffer());
      if (
        text.trimStart().startsWith("{") &&
        JSON.parse(text)?.format === "skew/1"
      ) {
        verify(text);
        setValue(JSON.parse(text).source);
        setError("Proof verified. Apply to open its trace.");
      } else {
        setValue(text);
        setError("");
      }
    } catch (e) {
      setError((e as Error).message);
    }
  }
  function submit() {
    try {
      if (json) {
        if (value.length > PROOF_BYTES)
          throw new Error("JSON exceeds 256 KiB.");
        if (JSON.parse(value)?.format === "skew/1") {
          verify(value);
          setValue(JSON.parse(value).source);
          setError("Proof verified. Apply to open its trace.");
        } else {
          if (!radius)
            throw new Error(
              "Provide a clock uncertainty bound in milliseconds.",
            );
          setValue(fromJaeger(value, radius));
          setError(
            "Converted. Check the assumed bounds and add any known links before applying.",
          );
        }
      } else load(value);
    } catch (e) {
      setError((e as Error).message);
      if (e instanceof TraceError && e.line) {
        const el = editor.current!,
          lines = value.split("\n"),
          start =
            lines.slice(0, e.line - 1).join("\n").length +
            (e.line === 1 ? 0 : 1);
        el.focus();
        el.setSelectionRange(start, start + lines[e.line - 1].length);
        el.scrollTop = Math.max(0, (e.line - 3) * 20);
      }
    }
  }
  return (
    <>
      <p>
        Paste a trace or open a .skew file, Jaeger JSON or exported proof.
        Everything stays on this device.
      </p>
      <input
        ref={input}
        type="file"
        hidden
        onChange={(e) => {
          const file = e.currentTarget.files?.[0];
          if (file) void open(file);
          e.currentTarget.value = "";
        }}
      />
      <div class="editoractions">
        <button class="btn" onClick={() => input.current?.click()}>
          <FileCode2 />
          Open file
        </button>
        <button
          class="help"
          onClick={() => {
            setValue(importing ? checkout : source);
            setError("");
          }}
        >
          <RotateCcw />
          {importing ? "Use example" : "Reset"}
        </button>
      </div>
      <textarea
        aria-label="Trace source"
        spellcheck={false}
        placeholder={checkout}
        value={value}
        onInput={(e) => {
          setValue(e.currentTarget.value);
          setError("");
        }}
        ref={editor}
      />
      {json && (
        <label class="radius">
          Jaeger clock uncertainty (± ms per process)
          <input
            placeholder="e.g. 10"
            value={radius}
            onInput={(e) => setRadius(e.currentTarget.value)}
          />
        </label>
      )}
      {error && (
        <p
          class={/^(Proof verified|Converted)/.test(error) ? "ok" : "error"}
          role="alert"
        >
          {error}
        </p>
      )}
      <div class="editoractions">
        <button
          class="btn"
          onClick={() => save(json ? "trace.json" : "trace.skew", value)}
          disabled={!value}
        >
          <Download />
          Save file
        </button>
        <button class="btn primary" onClick={submit}>
          {json ? "Review JSON" : "Apply trace"}
          <ArrowRight />
        </button>
      </div>
    </>
  );
}

function Guide() {
  return (
    <>
      <h3>Did the payment beat the timeout?</h3>
      <p>
        In Checkout timeout, A is the gateway timeout and B is the end of
        payment capture. The clocks disagree. Drag the replay slider to see two
        opposite answers that fit exactly the same logs.
      </p>
      <h3>Reading the timeline</h3>
      <p>
        Recorded shows original timestamps. Corrected shows one possible
        history. Stripes mark the full extent a span can occupy. Arrows connect
        events with known delay limits. Select any span to compare its start or
        end.
      </p>
      <p>
        A positive gap means A came first. A negative gap means B came first.
        Zero means a tie. The proof lists the evidence that rules out a wider
        gap.
      </p>
      <h3>Bring your own trace</h3>
      <p>
        Use one clock per time source. Each correction is constant and added to
        all timestamps on that clock. Use decimal milliseconds, up to three
        fractional digits. Links constrain elapsed time inclusively.
      </p>
      <pre>{`clock api 0 0
clock db -5 5
span read api 0 10 Read
span query db 3 12 Query
link read.start query.start 0 6
compare read.end query.end`}</pre>
      <p>
        Only declared links constrain different clocks. Clock drift and
        measurement error within a clock are outside this model.{" "}
        <a
          href="https://github.com/ewwhardik/skew#trace-format"
          target="_blank"
          rel="noreferrer"
        >
          Full format and limits
        </a>
      </p>
    </>
  );
}
render(<App />, document.querySelector("#app")!);
