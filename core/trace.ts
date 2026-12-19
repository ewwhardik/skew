export const MAX_BYTES = 512 * 1024;
export const MAX_SPANS = 2048;
export const MAX_CLOCKS = 128;
export const MAX_LINKS = 4096;
export type Interval = { low: bigint; high: bigint; line: number };
export type Clock = Interval & { name: string };
export type Span = {
  id: string;
  clock: number;
  start: bigint;
  end: bigint;
  label: string;
};
export type Event = { id: string; clock: number; time: bigint };
export type Link = Interval & {
  from: Event;
  to: Event;
  kind: "link" | "shift" | "drift";
};
export type Trace = {
  title: string;
  clocks: Clock[];
  spans: Span[];
  events: Map<string, Event>;
  links: Link[];
  a: Event;
  b: Event;
};

export class TraceError extends Error {
  line: number;
  constructor(line: number, message: string) {
    super(line ? `Line ${line}: ${message}` : message);
    this.line = line;
  }
}

// Times enter as decimal milliseconds. No floating-point conversion, even in the parser.
export function micros(token: string, line = 0) {
  const match = /^(-?)(0|[1-9][0-9]{0,11})(?:\.([0-9]{1,3}))?$/.exec(token);
  if (!match)
    throw new TraceError(
      line,
      "Expected milliseconds with up to 12 integer and 3 fractional digits, e.g. -1.025.",
    );
  return BigInt(match[1] + match[2] + (match[3] ?? "").padEnd(3, "0"));
}
export function ms(value: bigint) {
  const digits = (value < 0n ? -value : value).toString().padStart(4, "0");
  return (
    (value < 0n ? "-" : "") +
    digits.slice(0, -3) +
    ("." + digits.slice(-3)).replace(/\.?0+$/, "")
  );
}

export function parse(source: string): Trace {
  if (
    source.length > MAX_BYTES ||
    new TextEncoder().encode(source).length > MAX_BYTES
  )
    throw new TraceError(0, "Trace exceeds 512 KiB.");
  const clocks: Clock[] = [],
    spans: Span[] = [],
    links: Link[] = [];
  const events = new Map<string, Event>();
  const clockIds = new Map<string, number>();
  let title = "",
    pair: Event[] = [];
  const lines = source.replaceAll("\r\n", "\n").split("\n");
  for (const [index, raw] of lines.entries()) {
    const line = index + 1;
    function fail(message: string): never {
      throw new TraceError(line, message);
    }
    if (raw.length > 512) fail("Maximum line length is 512 characters.");
    if (/[^\x20-\x7e\t]/.test(raw))
      fail("Use printable ASCII, tabs and LF or CRLF line breaks.");
    const text = raw.trim();
    if (!text || text.startsWith("#")) continue;
    const [op, ...args] = text.split(/\s+/);
    function arity(count: number, syntax: string) {
      if (args.length !== count) fail("Expected " + syntax);
    }
    function name(id: string) {
      if (!/^[a-zA-Z][a-zA-Z0-9_-]{0,31}$/.test(id))
        fail(
          "Use a letter followed by up to 31 letters, digits, underscores or hyphens.",
        );
      return id;
    }
    function bounds(i: number) {
      const low = micros(args[i], line),
        high = micros(args[i + 1], line);
      if (low > high) fail("Lower bound exceeds upper bound.");
      return { low, high, line };
    }
    function event(id: string) {
      return (
        events.get(id) ??
        fail(
          `Unknown event "${id}". Declare its span first and use id.start or id.end.`,
        )
      );
    }
    // A shift constrains corrections directly. Zeroing the two recorded
    // readings lets the same interval algebra handle a signed clock step.
    function origin(id: string): Event {
      return {
        id,
        clock: clockIds.get(id) ?? fail("Declare clock " + id + " first."),
        time: 0n,
      };
    }
    if (["link", "shift", "drift"].includes(op) && links.length >= MAX_LINKS)
      fail("Maximum 4096 links, shifts and drift rules combined.");
    switch (op) {
      case "title":
        if (title || !args.length || args.join(" ").length > 64)
          fail("Use one title of 1 to 64 characters.");
        title = args.join(" ");
        break;
      case "clock": {
        arity(3, "clock name minCorrection maxCorrection");
        const id = name(args[0]);
        if (clockIds.has(id)) fail("Duplicate clock " + id);
        if (clocks.length >= MAX_CLOCKS) fail("Maximum 128 clocks.");
        // Vertex zero is reserved for the reference clock.
        clockIds.set(id, clocks.length + 1);
        clocks.push({ name: id, ...bounds(1) });
        break;
      }
      case "span": {
        if (args.length < 4) fail("Expected span id clock start end [label]");
        const id = name(args[0]),
          clock =
            clockIds.get(args[1]) ??
            fail("Declare clock " + args[1] + " first.");
        if (events.has(id + ".start")) fail("Duplicate span " + id);
        if (spans.length >= MAX_SPANS) fail("Maximum 2048 spans.");
        const start = micros(args[2], line),
          end = micros(args[3], line);
        if (start > end) fail("Span ends before it starts.");
        const label = args.slice(4).join(" ") || id;
        if (label.length > 64) fail("Span label exceeds 64 characters.");
        spans.push({ id, clock, start, end, label });
        for (const [side, time] of Object.entries({ start, end })) {
          const key = id + "." + side;
          events.set(key, { id: key, clock, time });
        }
        break;
      }
      case "link": {
        arity(4, "link from.event to.event minDelay maxDelay");
        const range = bounds(2);
        if (range.low < 0n) fail("A causal delay must be nonnegative.");
        links.push({
          kind: op,
          from: event(args[0]),
          to: event(args[1]),
          ...range,
        });
        break;
      }
      case "shift": {
        arity(4, "shift earlierClock laterClock minChange maxChange");
        const from = origin(args[0]),
          to = origin(args[1]);
        if (from.clock === to.clock)
          fail("A shift needs two different clock segments.");
        links.push({ kind: op, from, to, ...bounds(2) });
        break;
      }
      case "drift": {
        arity(3, "drift earlier.event later.event ppm");
        const from = event(args[0]),
          to = event(args[1]),
          dt = to.time - from.time;
        if (from.clock === to.clock || dt <= 0n)
          fail(
            "Drift requires distinct clock segments and increasing recorded times.",
          );
        if (!/^(0|[1-9][0-9]{0,5})$/.test(args[2]))
          fail("Expected a whole rate from 0 to 999999 ppm.");
        // The admissible *integer* correction change is at most floor(dt*r).
        // Rounding up would admit a witness outside the claimed rate.
        const tolerance = (dt * BigInt(args[2])) / 1000000n;
        links.push({
          kind: op,
          from,
          to,
          line,
          low: dt - tolerance,
          high: dt + tolerance,
        });
        break;
      }
      case "compare":
        arity(2, "compare a.event b.event");
        if (pair.length) fail("Only one comparison is allowed.");
        pair = args.map(event);
        break;
      default:
        fail(
          "Unknown instruction. Use title, clock, span, link, drift, shift or compare.",
        );
    }
  }
  if (!pair.length)
    throw new TraceError(
      0,
      "Add spans and a compare instruction, e.g. compare api.start api.end.",
    );
  return {
    title: title || "Untitled trace",
    clocks,
    spans,
    events,
    links,
    a: pair[0],
    b: pair[1],
  };
}

export function withPair(source: string, a: string, b: string) {
  return source.replace(/^[ \t]*compare[ \t]+[^\r\n]*/m, `compare ${a} ${b}`);
}
