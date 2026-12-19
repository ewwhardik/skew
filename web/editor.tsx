import { fromActions } from "../core/actions.ts";
import { useRef, useState, useEffect, useMemo } from "preact/hooks";
import { FileCode2, RotateCcw, Download, ArrowRight } from "lucide-preact";
import { verify } from "../core/proof.ts";
import { JSON_LIMIT } from "../core/json.ts";
import { fromJaeger } from "../core/jaeger.ts";
import { solve, verdict } from "../core/solve.ts";
import { parse, TraceError } from "../core/trace.ts";
import checkout from "../examples/checkout.skew";
export function save(name: string, text: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([text], { type: "application/octet-stream" }),
  );
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

function describe(text: string) {
  if (!text.trim()) return "Waiting for a trace";
  if (text.trimStart().startsWith("{")) {
    if (text.length > JSON_LIMIT) return "JSON exceeds 2 MiB.";
    try {
      const data = JSON.parse(text);
      if (data?.format === "skew/1") return "Skew proof · Review to verify";
      if (Array.isArray(data?.jobs))
        return "GitHub Actions · Review timestamp assumptions";
      return "JSON · Review to convert";
    } catch {
      return "Incomplete or invalid JSON";
    }
  }
  try {
    const t = parse(text);
    return [
      t.clocks.length + " clocks",
      t.spans.length + " spans",
      t.links.length + " rules",
      verdict(solve(t)),
    ].join(" · ");
  } catch (e) {
    return (e as Error).message;
  }
}

export function Editor({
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
  const [summary, describeSource] = useState(() => describe(value));
  const [scroll, scrollTo] = useState(0);
  const [drag, highlight] = useState(false);
  const serial = useRef(0);
  const totalLines = useMemo(() => {
    let count = 1;
    for (let i = 0; i < value.length; i++) if (value[i] === "\n") count++;
    return count;
  }, [value]);
  useEffect(() => {
    const task = setTimeout(() => describeSource(describe(value)), 200);
    return () => clearTimeout(task);
  }, [value]);
  const json = value.trimStart().startsWith("{");
  const input = useRef<HTMLInputElement>(null),
    editor = useRef<HTMLTextAreaElement>(null);
  async function open(file: File) {
    const token = ++serial.current;
    try {
      if (file.size > JSON_LIMIT)
        throw new Error(
          "File too large. Use a trace up to 512 KiB or JSON up to 2 MiB.",
        );
      const text = new TextDecoder("utf-8", {
        fatal: true,
        ignoreBOM: true,
      }).decode(await file.arrayBuffer());
      if (token !== serial.current) return;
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
      if (editor.current) editor.current.scrollTop = 0;
    } catch (e) {
      if (token === serial.current) setError((e as Error).message);
    }
  }
  function submit() {
    serial.current++;
    try {
      if (json) {
        if (value.length > JSON_LIMIT) throw new Error("JSON exceeds 2 MiB.");
        const data = JSON.parse(value);
        if (Array.isArray(data?.jobs) && !data?.format && !data?.data) {
          setValue(fromActions(value));
          setError(
            "Converted. Assumes each UTC timestamp is truncated to whole seconds. Check the clock bounds before applying.",
          );
        } else if (data?.format === "skew/1") {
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
    <div
      class={"sourcebox" + (drag ? " dragging" : "")}
      onDragOver={(e) => {
        if (e.dataTransfer?.types.includes("Files")) {
          e.preventDefault();
          highlight(true);
        }
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          highlight(false);
      }}
      onDrop={(e) => {
        e.preventDefault();
        highlight(false);
        const files = e.dataTransfer?.files;
        if (!files || files.length !== 1) {
          setError("Drop one trace or proof at a time.");
          return;
        }
        void open(files[0]);
      }}
    >
      {importing && (
        <p>
          Drop a file here or paste a trace below. Skew reads .skew files,
          Jaeger JSON, GitHub Actions jobs and exported proofs locally.
        </p>
      )}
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
            serial.current++;
            setValue(importing ? checkout : source);
            setError("");
          }}
        >
          <RotateCcw />
          {importing ? "Use example" : "Reset"}
        </button>
      </div>
      <div class="sourceframe">
        <div class="sourcehead">
          <span>{json ? "JSON" : "Trace source"}</span>
          <span>{value.length.toLocaleString("en-US")} characters</span>
        </div>
        <div class="codefield">
          <div aria-hidden="true" class="numbers">
            <div style={{ transform: "translateY(" + -(scroll % 20) + "px)" }}>
              {Array.from(
                { length: Math.min(32, totalLines - Math.floor(scroll / 20)) },
                (_, i) => Math.floor(scroll / 20) + 1 + i,
              ).join("\n")}
            </div>
          </div>
          <textarea
            aria-label="Trace source"
            wrap="off"
            autoComplete="off"
            autoCorrect="off"
            spellcheck={false}
            placeholder="# Paste your trace here, or load an example"
            onKeyDown={(e) => {
              if ((e.metaKey || e.ctrlKey) && e.key === "Enter") {
                e.preventDefault();
                submit();
              }
            }}
            onScroll={(e) => scrollTo(e.currentTarget.scrollTop)}
            value={value}
            onInput={(e) => {
              serial.current++;
              setValue(e.currentTarget.value);
              setError("");
            }}
            ref={editor}
          />
        </div>
        <div class="sourcestatus" role="status">
          {summary}
        </div>
      </div>
      {json &&
        !summary.startsWith("GitHub Actions") &&
        !summary.startsWith("Skew proof") && (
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
    </div>
  );
}

export function Guide() {
  return (
    <>
      <h3>Did the payment beat the timeout?</h3>
      <p>
        Open Trace library with / or the trace title. Use the arrow keys to
        preview examples and Enter to open. In Checkout timeout, A is the
        gateway timeout and B is the end of payment capture. The clocks
        disagree. Drag the replay slider to see two opposite answers that fit
        exactly the same logs.
      </p>
      <h3>Reading the timeline</h3>
      <p>
        Select What would settle it? to find which single-clock measurements
        would prove the order. Export a hypothetical proof to check a proposed
        measurement separately. Change clock bounds below the chart and use Undo
        to restore the original evidence.
      </p>
      <p>
        Test rules lets you exclude a timing assumption and verify a separate
        scenario. Open one to explore the timeline, then Undo to return. In the
        editor, use Ctrl or Command with Enter to apply.
      </p>
      <p>
        Use Scan pairs to check every pair of endpoints on different clocks.
        Ruled out means the recorded order or tie cannot be true. Select a
        finding to replay it and inspect the proof.
      </p>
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
        Use separate clocks for segments. Drift bounds elapsed time between two
        events in parts per million. Shift bounds the change in correction after
        a clock jump or a noisy reading. Try Drifting sensor from the title
        menu.{" "}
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
