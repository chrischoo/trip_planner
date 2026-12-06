// Hidden terminal input for passcodes (never echoed, never logged).
import { createInterface } from "node:readline";

export async function readHidden(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
  let prompted = false;
  out._writeToOutput = (s: string) => {
    if (!prompted) { out.output.write(s); prompted = true; }
  };
  return new Promise((resolve) => rl.question(prompt, (answer) => { rl.close(); process.stdout.write("\n"); resolve(answer); }));
}
