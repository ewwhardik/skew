import { useMemo, useState } from "preact/hooks";
import { ChevronRight, Download } from "lucide-preact";
import { calibrate } from "../core/calibrate.ts";
import type { Measurement } from "../core/calibrate.ts";
import { parse, ms } from "../core/trace.ts";
import type { Trace } from "../core/trace.ts";
import { solve, verdict } from "../core/solve.ts";
import { certificate, verify } from "../core/proof.ts";
import { signed } from "./chart.tsx";
import { save } from "./editor.tsx";

// Preview in isolation. A proposed measurement must never replace the evidence.
function preview(t: Trace, source: string, choice: Measurement) {
  const { name, line } = t.clocks[choice.index];
  const lines = source.replaceAll("\r\n", "\n").split("\n");
  lines[line - 1] =
    "# HYPOTHETICAL calibration replaces: " +
    lines[line - 1].trim().split(/\s+/).join(" ") +
    "\nclock " +
    name +
    " " +
    ms(choice.low) +
    " " +
    ms(choice.high);
  const hypothetical = lines.join("\n");
  const s = solve(parse(hypothetical));
  if (
    s.kind !== "range" ||
    (choice.first === "A" ? s.min.delta <= 0n : s.max.delta >= 0n)
  )
    throw Error("Measurement and proof disagree.");
  const proof = certificate(hypothetical, s);
  verify(proof, hypothetical);
  return { proof, s };
}
export function Plan({ t, source }: { t: Trace; source: string }) {
  const choices = useMemo(() => calibrate(t), [t]);
  const [selected, setSelected] = useState(0);
  const result = useMemo(() => {
    if (!choices.length) return null;
    try {
      return preview(t, source, choices[selected]);
    } catch (error) {
      return (error as Error).message;
    }
  }, [selected, t, source, choices]);
  return (
    <>
      <p>
        These are all the single-clock correction ranges that would prove a
        strict order. An independent measurement must fall entirely inside one
        range, including its error margin.
      </p>
      {!choices.length ? (
        <p>
          No single clock reading could settle this. Look for a measured delay
          between services or a second calibration.
        </p>
      ) : (
        <>
          <div class="proposals">
            {choices.map((c, i) => (
              <button
                key={i}
                aria-pressed={selected === i}
                onClick={() => setSelected(i)}
              >
                <span>
                  {t.clocks[c.index].name}
                  <small class="mono">
                    {signed(c.low)} to {signed(c.high)} ms
                  </small>
                </span>
                <span>{c.first} first</span>
                <ChevronRight />
              </button>
            ))}
          </div>
          <div aria-live="polite">
            {typeof result === "string" ? (
              <p role="alert">Preview unavailable. {result}</p>
            ) : (
              result && (
                <>
                  <h3>Hypothetical · {verdict(result.s)}</h3>
                  <p>
                    Using that range, B − A is between{" "}
                    {signed(result.s.min.delta)} and{" "}
                    {signed(result.s.max.delta)} ms. Your trace stays unchanged.
                  </p>
                  <button
                    class="btn"
                    onClick={() =>
                      save("hypothetical-skew-proof.json", result.proof)
                    }
                  >
                    <Download />
                    Export hypothetical proof
                  </button>
                </>
              )
            )}
          </div>
        </>
      )}
    </>
  );
}
