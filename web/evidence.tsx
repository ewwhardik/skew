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
  const explanation =
    low < 0n && high > 0n
      ? `B could happen ${ms(-low)} ms before A or ${ms(high)} ms after it.`
      : low === high
        ? low === 0n
          ? "Both events must happen at the same time."
          : `${low > 0n ? "B" : "A"} follows ${low > 0n ? "A" : "B"} by exactly ${ms(low > 0n ? low : -low)} ms.`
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
