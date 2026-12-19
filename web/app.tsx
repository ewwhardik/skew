import { render } from "preact";
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  useMemo,
} from "preact/hooks";
import {
  BookOpen,
  Upload,
  Download,
  ChevronDown,
  Pencil,
  ArrowUpDown,
  ArrowUpRight,
  ArrowRight,
  LibraryBig,
  Layers,
  Link2,
  ChartGantt,
  X,
  TriangleAlert,
  Sun,
  Moon,
  Undo2,
  Redo2,
  ShieldCheck,
  FlaskConical,
  Radar,
} from "lucide-preact";
import { parse, withPair, ms } from "../core/trace.ts";
import type { Span, Clock } from "../core/trace.ts";
import { solve, replay } from "../core/solve.ts";

import { certificate, verify } from "../core/proof.ts";
import { Rules } from "./rules.tsx";
import { Plan } from "./plan.tsx";
import { Editor, Guide, save } from "./editor.tsx";
import { Constraints, EditClock, EventPicker } from "./constraints.tsx";
import { Proof, Result, Playback } from "./evidence.tsx";
import { ScanDialog } from "./scan.tsx";
import { Timeline, SpanInfo } from "./chart.tsx";
import { Library, initial, scenario } from "./library.tsx";
import "./style.css";
import "./glass.css";
import "./explore.css";

// The ribbons are decorative. Keep them outside the plot's time scale.
const backdrop = (
  <div class="atmosphere" aria-hidden="true">
    <svg viewBox="0 0 1600 520" preserveAspectRatio="none">
      <defs>
        <linearGradient id="ribbon">
          <stop stop-color="#36cecb" stop-opacity="0" />
          <stop offset=".35" stop-color="#49ebd7" />
          <stop offset=".74" stop-color="#649efe" />
          <stop offset="1" stop-color="#ac87ff" stop-opacity=".16" />
        </linearGradient>
      </defs>
      <g fill="none" stroke="url(#ribbon)" stroke-width="1">
        {Array.from({ length: 36 }, (_, i) => (
          <path
            key={i}
            d={`M-10 ${110 + i * 6} C 350 ${440 - i * 7} 610 ${-125 + i * 7} 967 ${131 + i * 2} S 1460 ${120 - i * 8} 1640 ${44 + 6 * i}`}
          />
        ))}
      </g>
    </svg>
  </div>
);

type Modal =
  | "library"
  | "rules"
  | "a"
  | "b"
  | "guide"
  | "edit"
  | "plan"
  | "proof"
  | "import"
  | "scan"
  | Span
  | Clock
  | null;

