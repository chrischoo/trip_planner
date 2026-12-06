// C07 Brief generator (PRD §9, §9.1). Pure: no I/O (INV-3).
import { TripInputSchema, type TripInput } from "../schemas/trip-input";
import { INSTRUCTIONS_VERSION, instructionsText, type Assistant } from "./instructions/text";

export { INSTRUCTIONS_VERSION, type Assistant };

/** The standing Planning Instructions, saved once in a Claude Project or ChatGPT Project (§9.1). */
export function buildInstructions(opts: { assistant: Assistant }): { version: number; markdown: string } {
  return { version: INSTRUCTIONS_VERSION, markdown: instructionsText(opts.assistant) };
}

const KICKOFF =
  "Please check the trip data first and ask me anything that's unclear. Then propose a plan, ending with the complete trip-plan JSON.";

/**
 * A brief for one trip chat.
 * - "full": Planning Instructions + trip data (works in any chat, no Project needed).
 * - "data": trip data only, for a chat inside a Project that already holds the instructions.
 * Throws if the trip data is not a valid trip-input (the caller shows the problems; nothing invalid is ever copied).
 */
export function buildBrief(input: TripInput, opts: { mode: "full" | "data"; assistant: Assistant }): string {
  // Always stamp the current instructions version, so the chatbot's version check matches this brief.
  const data = TripInputSchema.parse({ ...input, instructionsVersion: INSTRUCTIONS_VERSION });
  const json = "```json\n" + JSON.stringify(data, null, 2) + "\n```";
  if (opts.mode === "data") {
    return [
      `# Trip data (for Planning Instructions v${INSTRUCTIONS_VERSION})`,
      `Expects Planning Instructions v${INSTRUCTIONS_VERSION}. If yours differ, tell me before planning.`,
      json,
      KICKOFF,
    ].join("\n\n");
  }
  return [buildInstructions(opts).markdown.trimEnd(), "## Trip data", json, KICKOFF].join("\n\n");
}

export function wordCount(text: string): number {
  return text.split(/\s+/).filter(Boolean).length;
}
