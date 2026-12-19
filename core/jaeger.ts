import { micros, ms, parse, MAX_SPANS } from "./trace.ts";

import { readIntegerDocument, record } from "./json.ts";
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

function label(value: unknown, field: string): string {
  check(
    typeof value === "string" && /^[ -~]{1,64}$/.test(value) && value.trim(),
    field + " must contain 1 to 64 printable ASCII characters.",
  );
  return value;
}
function time(n: unknown) {
  check(
    typeof n === "number" && n >= 0,
    "Use unsigned integer microseconds for startTime and duration.",
  );
  check(Number.isSafeInteger(n), "Time outside the safe integer range.");
  return BigInt(n);
}

export function fromJaeger(text: string, radiusMs: string) {
  const radius = micros(radiusMs);
  check(radius >= 0n, "Clock uncertainty must be nonnegative.");
  const doc = readIntegerDocument(text);
  const data = record(doc) ? doc.data : null;
  check(
    Array.isArray(data) && data.length === 1,
    "Expected a Jaeger data array with exactly one trace.",
  );
  const trace: unknown = data[0];
  check(record(trace), "Invalid trace object.");
  const spans = trace.spans;
  check(
    Array.isArray(spans) && spans.length >= 1 && spans.length <= MAX_SPANS,
    "Expected 1 to 2048 spans.",
  );
  const processes = trace.processes;
  check(record(processes), "Missing Jaeger processes.");
  const traceId = label(trace.traceID, "traceID");
  const clocks = new Map<string, string>(),
    ids = new Set<string>();
  const rows = spans.map((item) => {
    const span: unknown = item;
    check(record(span), "Invalid span object.");
    check(span?.traceID === traceId, "Mixed or missing trace IDs.");
    const pid = label(span.processID, "processID");
    check(
      Object.hasOwn(processes, pid) && record(processes[pid]),
      "Unknown process.",
    );
    const service = label(processes[pid].serviceName, "serviceName");
    if (!clocks.has(pid))
      clocks.set(
        pid,
        "c" +
          (clocks.size + 1) +
          "-" +
          service.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 24),
      );
    const id = label(span.spanID, "spanID");
    check(
      /^[a-zA-Z0-9_-]{1,30}$/.test(id) && !ids.has(id),
      "Invalid or duplicate spanID.",
    );
    ids.add(id);
    const start = time(span.startTime);
    return {
      id: "s" + id,
      clock: clocks.get(pid),
      start,
      end: start + time(span.duration),
      name: label(span.operationName, "operationName"),
    };
  });
  const zero = rows.reduce(
    (n, row) => (row.start < n ? row.start : n),
    rows[0].start,
  );
  const first = rows[0],
    other = rows.find((row) => row.clock !== first.clock) ?? rows.at(-1)!;
  const lines = [
    "title Jaeger trace",
    "# Origin " + zero + " us. Independent process clocks. No inferred links.",
    ...Array.from(
      clocks.values(),
      (name) => `clock ${name} ${ms(-radius)} ${ms(radius)}`,
    ),
    ...rows.map(
      (r) =>
        `span ${r.id} ${r.clock} ${ms(r.start - zero)} ${ms(r.end - zero)} ${r.name}`,
    ),
    `compare ${first.id}.end ${other.id}.end`,
  ];
  const source = lines.join("\n") + "\n";
  parse(source);
  return source;
}