function App() {
  const [history, setHistory] = useState({
    past: [] as string[],
    source: initial,
    future: [] as string[],
  });
  const { past, source, future } = history;
  const [light, setLight] = useState(() => {
    try {
      return localStorage.getItem("skew.theme") === "light";
    } catch {
      return false;
    }
  });
  useLayoutEffect(() => {
    document.documentElement.dataset.theme = light ? "light" : "dark";
    try {
      localStorage.setItem("skew.theme", light ? "light" : "dark");
    } catch {
      /* Private browsing without storage. */
    }
  }, [light]);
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
  useLayoutEffect(() => {
    if (modal) {
      dialog.current?.showModal();
      if (dialog.current) dialog.current.scrollTop = 0;
      dialog.current
        ?.querySelector<HTMLInputElement>(".lookup input,.eventsearch input")
        ?.focus();
    } else dialog.current?.close();
  }, [modal]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => setNotice(""), 4200);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    function openLibrary(e: KeyboardEvent) {
      if (
        e.isComposing ||
        e.defaultPrevented ||
        modal ||
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (
        e.key === "/" ||
        ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k")
      ) {
        e.preventDefault();
        setModal("library");
      }
    }
    window.addEventListener("keydown", openLibrary);
    return () => window.removeEventListener("keydown", openLibrary);
  }, [modal]);
  const example = scenario(source);
  const raw = s.kind === "conflict" || recorded;
  const delta = s.kind === "range" ? (target ?? s.max.delta) : 0n;
  const offsets = raw
    ? Array<bigint>(t.clocks.length + 1).fill(0n)
    : replay(s, delta);
  function load(text: string, reset = true) {
    parse(text);
    if (source !== text)
      setHistory({
        past: [...past.slice(-19), source],
        source: text,
        future: [],
      });
    resetView(reset);
  }
  function travel(back: boolean) {
    if (back && past.length)
      setHistory({
        past: past.slice(0, -1),
        source: past.at(-1)!,
        future: [source, ...future],
      });
    else if (!back && future.length)
      setHistory({
        past: [...past, source],
        source: future[0],
        future: future.slice(1),
      });
    else return;
    resetView(true);
  }
  function resetView(reset: boolean) {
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
  const excluded = useMemo(
    () =>
      source
        .split("\n")
        .filter((line) => line.startsWith("# HYPOTHETICAL omitted ")).length,
    [source],
  );
  const exportProof = () =>
    save(
      source.includes("# HYPOTHETICAL")
        ? "skew-hypothetical-proof.json"
        : "skew-proof.json",
      proof,
    );
  const title =
    typeof modal === "object"
      ? modal && ("name" in modal ? "Edit " + modal.name : modal.label)
      : {
          rules: "Test timing rules",
          library: "Trace library",
          guide: "How Skew works",
          a: "Choose event A",
          b: "Choose event B",
          edit: "Edit trace",
          proof: "Order proof",
          plan: "What would settle it?",
          scan: "Event order scan",
          import: "Import trace",
        }[modal];
  return (
    <>
      {backdrop}
      <header>
        <div class="wrap nav">
          <div class="brand">
            <svg viewBox="0 0 34 32" aria-hidden="true">
              <path d="M11 2H34L29 9H6Z" />
              <path d="M6 12H29L24 19H1Z" />
              <path d="M5 22H24L19 29H0Z" />
            </svg>
            Skew <span>Trace explorer</span>
          </div>
          <div class="actions">
            <button
              aria-label="Guide"
              class="help"
              onClick={() => setModal("guide")}
            >
              <BookOpen />
              <span>Guide</span>
            </button>
            <button
              class="help theme"
              title={light ? "Use dark theme" : "Use light theme"}
              aria-label={light ? "Use dark theme" : "Use light theme"}
              onClick={() => setLight(!light)}
            >
              {light ? <Moon /> : <Sun />}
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
            <h1 class="heading">
              <button
                class="opener"
                aria-haspopup="dialog"
                aria-expanded={modal === "library"}
                aria-keyshortcuts="Control+k Meta+k /"
                title="Open trace library ( / )"
                onClick={() => setModal("library")}
              >
                <span>{t.title}</span>
                <ChevronDown />
              </button>
            </h1>
            <button
              class="librarykey"
              aria-haspopup="dialog"
              onClick={() => setModal("library")}
            >
              <LibraryBig />
              Trace library <kbd>/</kbd>
            </button>
            <div class="meta">
              {example && <span class="origin">{example.category}</span>}
              <span>
                <Layers />
                {t.clocks.length} clock{t.clocks.length === 1 ? "" : "s"}
              </span>
              <span>
                <ChartGantt />
                {t.spans.length} span{t.spans.length === 1 ? "" : "s"}
              </span>
              <span>
                <Link2 />
                {t.links.length} rule{t.links.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
          <div class="traceactions">
            <div class="zoom history">
              <button
                disabled={!past.length}
                title="Undo"
                aria-label="Undo"
                onClick={() => travel(true)}
              >
                <Undo2 />
              </button>
              <button
                disabled={!future.length}
                title="Redo"
                aria-label="Redo"
                onClick={() => travel(false)}
              >
                <Redo2 />
              </button>
            </div>
            {!!t.links.length && (
              <button class="btn tryrules" onClick={() => setModal("rules")}>
                <FlaskConical />
                Test rules
              </button>
            )}
            {s.kind === "range" && (
              <button class="btn scanbtn" onClick={() => setModal("scan")}>
                <Radar />
                Scan pairs
              </button>
            )}
            <button class="btn edit" onClick={() => setModal("edit")}>
              <Pencil />
              Edit trace
            </button>
          </div>
        </div>
        {source.startsWith(
          "title GitHub Actions run 50462800499\n# Assumes",
        ) && (
          <p class="note">
            <a
              href="https://github.com/ewwhardik/skew/actions/runs/50462800499"
              target="_blank"
              rel="noreferrer"
            >
              Skew’s own deployment
            </a>{" "}
            · How long after browser tests did publishing start? Each UTC
            timestamp is assumed truncated to seconds.
          </p>
        )}
        {source.includes("# Reconstructed from GitHub's October 21") && (
          <p class="note">
            Reconstruction of{" "}
            <a
              href="https://github.blog/news-insights/company-news/oct21-post-incident-analysis/"
              target="_blank"
              rel="noreferrer"
            >
              GitHub’s incident report
            </a>
            . The example assumes truncated minutes and exactly 43 seconds of
            lost connectivity. Times start at 22:52 UTC.
          </p>
        )}
        {excluded > 0 && (
          <p class="note uncertain">
            Hypothetical scenario · {excluded} timing{" "}
            {excluded === 1 ? "rule" : "rules"} excluded. See Edit trace for the
            original rules.
          </p>
        )}
        {source.includes("# HYPOTHETICAL calibration") && (
          <p class="note uncertain">
            Hypothetical calibration · This preview assumes a measurement. Check
            the trace before relying on this result.
          </p>
        )}
        <div class="bench">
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
                No clock settings satisfy lines{" "}
                {s.cycle.map(Math.abs).join(", ")} together. The timeline shows
                recorded times.
              </p>
              <button class="btn" onClick={() => setModal("proof")}>
                Inspect contradiction
                <ArrowRight />
              </button>
            </div>
          ) : (
            <section class="card comparison">
              <Result
                checkout={source === initial}
                s={s}
                plan={() => setModal("plan")}
                showProof={() => setModal("proof")}
              />
              <div class="selects">
                <h3>Compare events</h3>
                <div class="pairs">
                  {(["a", "b"] as const).map((key, i) => (
                    <button
                      class={"event p" + i}
                      key={key}
                      aria-haspopup="dialog"
                      onClick={() => setModal(key)}
                    >
                      <b>{key.toUpperCase()}</b>
                      <span class="eventname">
                        <strong>{t.clocks[t[key].clock - 1].name}</strong>
                        <small>{t[key].id}</small>
                      </span>
                      <span class="mono">
                        {ms(t[key].time + offsets[t[key].clock])} ms
                      </span>
                      <ChevronDown />
                    </button>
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
              <Playback
                key={version + "-" + t.a.id + "-" + t.b.id}
                paused={!!modal}
                s={s}
                delta={delta}
                raw={raw}
                observed={t.b.time - t.a.time}
                seek={(n) => {
                  setTarget(n);
                  setRecorded(false);
                }}
              />
            </section>
          )}
        </div>
        <Constraints
          key={version}
          t={t}
          s={s}
          offsets={offsets}
          raw={raw}
          inspect={setModal}
        />
        <footer>
          <span>
            <ShieldCheck />
            Verified locally · No data uploaded
          </span>
          {location.protocol !== "file:" && (
            <a href="./index.html" download="skew.html">
              <Download />
              Download offline app
            </a>
          )}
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
        data-view={typeof modal === "string" ? modal : "detail"}
        aria-label={title ?? undefined}
        ref={dialog}
        onCancel={() => setModal(null)}
        onClick={(e) => {
          if (e.target === dialog.current) setModal(null);
        }}
      >
        {modal && (
          <div class="dialogbody" key={title}>
            <div class="modalhead">
              <h2>{title}</h2>
              <button aria-label="Close" onClick={() => setModal(null)}>
                <X />
              </button>
            </div>
            {modal === "rules" ? (
              <Rules source={source} t={t} s={s} load={load} />
            ) : modal === "library" ? (
              <Library
                source={source}
                recent={[...past].reverse().concat(future)}
                load={load}
                upload={() => setModal("import")}
              />
            ) : modal === "guide" ? (
              <Guide />
            ) : modal === "edit" || modal === "import" ? (
              <Editor
                source={source}
                load={load}
                importing={modal === "import"}
              />
            ) : modal === "a" || modal === "b" ? (
              <EventPicker
                which={modal}
                t={t}
                choose={(id) => choose(modal, id)}
              />
            ) : modal === "scan" ? (
              s.kind === "range" && (
                <ScanDialog
                  solution={s}
                  t={t}
                  select={(a, b) => {
                    compare(a, b);
                    requestAnimationFrame(() =>
                      document
                        .querySelector(".comparison")
                        ?.scrollIntoView({ block: "nearest" }),
                    );
                  }}
                />
              )
            ) : modal === "plan" ? (
              <Plan t={t} source={source} />
            ) : modal === "proof" ? (
              <Proof source={source} s={s} t={t} exportProof={exportProof} />
            ) : "name" in modal ? (
              <EditClock clock={modal} source={source} load={load} />
            ) : (
              <SpanInfo
                span={modal}
                t={t}
                choose={s.kind === "range" ? choose : undefined}
                offsets={offsets}
              />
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

render(<App />, document.querySelector("#app")!);
