// Usage: npm run hash-passcode
// Prompts for the admin passcode (input hidden) and prints its hash for the ADMIN_PASSCODE_HASH
// environment variable in Vercel. The passcode itself is never saved anywhere. (PRD §6.1, C03)
// Non-interactive: echo -n "passcode" | npm run --silent hash-passcode -- --stdin
import { createInterface } from "node:readline";
import { hashPasscode, MIN_PASSCODE_LENGTH } from "../lib/server/auth/passcode.ts";

async function readHidden(prompt: string): Promise<string> {
  const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  const out = rl as unknown as { _writeToOutput: (s: string) => void; output: NodeJS.WriteStream };
  let prompted = false;
  out._writeToOutput = (s: string) => {
    if (!prompted) { out.output.write(s); prompted = true; }
  };
  return new Promise((resolve) => rl.question(prompt, (answer) => { rl.close(); process.stdout.write("\n"); resolve(answer); }));
}

async function readStdin(): Promise<string> {
  let data = "";
  for await (const chunk of process.stdin) data += chunk;
  return data.replace(/\r?\n$/, "");
}

async function main() {
  let passcode: string;
  if (process.argv.includes("--stdin")) {
    passcode = await readStdin();
  } else {
    passcode = await readHidden(`Admin passcode (min ${MIN_PASSCODE_LENGTH} characters): `);
    const again = await readHidden("Repeat passcode: ");
    if (passcode !== again) {
      console.error("Passcodes don't match. Nothing was created.");
      process.exit(1);
    }
  }
  const hash = await hashPasscode(passcode);
  console.log("\nADMIN_PASSCODE_HASH value (paste this into Vercel, not the passcode):\n");
  console.log(hash);
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exit(1);
});
