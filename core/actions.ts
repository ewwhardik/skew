import { readIntegerDocument, record } from "./json.ts";
import { MAX_CLOCKS, parse } from "./trace.ts";

function second(value: unknown) {
  if (
    typeof value !== "string" ||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\dZ$/.test(value)
  )
    throw Error("Expected a completed job with whole UTC seconds.");
  const date = new Date(value);
  if (
    !Number.isFinite(date.getTime()) ||
    date.toISOString().replace(".000Z", "Z") !== value
  )
    throw Error("Invalid calendar timestamp.");
  return date.getTime();
}
function id(value: unknown) {
  if (typeof value !== "number" || !Number.isSafeInteger(value) || value < 1)
    throw Error("Job and run IDs must be positive safe integers.");
  return value;
}
export function fromActions(text: string) {
  const doc = readIntegerDocument(text);
  if (
    !record(doc) ||
    !Array.isArray(doc.jobs) ||
    doc.jobs.length !== doc.total_count ||
    !doc.jobs.length ||
    doc.jobs.length > MAX_CLOCKS / 2
  )
    throw Error("Supply all jobs in one response, from 1 to 64 jobs.");
  const seen = new Set<number>();
  let run: number | undefined;
  const jobs = doc.jobs.map((item: unknown) => {
    if (!record(item)) throw Error("Invalid job.");
    const job = id(item.id);
    run ??= id(item.run_id);
    if (id(item.run_id) !== run || seen.has(job))
      throw Error("Mixed runs or duplicate job ID.");
    seen.add(job);
    if (
      typeof item.name !== "string" ||
      !/^([ -~]){1,54}$/.test(item.name) ||
      !item.name.trim()
    )
      throw Error("Job names must use 1–54 printable ASCII characters.");
    const start = second(item.started_at),
      end = second(item.completed_at);
    if (end < start) throw Error("Job ends before its start.");
    return { job, start, end, name: item.name };
  });
  const origin = Math.min(...jobs.map((j) => j.start));
  // A job can start and finish at different fractions of a second.
  // Giving each observation its own clock avoids assuming an exact duration.
  const lines = [
    "title GitHub Actions run " + run,
    "# Assumes UTC labels are truncated to seconds with no other clock error.",
    "# Origin " +
      new Date(origin).toISOString() +
      ". Each reported timestamp has its own rounding error.",
  ];
  for (const [i, { name, job, start, end }] of jobs.entries()) {
    const stem = "j" + (i + 1);
    lines.push(
      "# Job " + job,
      `clock ${stem}-start 0 999.999`,
      `clock ${stem}-end 0 999.999`,
      `span ${stem}a ${stem}-start ${start - origin} ${start - origin} Start ${name}`,
      `span ${stem}b ${stem}-end ${end - origin} ${end - origin} End ${name}`,
      `link ${stem}a.start ${stem}b.end 0 ${end - start + 999}.999`,
    );
  }
  lines.push(`compare j1b.end j${jobs.length}a.start`);
  const source = lines.join("\n") + "\n";
  parse(source);
  return source;
}
