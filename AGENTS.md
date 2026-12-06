# AGENTS.md: Trip Planner

## What this is
Private trip-itinerary web app (Next.js on Vercel). Trips are planned in the owner's chatbot
(Claude or ChatGPT) by copy-paste; the app validates, maps, checks and privately shares plans.
Public repository: never commit secrets, `.env*` files, or real trip data (hotels, real replies).

## Source of truth: read selectively
- Requirements and decisions: `PRD.md`. Do not restate them here; cite sections (e.g. "PRD §14.3").
- Architecture map: read **PRD §23** first. Find the component (C01–C21) in §23.4,
  then open only the folders on its card. Check §23.8 before changing anything.
- Acceptance criteria: PRD Appendix C. Screens: PRD Appendix D.
- Do not change product behaviour without updating the PRD section it comes from.

## Commands
- `npm run dev`: local dev (in-memory storage by default)
- `npm test`: unit tests (Vitest, `tests/unit/`)
- `npm run typecheck`: route types + `tsc --noEmit`
- `npm run lint`: ESLint
- `npm run build`: production build
- `npm run hash-passcode`: create the ADMIN_PASSCODE_HASH value (the owner runs this, never an agent)
- `npm run new-trip`: interactive console wizard that creates `briefs/<tripId>.trip.json` + briefs (PRD D22; the owner runs it)
- `npm run briefs [-- trip-input.json]`: write Planning Instructions + briefs to `briefs/` (git-ignored)
- `npm run check-reply -- reply.md [trip-input.json]`: validate a chatbot reply against trip-plan v1
- `npm run publish-trip -- reply.md trip-input.json --target <site>` / `-- --revoke trip-input.json`: interim publishing (PRD D19; the owner runs it with the admin passcode, never an agent)

## Rules
- Layering: dependencies point inward (PRD §23.3). Pure modules do no I/O (INV-3).
- Keep invariants INV-1…INV-14 (PRD §23.9); run the listed test when you touch one.
- Data shapes only from `lib/schemas` (INV-4). Changing `trip-plan`: follow PRD §23.8.
- No third-party API keys required (INV-5).
- Never write a host name into code; use `APP_BASE_URL` (INV-12).
- Every handler checks access itself, not only `proxy.ts` (INV-13).
- Display text: format times, dates and durations only through `lib/format` (12-hour, English; PRD §17).
- Storage: local = memory or `trips-preview`; never the production store (INV-10).
- Planning-chatbot text lives in `lib/brief/instructions/` (bump its version; INV-11).
- Structural change (folders, routes, env vars, components): update PRD §23.4–23.7
  and this file in the same commit.

## Workflow
- Work on a branch; open a PR; CI (lint, typecheck, unit tests) must pass.
- Each PR gets a Vercel Preview deployment using the `trips-preview` store; E2E runs there.
- The owner merges PRs. Agents do not merge.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
