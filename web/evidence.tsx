import { useState, useLayoutEffect } from "preact/hooks";
import {
  Shuffle,
  Crosshair,
  Play,
  Pause,
  Check,
  ArrowRight,
  ShieldCheck,
  Download,
} from "lucide-preact";
import { ms } from "../core/trace.ts";
import type { Trace } from "../core/trace.ts";
import { verdict, alternatives } from "../core/solve.ts";
import type { Solution } from "../core/solve.ts";
import { signed } from "./chart.tsx";
import { inequality } from "../core/proof.ts";

function explanation(low: bigint, high: bigint) {
  if (low < 0n && high > 0n)
    return `B can occur ${ms(-low)} ms before A or ${ms(high)} ms after.`;
  if (low === 0n && high === 0n)
    return "Both events must happen at the same time.";
  const [first, last, min, max] =
    low >= 0n
      ? (["A", "B", low, high] as const)
      : (["B", "A", -high, -low] as const);
  if (min === 0n)
    return `${first} can tie or lead ${last} by up to ${ms(max)} ms.`;
  const delay = min === max ? "exactly " + ms(min) : ms(min) + " to " + ms(max);
  return `${last} follows ${first} by ${delay} ms.`;
}
type Range = Extract<Solution, { kind: "range" }>;
export function Result({
  s,
  showProof,
  plan,
  checkout,
}: {
  s: Range;
  showProof: () => void;
  plan: () => void;
  checkout: boolean;
}) {
  const low = s.min.delta,
    high = s.max.delta;
  const ambiguous = low <= 0n && high >= 0n && low !== high;
  return (
    <div class="result">
      <div class="resulthead">
        <h3>Order verdict</h3>
        <button class="prooflink" onClick={showProof}>
          View proof <ArrowRight />
        </button>
      </div>
      <h2
        key={verdict(s)}
        aria-live="polite"
        class={ambiguous ? "uncertain" : "certain"}
      >
        {ambiguous ? <Shuffle /> : <Check />}
        {verdict(s)}
      </h2>
      <p>
        {checkout
          ? `Payment could finish ${ms(-low)} ms before the timeout or ${ms(high)} ms after it.`
          : explanation(low, high)}
      </p>
      {ambiguous && (
        <button class="plan" onClick={plan}>
          <Crosshair /> What would settle it?
        </button>
      )}
    </div>
  );
}

export function Playback({
  s,
  delta,
  raw,
  observed,
  seek,
  paused,
}: {
  s: Range;
  delta: bigint;
  raw: boolean;
  observed: bigint;
  seek: (n: bigint) => void;
  paused: boolean;
}) {
  const low = s.min.delta,
    high = s.max.delta;
  const gap = raw ? observed : delta;
  const position = gap < low ? low : gap > high ? high : gap;
  const [playing, play] = useState(false);
  function move(n: bigint) {
    play(false);
    seek(n);
  }
  useLayoutEffect(() => {
    if (!playing) return;
    if (paused || raw) {
      play(false);
      return;
    }
    const from = delta === high ? low : delta;
    const start = performance.now();
    // Each frame is an integer point in the closed interval. No interpolated screen coordinates.
    let frame: number;
    const step = (now: number) => {
      const elapsed = BigInt(Math.max(0, Math.round(now - start)));
      const next = from + ((high - low) * elapsed) / 6000n;
      if (next >= high) move(high);
      else {
        seek(next);
        frame = requestAnimationFrame(step);
      }
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [playing, paused, raw, s]);
  return (
    <div class="playback" data-playing={playing ? "true" : "false"}>
      <div class="playhead">
        <span>
          {raw ? "Recorded gap" : "Replay gap"} <span class="mono">B − A</span>
        </span>
        <strong class="mono">{signed(gap)} ms</strong>
        {position !== gap && (
          <small class="uncertain">Outside feasible range</small>
        )}
      </div>
      {low === high ? (
        <small>Only one possible gap · {signed(low)} ms</small>
      ) : (
        <>
          <div class="track">
            <button
              class="play"
              aria-label={playing ? "Pause replay" : "Play replay"}
              title={playing ? "Pause replay" : "Play replay"}
              onClick={() => {
                if (raw) seek(low);
                play(!playing);
              }}
            >
              {playing ? <Pause /> : <Play />}
            </button>
            <div class="rail">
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
                onInput={(e) => move(BigInt(e.currentTarget.value))}
              />
              {low < 0n && high > 0n && (
                <i
                  class="zero"
                  style={{
                    left: (100 * Number(-low)) / Number(high - low) + "%",
                  }}
                />
              )}
            </div>
          </div>
          <div class="ends">
            <button onClick={() => move(low)}>{signed(low)} ms</button>
            {low < 0n && high > 0n && (
              <button class="tie" onClick={() => move(0n)}>
                Tie
              </button>
            )}
            <button onClick={() => move(high)}>{signed(high)} ms</button>
          </div>
        </>
      )}
    </div>
  );
}

export function Proof({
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
  const observed = t.b.time - t.a.time;
  const clock = (index: number) => (index ? t.clocks[index - 1].name : "0");
  function citations(path: number[], lower = false) {
    return path.length ? (
      path.map((ref) => {
        const { from, to, limit } = inequality(t, ref);
        const bound = lower
          ? `${clock(from)} − ${clock(to)} ≥ ${ms(-limit)}`
          : `${clock(to)} − ${clock(from)} ≤ ${ms(limit)}`;
        return (
          <p class="cite" key={ref}>
            <strong>
              L{Math.abs(ref)} · {bound} ms
            </strong>
            <code>{lines[Math.abs(ref) - 1]}</code>
          </p>
        );
      })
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
          <p class="equation">
            Sum of bounds · 0 ≤{" "}
            {ms(
              s.cycle.reduce((sum, ref) => sum + inequality(t, ref).limit, 0n),
            )}{" "}
            ms
          </p>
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
              With drift rates fixed, no single clock, shift or delay bound can
              restore consistency within the input limits.
            </p>
          )}
        </>
      ) : (
        <>
          <p>
            {t.b.id} minus {t.a.id} reads {signed(observed)} ms. Add the offset
            differences below. Intermediate clocks cancel, leaving the
            correction to that gap.
          </p>
          {[s.min, s.max].map(({ delta, path, offsets }, i) => (
            <div key={i}>
              <h3>
                {i ? "Maximum" : "Minimum"} · {signed(delta)} ms
              </h3>
              {citations(path, i === 0)}
              <p class="equation">
                {ms(observed)} {delta < observed ? "−" : "+"}{" "}
                {ms(delta < observed ? observed - delta : delta - observed)} ={" "}
                {ms(delta)} ms
              </p>
              <p>
                One valid setting ·{" "}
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
