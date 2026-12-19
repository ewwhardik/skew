import { fromActions } from "../core/actions.ts";
import { useRef, useState } from "preact/hooks";
import { FileCode2, RotateCcw, Download, ArrowRight } from "lucide-preact";
import { verify } from "../core/proof.ts";
import { JSON_LIMIT } from "../core/json.ts";
import { fromJaeger } from "../core/jaeger.ts";
import { TraceError } from "../core/trace.ts";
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
  const json = value.trimStart().startsWith("{");
  const input = useRef<HTMLInputElement>(null),
    editor = useRef<HTMLTextAreaElement>(null);
  async function open(file: File) {
    try {
      if (file.size > JSON_LIMIT)
        throw new Error(
          "File too large. Use a trace up to 512 KiB or JSON up to 2 MiB.",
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
    <>
      <p>
        Paste a trace or open a .skew file, Jaeger JSON, GitHub Actions jobs
        JSON or an exported proof. Everything stays on this device.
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
        wrap="off"
        autoComplete="off"
        autoCorrect="off"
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

export function Guide() {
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
        Select What would settle it? to find which single-clock measurements
        would prove the order. Export a hypothetical proof to check a proposed
        measurement separately. Change clock bounds below the chart and use Undo
        to restore the original evidence.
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
