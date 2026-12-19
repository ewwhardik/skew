import {
  Shuffle,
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
    return `B could happen ${ms(-low)} ms before A or ${ms(high)} ms after it.`;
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
type ResultProps = {
  s: Extract<Solution, { kind: "range" }>;
  delta: bigint;
  raw: boolean;
  observed: bigint;
  showProof: () => void;
  seek: (n: bigint) => void;
};
export function Result({
  s,
  delta,
  raw,
  observed,
  showProof,
  seek,
}: ResultProps) {
  const low = s.min.delta,
    high = s.max.delta;
  const ambiguous = low <= 0n && high >= 0n && low !== high;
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
      <p>{explanation(low, high)}</p>
      <div class="playhead">
        <span>
          {raw ? "Recorded gap" : "Replay gap"} <span class="mono">B − A</span>
          {position !== gap && " · Outside feasible range"}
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
              No single clock or delay bound can restore consistency within the
              input limits.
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
