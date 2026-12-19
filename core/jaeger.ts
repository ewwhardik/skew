import { micros, ms, parse } from "./trace.ts";

export const JSON_LIMIT = 262144;
function check(ok: unknown, message: string): asserts ok {
  if (!ok) throw new Error(message);
}

// JSON.parse validates syntax first. Then visit strings as whole tokens so a
// quoted label cannot masquerade as a key. Reject duplicate keys before using
// the decoded object, and inspect timestamp literals before numeric rounding.
function decode(text: string) {
  check(
    text.length <= JSON_LIMIT &&
      new TextEncoder().encode(text).length <= JSON_LIMIT,
    "Jaeger export exceeds 256 KiB.",
  );
  let doc;
  try {
    doc = JSON.parse(text);
  } catch {
    throw new Error("Invalid JSON. Expected one Jaeger trace export.");
  }
  const stack: Set<string>[] = [];
  const tokens = /"(?:[^"\\]|\\.)*"\s*:?|[{}\[\]]/g;
  for (const match of text.matchAll(tokens)) {
    const token = match[0];
    if (token === "{" || token === "[") {
      stack.push(new Set());
      check(stack.length <= 64, "JSON nesting exceeds 64 levels.");
    } else if (token === "}" || token === "]") stack.pop();
    else if (token.endsWith(":")) {
      const key = JSON.parse(token.slice(0, -1)),
        fields = stack.at(-1)!;
      check(!fields.has(key), "Duplicate JSON field.");
      fields.add(key);
      if (key === "startTime" || key === "duration") {
        const literal = /\s*(?:0|[1-9][0-9]*)\s*[,}]/y;
        literal.lastIndex = match.index + token.length;
        check(
          literal.test(text),
          "Use unsigned integer microseconds for startTime and duration.",
        );
      }
    }
  }
  return doc;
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
    typeof n === "number" && Number.isSafeInteger(n) && n >= 0,
    "Time outside the safe integer range.",
  );
  return BigInt(n);
}

export function fromJaeger(text: string, radiusMs: string) {
  const radius = micros(radiusMs);
  check(radius >= 0n, "Clock uncertainty must be nonnegative.");
  const data = decode(text)?.data;
  check(
    Array.isArray(data) && data.length === 1,
    "Expected a Jaeger data array with exactly one trace.",
  );
  const trace = data[0];
  const spans: unknown[] = trace?.spans;
  check(
    Array.isArray(spans) && spans.length >= 1 && spans.length <= 256,
    "Expected 1 to 256 spans.",
  );
  check(
    trace?.processes &&
      typeof trace.processes === "object" &&
      !Array.isArray(trace.processes),
    "Missing Jaeger processes.",
  );
  const traceId = label(trace.traceID, "traceID");
  const clocks = new Map<string, string>(),
    ids = new Set<string>();
  const rows = spans.map((item) => {
    const span = item as Record<string, unknown>;
    check(span?.traceID === traceId, "Mixed or missing trace IDs.");
    const pid = label(span.processID, "processID");
    check(Object.hasOwn(trace.processes, pid), "Unknown process.");
    const service = label(trace.processes[pid]?.serviceName, "serviceName");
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
