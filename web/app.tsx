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
  Layers,
  Link2,
  ChartGantt,
  X,
  TriangleAlert,
  GitCompareArrows,
  ShieldCheck,
  Radar,
} from "lucide-preact";
import { parse, withPair } from "../core/trace.ts";
import type { Span } from "../core/trace.ts";
import { solve, replay } from "../core/solve.ts";

import { certificate, verify } from "../core/proof.ts";
import { Editor, Guide, save } from "./editor.tsx";
import { Proof, Result } from "./evidence.tsx";
import { ScanDialog } from "./scan.tsx";
import { Timeline, SpanInfo } from "./chart.tsx";
import checkout from "../examples/checkout.skew";
import retry from "../examples/retry.skew";
import tie from "../examples/tie.skew";
import conflict from "../examples/conflict.skew";
import worker from "../examples/worker.skew";
import "./style.css";

const scenarios = [checkout, retry, tie, conflict, worker];
const titles = scenarios.map((source) => parse(source).title);
type Modal = "guide" | "edit" | "proof" | "import" | "scan" | Span | null;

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
  useLayoutEffect(() => {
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
  const offsets = raw
    ? Array<bigint>(t.clocks.length + 1).fill(0n)
    : replay(s, delta);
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
          scan: "Event order scan",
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
                {titles.map((name, i) => (
                  <option key={i} value={i}>
                    {name}
                  </option>
                ))}
              </select>
            </div>
            {scenarios.includes(source) && (
              <span class="sample">
                {source === worker ? "Measured · injected skew" : "Example"}
              </span>
            )}
            <div class="meta">
              <span>
                <Layers />
                {t.clocks.length} service{t.clocks.length === 1 ? "" : "s"}
              </span>
              <span>
                <ChartGantt />
                {t.spans.length} span{t.spans.length === 1 ? "" : "s"}
              </span>
              <span>
                <Link2 />
                {t.links.length} link{t.links.length === 1 ? "" : "s"}
              </span>
            </div>
          </div>
          <div class="traceactions">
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
        aria-label={title}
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
            ) : modal === "proof" ? (
              <Proof source={source} s={s} t={t} exportProof={exportProof} />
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
