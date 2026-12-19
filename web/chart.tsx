import { useState, useRef, useMemo } from "preact/hooks";
import {
  Globe,
  Layers,
  Boxes,
  CreditCard,
  Database,
  Server,
  ChartNoAxesGantt,
  Minus,
  Plus,
  Scan,
  ArrowRight,
  Clock3,
  Focus,
} from "lucide-preact";
import type { Trace, Span, Event } from "../core/trace.ts";
import { ms } from "../core/trace.ts";
import type { Solution } from "../core/solve.ts";

export const signed = (v: bigint) => (v > 0n ? "+" : "") + ms(v);
const icons = [Globe, Layers, Boxes, CreditCard, Database, Server];
export const color = (i: number) => "tint c" + (i % 6);
type Props = {
  t: Trace;
  s: Solution;
  offsets: bigint[];
  recorded: boolean;
  setRecorded: (r: boolean) => void;
  inspect: (span: Span) => void;
};
const rowHeight = 61;
const spanId = (e: Event) => e.id.split(".")[0];

// Hold the viewport still across all feasible replays. Raw mode gets its
// own scale so that a displaced clock cannot compress the corrected view.
// Parallel or overlapping spans get separate tracks, including their uncertainty.
function layout(t: Trace, s: Solution, recorded: boolean, focus: boolean) {
  const windows = !recorded && s.kind === "range" ? s.windows : [];
  const rows: Span[][] = [];
  const tracks = new Map<string, number>();
  let lo = Infinity,
    hi = -Infinity;

  const visible = focus
    ? t.spans.filter(
        (span) => span.id === spanId(t.a) || span.id === spanId(t.b),
      )
    : t.spans;
  for (const [index] of t.clocks.entries()) {
    const { low, high } = windows[index + 1] ?? { low: 0n, high: 0n };
    const spans = visible
      .filter((span) => span.clock === index + 1)
      .sort((a, b) => Number(a.start - b.start));
    const ends: bigint[] = [];
    const base = rows.length;
    for (const span of spans) {
      const first = span.start + low,
        last = span.end + high;
      lo = Math.min(lo, Number(first));
      hi = Math.max(hi, Number(last));
      let track = ends.findIndex((x) => x < first);
      if (track === -1) {
        track = ends.length;
        rows.push([]);
      }
      ends[track] = last;
      rows[base + track].push(span);
      tracks.set(span.id, base + track);
    }
  }
  const target = Math.max(1, (hi - lo) / 8);
  const power = 10 ** Math.floor(Math.log10(target));
  const step =
    ([1, 2, 2.5, 5, 10].find(
      (x) => x * power >= target && Number.isInteger(x * power),
    ) ?? 10) * power;
  const start = Math.floor(lo / step) * step,
    finish = Math.ceil(hi / step) * step;
  const size = finish - start || step;
  const ticks = Array.from({ length: 1 + Math.round(size / step) }, (_, i) =>
    BigInt(start + i * step),
  );
  const pct = (n: bigint) => ((Number(n) - start) * 100) / size;
  // Parallel constraints on identical endpoints need only one visible arrow.
  const distinct = new Set<string>();
  const arrows = t.links.filter((l) => {
    if (
      l.kind === "shift" ||
      !tracks.has(spanId(l.from)) ||
      !tracks.has(spanId(l.to))
    )
      return false;
    const key = l.from.id + " " + l.to.id;
    if (distinct.has(key)) return false;
    distinct.add(key);
    return true;
  });
  return { rows, tracks, ticks, pct, focus, arrows };
}

