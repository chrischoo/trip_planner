// Console questions that work both typed (TTY) and piped (tests): lines are queued as they arrive.
import { createInterface } from "node:readline";

const rl = createInterface({ input: process.stdin, terminal: false });
const queue: string[] = [];
const waiters: ((line: string | null) => void)[] = [];
let closed = false;
rl.on("line", (l) => (waiters.length ? waiters.shift()!(l) : queue.push(l)));
rl.on("close", () => {
  closed = true;
  while (waiters.length) waiters.shift()!(null);
});

function nextLine(): Promise<string | null> {
  if (queue.length) return Promise.resolve(queue.shift()!);
  if (closed) return Promise.resolve(null);
  return new Promise((r) => waiters.push(r));
}

/** Ask one question. Empty answer → default. Re-asks until `validate` returns null (no error). */
export async function ask(question: string, opts: { def?: string; validate?: (v: string) => string | null } = {}): Promise<string> {
  for (;;) {
    process.stdout.write(`${question}${opts.def !== undefined ? ` [${opts.def}]` : ""}: `);
    const line = await nextLine();
    if (line === null) throw new Error("Input ended before all questions were answered.");
    if (!process.stdin.isTTY) process.stdout.write(`${line}\n`);
    const v = line.trim() || opts.def || "";
    const err = opts.validate?.(v) ?? null;
    if (!err) return v;
    console.log(`  ✗ ${err}`);
  }
}

/** Collect lines until an empty line. */
export async function askLines(question: string): Promise<string[]> {
  console.log(question);
  const out: string[] = [];
  for (;;) {
    const line = await nextLine();
    if (line === null || !line.trim()) return out;
    if (!process.stdin.isTTY) process.stdout.write(`  ${line.slice(0, 90)}${line.length > 90 ? "…" : ""}\n`);
    out.push(line);
  }
}

export async function askYesNo(question: string, def: boolean): Promise<boolean> {
  const v = await ask(`${question} (y/n)`, { def: def ? "y" : "n", validate: (x) => (/^(y|yes|n|no)$/i.test(x) ? null : "Answer y or n") });
  return /^y/i.test(v);
}

export function closeAsk(): void {
  rl.close();
}
