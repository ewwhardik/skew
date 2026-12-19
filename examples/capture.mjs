// A live experiment with a known answer. The parent and worker sample the
// same monotonic timer. After recording, shift only the worker's timestamps.
import { Worker, isMainThread, parentPort } from "node:worker_threads";
import { once } from "node:events";
import { hrtime } from "node:process";
import { ms } from "../core/trace.ts";

const now = () => hrtime.bigint() / 1000n;
if (!isMainThread) {
  parentPort.on("message", (items) => {
    const start = now();
    items.sort((a, b) => a - b);
    const end = now();
    parentPort.postMessage({ start, end, first: items[0] });
  });
  parentPort.postMessage("ready");
} else {
  const worker = new Worker(new URL(import.meta.url));
  try {
    await once(worker, "message");
    const calls = [];
    for (const size of [1000, 10000, 4000]) {
      const data = Array.from({ length: size }, (_, i) => (i * 7919) % size);
      const reply = once(worker, "message");
      const sent = now();
      worker.postMessage(data);
      const [work] = await reply;
      const received = now();
      calls.push({ sent, received, ...work, size });
    }
    const origin = calls[0].sent;
    // Even on a heavily loaded machine the recorded reply will precede the
    // recorded start of its task. Keep the answer out of the clock bounds.
    const shift = calls.at(-1).received - origin + 5000n;
    let bound = 100000n;
    while (bound <= shift) bound *= 10n;
    const radius = ms(bound);
    const lines = [
      "title Worker round trips",
      "# Measured message times with a synthetic worker shift of " +
        ms(shift) +
        " ms.",
      "clock main 0 0",
      "clock worker -" + radius + " " + radius,
    ];
    for (const [i, { sent, received, start, end, size }] of calls.entries()) {
      const budget = ms(received - sent);
      lines.push(
        `span call${i} main ${ms(sent - origin)} ${ms(received - origin)} Sort ${size} items`,
        `span task${i} worker ${ms(start - origin + shift)} ${ms(end - origin + shift)} Local sort`,
        `link call${i}.start task${i}.start 0 ${budget}`,
        `link task${i}.end call${i}.end 0 ${budget}`,
      );
    }
    lines.push("compare call1.end task1.end");
    console.log(lines.join("\n"));
  } finally {
    await worker.terminate();
  }
}
