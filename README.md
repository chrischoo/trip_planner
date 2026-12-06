# Trip Planner

A private web app for planning holiday itineraries with a chatbot you already use (Claude Pro or ChatGPT),
then viewing them on a map and sharing them through private, revocable links.
No AI API keys and no paid map services are needed.

- **Requirements and architecture:** [`PRD.md`](PRD.md) (start with §1; developers and AI assistants start with §23).
- **Planning a trip?** Follow the step-by-step **[planner's guide](docs/planner-guide.html)** (open the file in a browser): one-time setup, then `npm run new-trip` → plan in Claude/ChatGPT → `npm run check-reply` → `npm run publish-trip`.
- **AI coding assistants:** see [`AGENTS.md`](AGENTS.md) / [`CLAUDE.md`](CLAUDE.md).

## Develop

Requires Node.js 24.

```bash
npm install
npm run dev        # http://localhost:3000
npm test           # unit tests
npm run typecheck
npm run lint
```

## Planning with Claude or ChatGPT (before the app screens exist)

```bash
npm run new-trip                        # create a trip by answering questions (writes briefs/<trip-id>.trip.json + briefs)
npm run briefs                          # writes briefs/planning-instructions-*.md and sample briefs
npm run check-reply -- briefs/reply.md  # checks a chatbot reply you pasted into a file
```

See PRD §9.1 for how to save the Planning Instructions in a Claude Project or ChatGPT Project.

### Publish a trip and share it (interim, until the planner screens exist)

```bash
npm run publish-trip -- briefs/plan.md briefs/real-trip-input.json --target https://trip-planner-seven-wine.vercel.app
npm run publish-trip -- briefs/plan.md briefs/real-trip-input.json      # later: update the same link
npm run publish-trip -- --revoke briefs/real-trip-input.json            # turn the link off
```

You'll be asked for the admin passcode (hidden). The link is saved in `briefs/<tripId>.share.json` (git-ignored).

## Deploy (Vercel)

The app is deployed by Vercel from this repository: pull requests get Preview deployments, `main` goes to Production.
Setup and routine operations are in PRD §23.7.

### Set or change the admin passcode

```bash
npm run hash-passcode
```

Paste the printed value (never the passcode itself) into Vercel → Project → Settings → Environment Variables
as `ADMIN_PASSCODE_HASH` (separately for Production and Preview), then redeploy.

## License

[MIT](LICENSE)