export function Timeline({
  t,
  s,
  offsets,
  recorded,
  setRecorded,
  inspect,
}: Props) {
  const [zoom, setZoom] = useState(1),
    [links, setLinks] = useState(true);
  const large = t.spans.length > 80;
  const [onlyPair, focusPair] = useState(false);
  const frame = useRef<HTMLDivElement>(null);
  const { rows, tracks, ticks, pct, focus, arrows } = useMemo(
    () => layout(t, s, recorded, large || onlyPair),
    [t, s, recorded, large, onlyPair],
  );
  const x = (e: Event) => pct(e.time + offsets[e.clock]);
  const y = (e: Event) => (tracks.get(e.id.split(".")[0])! + 0.5) * rowHeight;
  const height = rows.length * rowHeight;
  const gap = t.b.time + offsets[t.b.clock] - t.a.time - offsets[t.a.clock];
  const first = gap === 0n ? "Tied" : gap > 0n ? "A leads" : "B leads";
  const conflict = s.kind === "conflict";
  function changeZoom(z: number) {
    const el = frame.current!;
    const center = (el.scrollLeft + el.clientWidth / 2) / el.scrollWidth;
    setZoom(z);
    requestAnimationFrame(
      () =>
        (el.scrollLeft =
          z === 1 ? 0 : center * el.scrollWidth - el.clientWidth / 2),
    );
  }
  return (
    <section class="card timeline" aria-label="Trace timeline">
      <div class="toolbar">
        <h2>
          <ChartNoAxesGantt />
          Trace timeline
        </h2>
        <div class="controls">
          {!conflict && (
            <div class="modes">
              {["Recorded", "Corrected"].map((label, i) => (
                <button
                  key={label}
                  aria-pressed={recorded === (i === 0)}
                  onClick={() => setRecorded(!i)}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
          <div class="zoom">
            <button
              aria-label="Zoom out"
              disabled={zoom === 1}
              onClick={() => changeZoom(zoom / 2)}
            >
              <Minus />
            </button>
            <button
              aria-label="Fit timeline"
              title="Fit timeline"
              onClick={() => changeZoom(1)}
            >
              <Scan />
            </button>
            <button
              aria-label="Zoom in"
              disabled={zoom === 8}
              onClick={() => changeZoom(zoom * 2)}
            >
              <Plus />
            </button>
          </div>
        </div>
      </div>
      {large && focus && (
        <p class="note">
          Focused on A and B. Browse all {t.spans.length} spans below or change
          either event.
        </p>
      )}
      {links && arrows.length > 128 && (
        <p class="note">
          Showing the first 128 endpoint connections. All rules are listed below
          and included in the proof.
        </p>
      )}
      <div class="scroll" ref={frame}>
        <div
          class="chart"
          style={{ "--zoom": zoom, "--row": rowHeight + "px" }}
        >
          <div class="names">
            <div class="axis caption">
              <span>Service</span>
              <span>Offset</span>
            </div>
            {rows.map(([span]) => {
              const i = span.clock - 1,
                Icon = icons[i % icons.length];
              return (
                <div key={span.id} class={"service " + color(i)}>
                  <span class="tile">
                    <Icon />
                  </span>
                  <strong title={t.clocks[i].name}>{t.clocks[i].name}</strong>
                  <span
                    class="mono"
                    title={
                      "Applied correction " + signed(offsets[i + 1]) + " ms"
                    }
                  >
                    {signed(offsets[i + 1])} ms
                  </span>
                </div>
              );
            })}
            <div class="gapname">
              <span class={gap === 0n ? "" : gap > 0n ? "p0" : "p1"}>
                {first}
              </span>
              <span class="mono">{signed(gap)} ms</span>
            </div>
          </div>
          <div class="plot">
            <div class="axis">
              <div class="inner">
                {ticks.map((n, i) => {
                  const wide = ticks.some((value) => ms(value).length > 7);
                  const endpoint = i === 0 || i === ticks.length - 1;
                  const hide =
                    !endpoint && (wide || (ticks.length > 9 && i % 2 !== 0));
                  return (
                    !hide && (
                      <span
                        key={String(n)}
                        class={
                          "tick mono " +
                          (wide ? "long " : "") +
                          (zoom === 1 &&
                          !endpoint &&
                          (i !== (ticks.length - 1) / 2 || ms(n).length > 4)
                            ? "minor"
                            : "")
                        }
                        style={{ left: pct(n) + "%" }}
                      >
                        {ms(n)} ms
                      </span>
                    )
                  );
                })}
              </div>
            </div>
            <div class="inner" style={{ height }}>
              {ticks.map((n) => (
                <div
                  key={String(n)}
                  class="gridline"
                  style={{ left: pct(n) + "%" }}
                />
              ))}
              {[t.a, t.b].map((e, i) => (
                <i
                  key={i}
                  aria-hidden="true"
                  class={"cursor p" + i}
                  style={{ left: x(e) + "%" }}
                />
              ))}
              {links && (
                <svg
                  class="connectors"
                  aria-hidden="true"
                  preserveAspectRatio="none"
                  viewBox={`0 0 1000 ${height}`}
                >
                  {arrows.slice(0, 128).map(({ from, to, line }) => {
                    const a = 10 * x(from),
                      b = 10 * x(to),
                      top = y(from),
                      bottom = y(to);
                    const sign = bottom >= top ? 1 : -1;
                    const mid = top + (sign * rowHeight) / 2;
                    const direction = top === bottom ? -1 : sign;
                    const end = bottom - direction * 17;
                    return (
                      <g key={line}>
                        <path
                          vector-effect="non-scaling-stroke"
                          d={`M${a} ${top} V${mid} H${b} V${end}`}
                        />
                        <path
                          class="arrow"
                          d={`M${b - 4} ${end - 5 * direction}h8l-4 ${5 * direction}Z`}
                        />
                      </g>
                    );
                  })}
                </svg>
              )}
              {rows.map((row) =>
                row.map((span) => {
                  const { clock, start, end, label, id } = span;
                  const left = pct(start + offsets[clock]),
                    width = pct(end + offsets[clock]) - left;
                  const w = s.kind === "range" ? s.windows[clock] : null;
                  return (
                    <div
                      class={"lane " + color(clock - 1)}
                      key={id}
                      style={{ top: tracks.get(id)! * rowHeight }}
                    >
                      {w && !recorded && (
                        <div
                          class="window"
                          style={{
                            left: pct(start + w.low) + "%",
                            width: pct(end + w.high) - pct(start + w.low) + "%",
                          }}
                        />
                      )}
                      <button
                        class="bar"
                        aria-label={
                          "Inspect " + label + " " + ms(end - start) + " ms"
                        }
                        title={
                          label + " · " + ms(end - start) + " ms · Inspect span"
                        }
                        onClick={() => inspect(span)}
                        style={{ left: left + "%", width: width + "%" }}
                      >
                        <span>{label} </span>
                        <span class="duration">{ms(end - start)} ms</span>
                      </button>
                    </div>
                  );
                }),
              )}
              {[t.a, t.b].map((e, i) => (
                <span
                  key={i}
                  aria-hidden="true"
                  class={"pin p" + i}
                  style={{
                    left: x(e) + "%",
                    top: y(e) + (i && y(t.a) === y(t.b) ? 17 : -17),
                  }}
                >
                  <b>{i ? "B" : "A"}</b>
                </span>
              ))}
            </div>
            <div class="ruler" aria-hidden="true">
              <div class="inner">
                <i
                  class="measure"
                  style={{
                    left: Math.min(x(t.a), x(t.b)) + "%",
                    width: Math.abs(x(t.b) - x(t.a)) + "%",
                  }}
                />
                {[t.a, t.b].map((e, i) => (
                  <i
                    class={"marker p" + i}
                    key={i}
                    style={{ left: x(e) + "%" }}
                  />
                ))}
              </div>
            </div>
          </div>
        </div>
      </div>
      <div class="legend">
        <span>
          <i class="chip" />
          Span
        </span>
        {!recorded && (
          <span>
            <i class="hatch" />
            Clock uncertainty
          </span>
        )}
        <span>
          <ArrowRight />
          Timing rule
        </span>
        {!large && t.spans.length > 2 && (
          <button
            class="focuspair"
            aria-pressed={onlyPair}
            title="Fit only the spans containing A and B"
            onClick={() => {
              focusPair(!onlyPair);
              changeZoom(1);
              frame.current!.scrollTop = 0;
            }}
          >
            <Focus />
            {onlyPair ? "All spans" : "Focus A/B"}
          </button>
        )}
        <button
          role="switch"
          aria-checked={links}
          onClick={() => setLinks(!links)}
        >
          Show links
          <i />
        </button>
      </div>
    </section>
  );
}

export function SpanInfo({
  span,
  t,
  offsets,
  choose,
}: {
  span: Span;
  t: Trace;
  offsets: bigint[];
  choose?: (which: "a" | "b", id: string) => void;
}) {
  const clock = t.clocks[span.clock - 1];
  const links = t.links.filter((l) =>
    [l.to, l.from].some((e) => e.id.startsWith(span.id + ".")),
  );
  return (
    <>
      <p>
        {clock.name} · {span.id} · {ms(span.end - span.start)} ms duration
      </p>
      <p>
        <Clock3 /> Clock correction between {signed(clock.low)} and{" "}
        {signed(clock.high)} ms before links. Displayed offset{" "}
        {signed(offsets[span.clock])} ms.
      </p>
      {(["start", "end"] as const).map((side) => (
        <div key={side} class="endpoint">
          <div>
            <strong>
              {side === "start" ? "Start" : "End"} ·{" "}
              {ms(span[side] + offsets[span.clock])} ms
            </strong>
            <small>Recorded at {ms(span[side])} ms</small>
          </div>
          {choose &&
            (["a", "b"] as const).map((which) => (
              <button
                class="btn"
                key={which}
                onClick={() => choose(which, span.id + "." + side)}
              >
                Set {which.toUpperCase()}
              </button>
            ))}
        </div>
      ))}
      <h3>Related timing rules</h3>
      {!links.length && <p>No links declared for this span.</p>}
      {links.map((l) => (
        <p key={l.line}>
          {l.kind} · {l.from.id} → {l.to.id} · {ms(l.low)} to {ms(l.high)} ms
        </p>
      ))}
    </>
  );
}
