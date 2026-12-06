# PRD: Trip Itinerary Planner (Plan with Claude, view in the app)

| | |
|---|---|
| **Status** | Draft v4: ready for development. Adds transfer days, offline viewing, domain portability, 12-hour English display, the `trip-input` specification, storage safeguards, acceptance criteria (Appendix C) and a screen inventory (Appendix D). |
| **Display** | English only. Times shown in 12-hour format (e.g. 2:30 PM). One time zone per trip. |
| **Date** | 2026-12-07 |
| **Deployment target** | Vercel (Next.js, Node.js runtime) |
| **Planning** | The planner's own **chatbot subscription**: Claude Pro at claude.ai (primary) or ChatGPT. No AI API key of any kind. |
| **Instruction files** | Kept separate from this PRD: standing **Planning Instructions** for the trip-planning chatbot (§9.1), and **AGENTS.md / CLAUDE.md** for coding assistants (§23.10) |
| **Maps and routing** | Free, keyless services (OpenStreetMap ecosystem) by default. No API key is needed; optional keys are supported for future providers (§18.5). |
| **Access model** | One planner (the site owner) signs in with a passcode. Everyone else sees **nothing** unless they hold a trip's private share link. |
| **Next version** | Claude custom connector (remote MCP server) to replace the copy-paste handoff (§22) |
| **Architecture reference** | §23: diagrams, component catalogue (C01–C21), invariants and change-impact guide, for developers and AI assistants |

---

> **Terminology.** The app works with **any supported planning chatbot**: Claude (primary) or ChatGPT (decision D9). Where this PRD says "Claude" about *planning* (for example "paste into Claude", "Added by Claude", "Feedback for Claude"), read it as **"the planning assistant"**. The app shows the selected assistant's name in its labels. Code and data use neutral names (`assistant`, `c*` = places added by the assistant).

## 1. Summary

A private web app that works **alongside a regular Claude Pro chat** to produce a day-by-day holiday itinerary on an interactive map. The app can then be shared, read-only, **only with people who hold a private link**.

1. **Collect.** The planner (the site owner) signs in and creates a trip. The app asks for:
   - the trip dates,
   - the start location (hotel) for each day,
   - the destinations, as shared Google Maps place links.

   It reads names and exact coordinates straight out of the links, with no API needed.
2. **Plan in Claude.** The app produces a **Planning Brief**: one block of text containing the trip data, the planning rules and the exact reply format. The planner pastes it into Claude Pro and refines the plan in conversation. Each time, Claude ends its reply with the plan as a **JSON block** in a fixed format.
3. **View and check in the app.** The planner pastes Claude's reply into the app, which:
   - draws each day's loop on a map,
   - recalculates real driving times using free routing,
   - flags any problems.

   If there are problems, the app produces a short **Feedback for Claude** message to paste back into the chat.
4. **Publish and share privately.** When the plan is ready, the planner **publishes** it to the trip's **private share link**: a long random URL that cannot be guessed. Anyone with the link sees a read-only map and timeline, with hotel details hidden, and can navigate and print. Anyone without it sees nothing. The planner can **revoke or regenerate** the link at any time. Later edits are not visible to viewers until the planner publishes again.

The app makes **no calls to an AI model** and **uses no paid APIs**. Trips are stored in **private Vercel Blob storage**, within Vercel's free allowance.

## 2. Problem

Travellers collect places as shared Google Maps links. Turning them into a realistic daily plan means grouping nearby places by day and hotel, ordering the stops, respecting opening hours, and fitting each day into the time available.

Claude is good at this reasoning, but in a chat it:

- **cannot show the plan on a map**,
- **cannot verify drive times**, and
- **cannot give companions a clean, navigable itinerary.**

Shared plans also tend to leak: a pasted document or public page is visible to anyone it reaches, and it cannot be taken back. This app connects the two parts. Claude does the thinking; the app does the maps, checks, navigation and **controlled, revocable sharing**.

## 3. Goals and non-goals

### Goals
1. Let the planner plan a whole trip using only their **existing chatbot subscription** (Claude Pro, or ChatGPT) and this app. **No third-party API keys or paid services** are needed.
2. Make the handoff between the app and Claude **copy-paste simple and hard to get wrong**.
3. Show every day clearly on a map and timeline, using **independently recalculated** drive times, with problems flagged.
4. Support **back-and-forth refinement** with Claude, as many times as needed.
5. **Private by default:**
   - Public visitors to the site can see no trips, no trip list and no planning screens.
   - A trip is visible only through its private share link.
   - The planner controls exactly what viewers see and when.
6. Let the planner work from **any device** (laptop for planning, phone on the trip) by keeping trips on the server.
7. Deploy to Vercel's free tier.

### Non-goals
- Calling Claude, ChatGPT or any other AI model from the app.
- Giving the planning chatbot anything beyond the planning instructions and trip data. It never receives this PRD, architecture details, code or secrets (§23.10).
- A Claude custom connector (MCP) in v1. It is planned for the next version (§22).
- Paid map, places or routing APIs.
- An automatic planner or optimiser in the app. Planning is Claude's job; the app checks and displays.
- **More than one planner**, user accounts, or viewer accounts. There is one planner, authenticated by passcode, and viewers are anonymous link holders.
- Editing by viewers, comments, or collaboration.
- Per-person links, passcodes for viewers, link expiry, or view tracking (see the decisions log, §21).
- Bookings, ride-hail integration, native apps.
- **Offline planning.** The planner area needs a connection; only a short local buffer of unsaved edits is kept (§6.3). **Offline viewing of published trips is in scope** (§14.5).
- Importing Google Maps **saved lists**. Only individual place links are supported (D14).
- Trips that span **more than one time zone**, and languages other than English (D13).

## 4. Users and roles

| Role | Who | Can |
|---|---|---|
| **Planner** | The site owner (one person) | Sign in with the admin passcode. Create, edit, delete and plan trips. Work with Claude. Publish, revoke and regenerate share links. |
| **Viewer** | Anyone the planner sends a trip's share link to (family, friends, a driver) | Open that one trip's **published** version, read-only: map, day timelines, notes, Claude's summary, navigation links, print. Cannot see hotel details, other trips, drafts, plan history or planning screens. |
| **Public visitor** | Anyone else who reaches the site | Sees only a neutral "private site" page and the sign-in page. Cannot list, search or discover trips. |

**Reference scenario:** the planner prepares a 6-day trip on Luzon, Philippines. Nights 1–3 are at a hotel in Quezon City and nights 4–6 in Tagaytay. There are 18 Google Maps links (for example Quezon Memorial Circle and Taal Lake), and days run from 09:00 to 20:00. The planner shares the trip's link in the family chat. Family members open it on their phones, see each day's route and times without hotel details, and tap through to Google Maps navigation.

## 5. The workflow loop

```
┌──────────────── APP (planner, signed in) ─────┐     ┌──────── CLAUDE PRO CHAT ────────┐
│ 1. Trips dashboard → new trip wizard:          │     │                                 │
│    dates, daily start locations, links         │     │                                 │
│ 2. "Copy Planning Brief"  ─────────────────────┼───▶ │ 3. Discuss, refine; Claude ends │
│                                                │     │    replies with ```json plan    │
│ 4. "Paste Claude's reply"  ◀───────────────────┼──── │                                 │
│ 5. Map + timeline, recalculated drive times,   │     │                                 │
│    issues flagged                              │     │                                 │
│ 6. "Copy feedback for Claude" ─────────────────┼───▶ │ 7. Updated JSON plan            │
│ 8. "Publish" → private share link              │     └─────────────────────────────────┘
│    (revoke / regenerate any time)              │
└──────────────────────┬─────────────────────────┘
                       │ planner sends link privately (chat, SMS, email)
                       ▼
        ┌──────── VIEWER (no sign-in) ────────┐
        │ /s/<random token>: read-only map +  │
        │ timeline of the PUBLISHED version;  │
        │ hotels hidden; navigate; print      │
        └─────────────────────────────────────┘
```

**Recommended setup:** save the app's **Planning Instructions** file once in a **Claude Project** or a **ChatGPT Project** (§9.1). After that, each trip needs only the brief's **"Trip data only"** option.

## 6. Planner access and trip management

### 6.1 Sign-in (single planner)
- The planner's credential is an **admin passcode**. Only its **scrypt hash** is stored, as the Vercel environment variable `ADMIN_PASSCODE_HASH`, generated with the included script `npm run hash-passcode`. The plain passcode is never stored anywhere.
- **Session:** a signed, `HttpOnly`, `Secure`, `SameSite=Lax` cookie, signed with `SESSION_SECRET` (an environment variable) and valid for 30 days. On a shared computer the planner can choose "Don't remember this device", which gives a cookie that ends with the browser session.
- **Brute-force protection:**
  - Up to 5 failed attempts per IP in 15 minutes, then a 15-minute lockout, enforced in the app and with a Vercel Firewall rate-limit rule.
  - The same generic error for every failure.
  - Comparisons are constant-time.
- **"Sign out of all devices"** increments a session version stored in the server's settings record, which invalidates every existing cookie.
- **Forgotten passcode:** set a new `ADMIN_PASSCODE_HASH` in Vercel and redeploy. This is documented in the README.
- **CSRF:** every request that changes data checks the `Origin` header, on top of the SameSite cookie.

### 6.2 Route protection
A Next.js `proxy.ts` (the request interceptor formerly called middleware) **denies by default**.

| Path | Who | Behaviour without a planner session |
|---|---|---|
| `/` | Everyone | Neutral page saying "This is a private site." No app name, trip names or links. A small "Planner sign-in" link. |
| `/login` | Everyone | Passcode form |
| `/s/<token>` | Link holders | Read-only published trip, or a generic "This link isn't available" page |
| `/api/view/<token>` | Link holders | The published snapshot as JSON (used by the viewer page and its offline copy, §14.5), or the uniform 404 |
| `/sw.js`, `/manifest.webmanifest`, static assets | Everyone | Static files, containing no trip data |
| `/trips`, `/trips/*`, all other `/api/*` | Planner only | Redirect to `/login`, or `401` for API routes |

**Site-wide headers:**
- `X-Robots-Tag: noindex, nofollow` on every page, plus a `robots.txt` that disallows everything. This keeps search engines out, including if a link leaks.
- `Referrer-Policy: no-referrer`, so the share token is never sent to Google Maps or tile servers in the Referer header.
- A strict Content-Security-Policy. It allows only the app itself, the tile servers and Google Maps links, plus `worker-src 'self' blob:` for the service worker and MapLibre.

**Defence in depth:** `proxy.ts` is only the **first** gate. Every route handler and every server-rendered planner page **checks the session itself**, and the viewer routes check the share token themselves. Vercel's guidance is not to rely on middleware alone for authentication (INV-13).

The check for "sign out of all devices" (`sessionVersion`) is cached in memory for up to 60 seconds, so that each request doesn't read storage. A sign-out everywhere therefore takes effect within a minute.

### 6.3 Trips dashboard (planner only)
- A list of trips showing the name, dates, status, last edit, and whether a share link is active.
  - The stored status is `draft`, `planned` or `archived`.
  - **"Published"** is not stored. It is shown whenever the trip has an active share link.
- Actions:
  - **New trip** (opens the wizard, §7)
  - **Open**
  - **Duplicate** (copies an earlier trip as a template)
  - **Archive**
  - **Delete**, after typing the trip name to confirm.
    - The share link and the published copy are revoked **immediately**.
    - The trip moves to **Trash** for 30 days (it is stored with Blob's automatic expiry) and can be restored from there.
    - Restoring a trip does **not** bring back its old share link.
  - **Download JSON backup**
  - **Import JSON**
- Trips are stored **on the server** (§18.4), so the same trips appear on every device where the planner is signed in. The browser keeps an IndexedDB cache for speed. Edits are saved automatically with a short delay, and a "Saved / Saving… / Offline, changes kept locally" status is shown.
- **Conflicts:** each trip record has a `revision` number, and saves are **conditional writes** (§18.4). A save based on an outdated revision (for example the same trip open on a laptop and a phone) is rejected. The planner then chooses "Keep this device's version" or "Load the latest", so nothing is silently overwritten.
- **Saving rules (the storage write budget, §18.4):**
  - Autosave waits for **5 seconds without edits**, but runs **at most once every 30 seconds** (D17). It always saves when the planner leaves the page or switches tabs. The Hobby plan allows only 2,000 writes a month, and running out **blocks** storage until the period resets (M0 spike).
  - Each save is **one write** of the trip document.
  - `trips/index.json` is rewritten only when the name, dates, status or share state change.
  - Unsaved edits are kept in IndexedDB until the server confirms the save.
- **Route lines (D17):** full-detail route lines (~10–25 KB per day) are kept only for the **active** and **published** plan versions. Older versions drop them, and they are recomputed if those versions are reopened.
- **Normal flows never call Blob `list()`**, which counts as an advanced operation. The dashboard reads `trips/index.json`.
- **Plan version cap:** up to **50 plan versions** are kept per trip. When there are more, the oldest are removed, except the published version and any version the planner has starred.

## 7. Setup wizard (questions asked at the start)

**Editing after planning:** every wizard step can be reopened from the trip at any time. If the dates, stays, day settings or places change after a plan exists:
- the active plan is marked **"Out of date"**,
- the Issues panel lists what changed,
- **"Copy update for the assistant"** sends the changes to the chatbot.

Existing plan versions are never changed. IDs (`h*`, `p*`, `c*`) are **stable**: they are never renumbered or reused, even after places are deleted, so plans and briefs stay consistent.

### Step 1: Dates of travel
- Trip name and a start and end date (inclusive). The maximum is 21 days.
- **One time zone per trip (D13).** It defaults to the first hotel's time zone, found with the bundled offline `tz-lookup` library, and can be edited. All times are local to that zone. Trips that cross time zones are not supported; the planner picks the zone where most of the trip happens.

### Step 2: Hotels (stays) and each day's start and end
- The planner adds **stays**. Each stay is a hotel with a **check-in date and a check-out date**, and optional check-in and check-out times (defaults 2:00 PM and 12:00 PM). Each new stay's check-in defaults to the previous stay's check-out.
- A location can be entered in three ways:
  - **paste a Google Maps place link** (preferred, because the coordinates are exact),
  - **search by name** using Nominatim (the planner confirms the pin),
  - **drop a pin** on the map.
- **How each day's start and end are derived (D11):**
  - A day **starts** at the hotel where the planner slept the **night before**.
  - It **ends** at the hotel where they sleep **that night**.
  - **Day 1** starts at the first hotel. This can be overridden, for example to start at the arrival airport.
  - The **last day** ends at the last hotel. This can be overridden, for example to end at the departure airport.
  - On normal days the start and end are the same hotel, so the day is a loop.
- **Transfer days:** when the hotel changes, the day **starts at the old hotel and ends at the new one**. On a transfer day:
  - the day is labelled **"Transfer day"** in the planner view;
  - the brief tells the chatbot the old hotel's check-out time and the new hotel's check-in time, so it can plan around luggage and timing;
  - the checks (§12.2) flag leaving after check-out time or arriving before check-in time (as information, not as an error).
- A per-day table shows the derived start and end, and lets the planner override either one for any day (for example, starting from a friend's house).
- The daily time window defaults to 9:00 AM–8:00 PM and can be changed per day.

### Step 3: Destinations (shared Google links)
- A paste box that accepts many links at once. Each link is parsed (§8) and appears as a card showing the name, a mini-map pin, the original link and its status: ✅ parsed / ⚠️ needs a pin / ❌ not a place link.
- Duplicates are merged.
- Optional settings for each destination:
  - **must-do**
  - **pin to a day** and/or a **fixed time**
  - **preferred visit length**
  - **notes for Claude**
  - **arrival point** (D18): where the visit actually starts by road, such as an entrance, car park or port. It is set by pasting a Google link or dropping a pin.
- **Far-from-road check (D18):** when a place is added, the app asks the routing service how far the pin is from the nearest road (`nearest`, planner-only, one request at a time). If it is **more than 500 m** and there is no arrival point, the card shows **"⚠ Far from road (5.5 km): set an arrival point"**. This is typical for lakes, islands, forests and parks, where Google pins the middle of the area. The check is a warning, not a block.

### Step 4: Preferences (passed to Claude as rules)
- **Travel:** driving or ride-hail by default. Transit is suggested only when it saves at least 20 minutes **and** at least 25% of the driving time. Both thresholds are editable.
- **Pace:** Relaxed, Balanced or Packed. This sets the buffer between stops: 20, 10 or 5 minutes.
- **Traffic factor** used by the app's drive-time check: Light ×1.2, Moderate ×1.5 or Heavy ×1.8. Set per trip and can be overridden per day.
- **Meals:** "Plan lunch and dinner stops", "Lunch only" or "Don't plan meals".
- **Anything else** (free text).

## 8. Reading Google Maps links (keyless)

| Input | Example | Handling |
|---|---|---|
| Full place URL | `https://www.google.com/maps/place/Taal+Lake/@13.98,121.01,12z/data=!3m1!4b1!4m6!3m5!1s0x33bd730a1e9e6721:0xeaf42e2516f22dcd!8m2!3d13.9750341!4d121.0220422!16zL20vMDVteHR3?...` | Parsed in the browser |
| Short link | `https://maps.app.goo.gl/AbC123` | A server route that only the planner can use follows the redirect. Only Google hosts are allowed (prevents SSRF). |
| `?q=lat,lng` / `@lat,lng` only | | Coordinates are taken from the URL. The name is "Pinned location" until renamed. |
| Saved list or directions URL | | Rejected with a message: "Paste individual place links." |
| Plain text | `Quezon Memorial Circle` | Nominatim search, and the planner confirms the pin |

**Parsing a full place URL:**
- **Name:** the path segment after `/place/`, URL-decoded.
- **Coordinates:** taken from `!3d{lat}!4d{lng}`. Do **not** use `@lat,lng`, which is only the map viewport centre; it is used only as a fallback, and the place is then marked ⚠️.
- **Feature ID:** `!1s0x…:0x…`, used for de-duplication.
- **Original link:** kept for "Open place in Google Maps".

## 9. The Planning Brief (app → Claude)

**"Copy Planning Brief"** puts a single Markdown message on the clipboard. It has three parts:

1. **Planning rules.** A fixed text, versioned with the schema, that covers:
   - day loops (start location back to end location),
   - time windows,
   - opening hours on the specific date, checked with web search where possible, with the source stated,
   - must-do and pinned places,
   - grouping places by area,
   - the driving default and the transit threshold,
   - meals; new places must include coordinates,
   - asking clarifying questions when helpful,
   - **ending every reply that contains a full or revised plan with the complete plan as one ```json block**, referring to places by ID.
2. **Trip data.** A JSON block (`trip-input`) containing the dates, time zone, each day's start, end and time window, the places (IDs, names, coordinates, links, flags, notes) and the preferences.
3. **Reply format.** The `trip-plan` schema (§10) with a short example.

The brief should be under 4,000 words for 60 places.

There are also two other copy actions: **"Copy Feedback for Claude"** (§12.3) and **"Copy current plan for Claude"**.

The brief contains hotel details because Claude needs them to plan. The brief is something only the planner copies; it is never part of what is shared.

**In-app privacy note (D13):** a short note sits next to every "Copy brief" button:
> "This brief includes your hotel names and locations. Pasting it into Claude or ChatGPT shares them with Anthropic or OpenAI under your account's terms."

The planner can dismiss it. It appears again whenever a new hotel is added.

### 9.1 Standing Planning Instructions (Claude Project / ChatGPT Project)

**Purpose:** give the trip-planning chatbot a permanent, self-contained instruction file, **separate from this PRD**, so each trip chat needs only the trip data.

- **What it is:** C07 generates a Markdown file, `trip-planner-instructions.md`, which the planner can **download** or **copy**. It contains **only**:
  1. the assistant's role and purpose,
  2. the planning rules (Appendix A, "Rules"),
  3. the `trip-plan` reply format (schema summary and example, generated from C17),
  4. an output rule (put the JSON inline in a normal code block),
  5. a version header, `Planning Instructions v{N}`. N is the instructions' own version, bumped whenever the rules or reply format change. It is separate from the `trip-plan` format `version`. Every brief stamps the current N into the trip data's `instructionsVersion`, so the chatbot's version check always matches.
- **What it must never contain:** this PRD or any part of it, architecture or code details, environment variables or secrets, the app's URL or admin paths, or any trip's data. See the separation table in §23.10.
- **One-time setup** (step-by-step guides inside the app):

  | Assistant | Where the instructions go |
  |---|---|
  | **Claude** (Pro) | Create a Project → paste the file into **Project instructions** (or add it to the project knowledge). |
  | **ChatGPT** | Create a Project → paste into the project's **instructions**. Or, where your plan allows, create a **custom GPT** and paste it into its Instructions. |
  | **Other / no project** | Use the **full brief**, which carries the rules and the trip data together. |

- **Each trip:** open a new chat inside that Project, then use "Copy brief → **Trip data only**". The trip-data brief starts with `Expects Planning Instructions v{N}. If yours differ, tell me before planning.`
- **Version updates:** when the rules or the reply format change, the app shows "Planning Instructions updated to v{N+1}: download and replace in your Project". The importer still accepts the previous `trip-plan` version (C17 rule).
- **Assistant selector:** set in Settings, defaulting to Claude, and can be overridden per trip. The options are Claude, ChatGPT and Other. The choice changes only:
  - the app's labels and setup tips,
  - small output hints (for example, Claude may put the JSON in an *artifact* and ChatGPT in *canvas*; the instructions ask for an inline code block, and the importer accepts content copied from either),
  - the `assistant` recorded on each imported PlanVersion, for provenance.

  The rules and the format are **the same for every assistant**.
- **Source of truth:** the instruction text lives in code at `lib/brief/instructions/text.ts`, which holds the master copy and the `INSTRUCTIONS_VERSION` constant. Version history: **v1** (2026-12-07) was the first release; **v2** (2026-12-07) removed the hotel-name privacy rule after D20 (D21). Its worked example (`example.ts`) is **validated against the Zod `trip-plan` schema** (C17) in tests, so the example can't drift from the real format. Appendix A describes the text but is not the master copy.
- **For testing before the app's screens exist:** `npm run briefs` writes the instructions (Claude and ChatGPT versions) and briefs for a trip into `briefs/` (git-ignored). `npm run check-reply -- <reply file>` checks a pasted chatbot reply against the format and the trip data.

### 9.2 Trip data format (`trip-input`, app → chatbot)

The **Trip data** block in every brief. Together with `trip-plan` (§10), it is the full contract between the app and the chatbot.

```json
{
  "format": "trip-input",
  "version": 1,
  "instructionsVersion": 1,
  "tripId": "t_8f3k2",
  "name": "Luzon, December",
  "timeZone": "Asia/Manila",
  "startDate": "2026-12-20",
  "endDate": "2026-12-25",
  "locations": [
    {"id": "h1", "name": "Hotel A, Quezon City", "lat": 14.6507, "lng": 121.0494,
     "googleMapsUrl": "https://www.google.com/maps/place/..."},
    {"id": "h2", "name": "Hotel B, Tagaytay", "lat": 14.1153, "lng": 120.9621}
  ],
  "stays": [
    {"locationId": "h1", "checkIn": "2026-12-20", "checkOut": "2026-12-23",
     "checkInTime": "14:00", "checkOutTime": "12:00"},
    {"locationId": "h2", "checkIn": "2026-12-23", "checkOut": "2026-12-25",
     "checkInTime": "14:00", "checkOutTime": "11:00"}
  ],
  "days": [
    {"date": "2026-12-22", "startId": "h1", "endId": "h1", "startTime": "09:00", "endTime": "20:00"},
    {"date": "2026-12-23", "startId": "h1", "endId": "h2", "startTime": "09:00", "endTime": "20:00",
     "transfer": true}
  ],
  "places": [
    {"id": "p7", "name": "Taal Lake", "lat": 13.9750341, "lng": 121.0220422,
     "googleMapsUrl": "https://www.google.com/maps/place/Taal+Lake/...",
     "mustDo": true, "visitMin": 150, "notes": "Want the boat to the volcano",
     "roadDistanceM": 5549},
    {"id": "p2", "name": "Talim Island", "lat": 14.3515951, "lng": 121.2340199,
     "roadDistanceM": 8144,
     "arrival": {"name": "Binangonan port", "lat": 14.4649, "lng": 121.1925, "source": "planner"}},
    {"id": "p9", "name": "Quezon Memorial Circle", "lat": 14.6514824, "lng": 121.0493203,
     "pinnedDate": "2026-12-21", "fixedTime": "16:00"},
    {"id": "c1", "name": "Balay Dako", "lat": 14.1016, "lng": 120.9530, "origin": "assistant"}
  ],
  "prefs": {"travel": "drive", "transitMinSavingMin": 20, "transitMinSavingPct": 25,
            "pace": "balanced", "bufferMin": 10, "meals": "lunch",
            "extra": "Travelling with two kids"}
}
```

**Rules:**
- **IDs are stable** (§7). Places the chatbot added earlier and the planner accepted keep their `c*` ID and are marked `"origin": "assistant"`.
- Fields that aren't set are left out rather than sent as `null`, to keep the brief short.
- Times in the JSON are **24-hour `"HH:MM"`**. The app *displays* them in 12-hour format (§17).
- Places still marked ⚠️ "needs a pin" are left out, and the planner is warned before copying.
- The arrival-point coordinates in these examples (Binangonan port, Talisay jump-off) are **illustrative**, not verified. Real values come from the planner or the chatbot and are reviewed.
- `roadDistanceM` is included when a place's pin is more than 500 m from a road. It tells the chatbot to suggest an arrival point. `arrival` is included when one has been set or accepted (D18).
- `days` lists every date in the trip. `transfer: true` marks days where `startId ≠ endId` because the hotel changes.
- Planner-only data is never included: plan history, issues, share state, other trips.

## 10. Plan interchange format (Claude → app)

The app accepts **the whole Claude reply** pasted in. It extracts the **last** fenced JSON block whose `"format"` is `"trip-plan"`. A raw JSON paste also works.

```json
{
  "format": "trip-plan",
  "version": 1,
  "tripId": "t_8f3k2",
  "summary": "Days 1–3 cover Quezon City and Manila; days 4–6 are based in Tagaytay with Taal Lake on day 4.",
  "newPlaces": [
    {
      "id": "c1",
      "name": "Balay Dako",
      "lat": 14.1016,
      "lng": 120.9530,
      "googleMapsUrl": "https://maps.google.com/?q=Balay+Dako+Tagaytay",
      "category": "restaurant",
      "reason": "Lunch with a Taal view"
    }
  ],
  "placeInfo": [
    {
      "placeId": "p7",
      "hours": {"mon": "05:00-22:00", "tue": "05:00-22:00", "sun": "05:00-22:00"},
      "hoursSource": "web search, 2026-12",
      "closedDates": [],
      "arrival": {"name": "Talisay boat jump-off", "lat": 14.0952, "lng": 121.0186,
                  "googleMapsUrl": "https://maps.google.com/?q=14.0952,121.0186",
                  "note": "Boats to Volcano Island leave from here; ~30 min crossing"}
    }
  ],
  "days": [
    {
      "date": "2026-12-23",
      "title": "Taal Lake & Tagaytay ridge",
      "startPlaceId": "h2",
      "endPlaceId": "h2",
      "depart": "08:30",
      "stops": [
        {
          "placeId": "p7",
          "arrive": "09:15",
          "depart": "11:45",
          "travelFromPrevMin": 45,
          "mode": "drive",
          "note": "Boat to the volcano island; bring cash"
        },
        {
          "placeId": "c1",
          "arrive": "12:20",
          "depart": "13:30",
          "travelFromPrevMin": 35,
          "mode": "drive"
        }
      ],
      "returnArrive": "19:10",
      "notes": "Leave by 17:30 to avoid ridge traffic."
    }
  ],
  "unscheduled": [
    {"placeId": "p12", "reason": "Closed on Mondays and your only Pasig day is a Monday."}
  ],
  "questions": ["Do you want a sunrise start on day 4?"]
}
```

**Rules:**
- The IDs are `h*` for start and end locations, `p*` for destinations (both assigned by the app) and `c*` for places Claude adds.
- Times are 24-hour `"HH:MM"` in local time, and dates are ISO format. The app shows times to people in 12-hour format.
- **Arrival points (D18):** `placeInfo[].arrival` suggests where to arrive by road for a place whose `roadDistanceM` is over 500 m (an entrance, car park or port). It needs a name and accurate coordinates. Boat crossings and walks from the arrival point are part of the stop's visit time; describe them in `arrival.note` or the stop's `note`. If the planner already set an arrival point, the chatbot should use it and not suggest another.
- On transfer days, `startPlaceId` is the old hotel and `endPlaceId` is the new one, as given in `trip-input`. `returnArrive` always means the arrival time at `endPlaceId`, which is the new hotel on a transfer day.
- **Partial replies:** a reply may cover only some days, but only when the planner has asked for the plan in parts (for very long trips). The app merges parts by date, with the later paste winning for any date, before running the "every date covered" check (§11).
- `mode` is `"drive"` or `"transit"`. A transit leg should include `"transitNote"`.
- `placeInfo.hours` uses one or more ranges per weekday, or `"closed"`. A missing day means unknown.
- Unknown fields are ignored. The `version` field lets the format change over time.

## 11. Import and validation

1. Extract the JSON (tolerating Markdown wrapping, smart quotes and trailing commas). Validate it against the Zod schema.
2. **If it is invalid**, show a readable error list and a **"Copy fix request for Claude"** button.
3. **Reference checks:**
   - Every `placeId` exists.
   - Every trip date is covered, after any partial replies are merged (§10).
   - Must-do places are either scheduled or listed under `unscheduled` with a reason.
   - Pinned places are on their pinned day.
   - Each day's start and end match `trip-input`, including transfer days (old hotel → new hotel).
   - If the plan was made from an older version of the trip data (§7), the app shows "Plan is out of date" with the differences.
4. **New places from Claude** (`c*`) get an "Added by Claude" review: accept, adjust the pin, or reject. **Suggested arrival points** get the same review ("Arrival point suggested by Claude"). An accepted arrival point is saved on the place, with `source: "assistant"`, and used from then on. One the planner set is never replaced without asking.
5. Every import is saved on the server as a **plan version** ("v3 · imported 14:02"). The planner can compare versions or roll back to an earlier one.

## 12. Recalculation and checks (the app as Claude's fact-checker)

### 12.1 Drive times
- **Routing point:** each stop is routed to its **arrival point** if it has one, otherwise to its pin (D18).
- For each day, the app requests a route through the ordered stops from a **free, keyless OSRM-compatible routing service** (§18.2). Free-flow durations are multiplied by the traffic factor.
- The schedule is rebuilt from `depart`:
  - arrival = previous departure + adjusted travel time (+ the pace buffer)
  - visit length = Claude's `depart − arrive` for that stop
  - waits for opening times are added where needed.
- **Transit legs:** the app keeps Claude's estimate, draws the leg dashed, and labels it "transit estimate from Claude".
- Route results (polylines and leg times) are saved with the plan version. **Published views reuse them and never call the routing services.**

### 12.2 Checks
| Check | Example message |
|---|---|
| Late return | "Day 2 returns at 20:40, 40 min after your end time." |
| Closed on arrival | "Arrive Ayala Museum 17:50; closes 18:00 (per Claude, web search)." |
| Closed on that date | "Listed as closed Mondays; scheduled Mon 22 Dec." |
| Drive-time mismatch | "Claude estimated 45 min; route check says 1 h 25 min with ×1.5 traffic." This is flagged when the difference is more than 15 minutes **and** more than 30%. |
| Fixed time missed | "Booked tour at 14:00 but arrival is 14:25." |
| Must-do missing | "Taal Lake (must-do) isn't scheduled and has no reason." |
| Unverified place | "Balay Dako was added by Claude; confirm the pin." |
| Far from road (no arrival point) | "Taal Lake's pin is 5.5 km from the nearest road. Set an arrival point; drive times to it are unreliable." The same check runs on the route itself: any stop that snaps more than 500 m to a road is flagged. |
| Overloaded or empty day | "Day 5 has 7.5 h of driving." / "Day 6 has no stops." |
| Transfer-day timing (information only) | "Leaves Hotel A at 12:40 PM, after its 12:00 PM check-out." / "Arrives at Hotel B at 1:15 PM, before its 2:00 PM check-in." |

**Opening hours: show what's available, otherwise say nothing (D14).**
- Where hours are known (from the chatbot or the planner), they are shown with a small source label, and the hours checks run.
- Where hours are **not** known:
  - **nothing is shown**: no "hours unknown" label and no prompt;
  - **no hours check runs and no warning appears**.

### 12.3 Feedback for Claude
**"Copy feedback for Claude"** produces a compact message containing:
- the issues, with the app's leg times for the affected days,
- the planner's edits as a diff,
- an instruction to fix them and reply with a complete updated `trip-plan` block.

## 13. Itinerary view and light edits (planner)

**Layout:**
- **Desktop:** map (about 60%) beside a timeline panel.
- **Mobile:** full-screen map with a bottom sheet that can be dragged up.

**Navigation:**
- Day tabs plus an **All days** overview, with a colour for each day.
- Claude's `summary`, the day titles and notes, and Claude's `questions` are shown at the top.

**Map:**
- The hotel is marked **Start/End**. On transfer days there are two markers: **Start** (the old hotel) and **End** (the new hotel). Stops are numbered markers.
- The route line follows real roads, in the day's colour. Transit legs are dashed.
- Selecting a marker highlights the matching timeline entry, and the reverse.

**Timeline:**
- Departure, then each stop with arrival and departure, visit length, leg time and mode, note, and hours (only where known). The day ends with the return, or on a transfer day with the arrival at the new hotel.
- **Both times are shown** where they differ: "App: 10:05 AM · Claude: 9:45 AM".
- All times are in 12-hour format (§17).

**Panels:** an Issues panel, and an Unscheduled bucket.

**Light edits:**
- Reorder stops (drag and drop, plus a keyboard "Move to…" menu).
- Move stops between days or to and from Unscheduled.
- Change the visit length. Remove a stop. Edit a note.
- Change the day's departure time or traffic factor.
- Undo and redo.

Edits create a new plan version. **"Copy current plan for Claude"** hands the edited plan back to Claude.

**Publish status bar** (always visible when a share link exists):
- "Viewers see: v4, published 7 Dec 14:20."
- When there are newer changes: "You have unpublished changes (v6). [Publish update]".

## 14. Private sharing

### 14.1 Principles
1. **Private by default.** Creating a trip does not share it. A trip has no share link until the planner creates one.
2. **The link is the key.** Viewers need only the link, with no sign-in or passcode. The link contains a **random token with at least 128 bits of entropy** (22+ URL-safe characters, for example `/s/k7Qx9mP2vB4nR8tZ1wYc3a`). It is generated with `crypto.randomBytes`, reveals nothing about the trip, and cannot be guessed.
3. **Not discoverable.** There is no index of trips or links, search engines are told not to index any page, and the token is never sent to other sites in the Referer header (§6.2).
4. **Viewers see only what was published.** Publishing creates a separate **viewer snapshot** containing only the fields viewers may see. Viewer requests never read the full trip record.
5. **The planner stays in control.** The planner can revoke the link, regenerate it, or publish updates at any time. Revoking takes effect **immediately**.

### 14.2 Share-link lifecycle (one active link per trip)
| Action | Result |
|---|---|
| **Create share link** | Allowed only when the trip has at least one plan version. Generates a token and publishes the currently active plan version as the viewer snapshot. Shows the link with **Copy** and a **QR code**. |
| **Publish update** | Replaces the viewer snapshot with the current active plan version. The link stays the same. Viewers see the new version on their next load. A banner reads "Updated 7 Dec 18:05". |
| **Revoke** | Deletes the token and the snapshot. The link immediately shows "This link isn't available". The trip itself is unaffected. |
| **Regenerate** | Revokes the old link and creates a new token, publishing the same version. Use this when a link has been forwarded too widely. |
| **Delete trip** | Also revokes its link and deletes the snapshot. |

- Links do not expire on their own (see decision D5). They last until revoked or regenerated.
- **Before every publish**, a checklist runs:
  - It warns about any **day notes or stop notes that mention a hotel's name or address**, because hotel details are hidden from viewers (§14.3).
  - It warns about unresolved issues (§12.2) such as a late return or a closed place. The planner may still publish.
  - It shows a preview of exactly what viewers will see.

### 14.3 What viewers see

| Included | Not included |
|---|---|
| Trip name and dates (the planner can set a separate **display name** for viewers) | Unscheduled places and Claude's arrival-point reasoning beyond the chosen point |
| Map for each day and the all-days map: the **hotel and other start/end points by name and exact location** (D20), numbered stops, and route lines from start to end | Trips list, other trips, drafts, plan history, unpublished changes |
| Day timeline: times, stop names, visit lengths, leg times and modes | Issues panel, Unscheduled bucket, Claude's `questions`, preferences, raw Claude replies |
| Stop notes, day notes, Claude's summary | The Planning Brief or any copy-for-Claude content |
| Opening hours, where known (nothing is shown otherwise) | Edit controls of any kind |
| "Open place in Google Maps" for each stop; Navigate (§15.1); Print/PDF (§15.2) | Planner sign-in prompts (only the neutral page) |

**Start and end points (D20, which supersedes the hotel hiding in D7):**
- Each day starts at its start point and ends at its end point, **shown by name and exact location**: for example "9:00 AM · Depart from <hotel>" and "~1:30 PM · Arrive at Example Airport Terminal 1".
- The map shows a **Hotel** marker for hotels, and **Start** or **End** for other points such as an airport. Route lines run the whole way from the start point, through the stops, to the end point.
- A planner's notes in a trailing "( … )" of a location name are not shown, e.g. "Example Airport Terminal 1 (terminal to be confirmed)" displays as "Example Airport Terminal 1".
- Planner-only data (unscheduled places, questions, preferences, history, raw replies) is still never included (strict allow-list, INV-2).

### 14.4 Viewer experience
- A mobile-first, read-only version of §13: day tabs, map and timeline, with the "Updated …" line in the header.
- **How it loads:**
  - `/s/<token>` serves a static page shell, which contains no trip data.
  - The shell fetches the snapshot from `/api/view/<token>`.
  - This lets the same shell work offline (§14.5).
- It loads with **no calls to routing or geocoding services**. Everything comes from the snapshot, apart from map tiles.
- Responses are sent with `Cache-Control: private, no-store`, so no CDN or shared cache can keep serving a revoked or out-of-date trip. The server reads the snapshot **bypassing the Blob cache** (§18.4).
- An invalid, revoked or never-existing token always returns the **same** generic "This link isn't available" page, with a 404 status and the same timing, so links can't be probed. Requests to `/s/*` are rate-limited per IP.
- The viewer page does not link to the planner area or reveal the app's admin paths.

### 14.5 Offline viewing (D12)

Viewers can open a published trip **without a signal**, once they have opened it online at least once.

- **How it works:**
  - A **service worker** (a small script the browser keeps) caches the viewer page shell and that trip's snapshot. Its scope is **limited to `/s/` and `/api/view/`**.
  - On an iPhone or Android phone, viewers can also use "Add to Home Screen", which gives an app-like icon that opens the trip.
- **"Save for offline" button** (also shown as a tip the first time the trip is opened). It downloads:
  - the snapshot;
  - map tiles for each day's area, at zoom levels 10–15 along the route corridor.
  - The tile download is capped at about **30 MB and 2,000 tiles per trip**, to respect the free tile server's fair-use policy. It runs one request at a time and shows progress.
- **Offline behaviour:**
  - A banner says **"Offline: showing the copy saved on [date, time]"**.
  - Map areas whose tiles weren't saved show the route and markers on a plain background.
  - "Open in Google Maps" still opens the Google Maps app, which works offline only if the viewer has downloaded offline maps there; the app shows a hint about this.
  - Printing still works.
- **Updates:** whenever the device is online, the viewer page checks for a newer published version and replaces the saved copy.
- **Revocation and its limit (accepted risk, §21):**
  - When an online device finds that the link has been revoked or regenerated, **the saved copy and its tiles are deleted immediately**, and the "not available" page is shown.
  - A device that stays **offline** keeps its saved copy until it next connects. Revocation cannot reach a device that has no connection.
- **Isolation:** the service worker never caches planner pages, planner APIs or the login page (INV-14). Each trip's saved data is stored under its own key, so opening one trip never exposes another.

### 14.6 Web address and moving to another domain later (D12)

- **Default:** the production address `<project>.vercel.app`. Share links are built from `APP_BASE_URL`.
- **Portability rules**, so that moving later is cheap:
  - No host name is written into the code (INV-12). Every absolute URL comes from `APP_BASE_URL`.
  - Links depend only on the **path** (`/s/<token>`), so the same token works on any domain the app is served from.
  - The snapshot and the trip records store no host names.
- **Moving to a custom domain later** (runbook in §23.7):
  1. Add the domain in Vercel and set `APP_BASE_URL` to it.
  2. Keep the `vercel.app` address attached to the project, and **redirect it permanently (308) to the new domain, keeping the path**. Links already sent keep working.
  3. Effects of the move:
     - The planner signs in again, because cookies belong to one domain.
     - A viewer's offline copy belongs to the old address. It still opens offline, and is replaced the next time the viewer opens the link online.

## 15. Other outputs

### 15.1 Open in Google Maps (keyless)
- **Planner:** `https://www.google.com/maps/dir/?api=1&origin=START&destination=END&waypoints=…&travelmode=driving`. START and END are the same hotel, except on transfer days, when they are the old hotel and the new hotel.
- **Stops use their arrival point** (D18) for navigation and "Navigate here". "Open place" still opens the place's own Google listing.
- **Viewers (D20):** "Navigate the day" is the full route: **origin = the day's start point** (the hotel), waypoints = the stops in order, **destination = the day's end point** (the hotel, or the airport on the last day). "Navigate here" on a stop, or on the start or end point, gives directions from the viewer's current location.
- Waypoint limits apply. Per Google's documentation (verify at build time) the limit is about 3 on mobile browsers and 9 elsewhere. Longer days are split into **Leg 1 / Leg 2…** links.

### 15.2 Print / PDF
- A print stylesheet puts one day per page: a header, a **map snapshot** (the MapLibre canvas exported as an image, with attribution) and the timeline table.
- Each stop has a QR code linking to Google Maps. Hotel information is hidden in the viewer version.
- The PDF is produced with the browser's "Save as PDF".

### 15.3 Backup (planner only)
- Download any trip, with all plan versions, as `.json`. Import a backup as a new trip.
- An "Export all trips" option is in Settings. The dashboard shows "Last full export: 34 days ago" as a gentle reminder after 30 days.
- **Trash** (§6.3): deleted trips can be restored for 30 days.
- *(P2)* **Weekly automatic backup:** a scheduled job (Vercel Schedules) writes `backups/{date}.json`, containing every trip, to the same private store, with a 90-day automatic expiry. This protects against mistakes, but not against losing the whole store; the manual export covers that.

## 16. Functional requirements

| ID | Requirement | Priority |
|---|---|---|
| F1 | Admin passcode sign-in, sessions, lockout, sign out of all devices | P0 |
| F2 | Deny-by-default route protection; neutral public home page; noindex and no-referrer headers | P0 |
| F3 | Trips dashboard: create, open, duplicate, archive, delete, backup and import | P0 |
| F4 | Server-side trip storage with revision-based conflict detection; IndexedDB cache | P0 |
| F5 | Wizard step: dates and time zone | P0 |
| F6 | Wizard step: stays and per-day start/end, daily time windows | P0 |
| F7 | Parse Google Maps place links; status badges; de-duplication | P0 |
| F8 | Short-link expansion (planner only, allow-listed Google hosts) | P0 |
| F9 | Destination flags: must-do, pinned day or time, visit length, notes | P0 |
| F10 | Preferences step | P0 |
| F11 | Generate and copy the Planning Brief (full / trip-data-only) | P0 |
| F12 | Paste and import Claude's reply; validation; reference checks; fix-request prompt | P0 |
| F13 | Map for each day with keyless tiles and routed polylines | P0 |
| F14 | Drive-time recalculation with traffic factor; rebuilt schedule; dual times | P0 |
| F15 | Issues panel and checks | P0 |
| F16 | Copy feedback / current plan for Claude | P0 |
| F17 | Light edits; undo and redo; plan versions | P0 |
| F18 | Review "Added by Claude" places | P0 |
| F19 | **Private share link:** create, copy, QR code; random token of at least 128 bits | P0 |
| F20 | **Publish / publish update** with a pre-publish checklist, a viewer preview and the publish status bar | P0 |
| F21 | **Revoke and regenerate** the link, taking effect immediately | P0 |
| F22 | **Viewer page:** read-only, published snapshot only, start/end points shown as in §14.3 (D20), uniform "not available" response | P0 |
| F23 | Open in Google Maps (full day route from start point to end point, D20; split into legs) | P0 |
| F24 | Print/PDF (planner and viewer variants) | P1 |
| F25 | All-days overview map | P1 |
| F26 | Compare plan versions | P1 |
| F27 | Viewer display name for a trip | P1 |
| F28 | "Suggest order for this day" (keyless round-trip endpoint) | P2 |
| F29 | Cross-check opening hours with OSM `opening_hours` tags (Overpass, keyless) | P2 |
| F30 | Download or copy the **Planning Instructions** file (§9.1), with step-by-step setup guides for Claude and ChatGPT Projects | P0 |
| F31 | Assistant selector (Claude / ChatGPT / Other): labels, tips and recorded provenance | P1 |
| F32 | Planning Instructions version check and "update your Project" prompt | P1 |
| F33 | Repository instruction files for coding assistants: `AGENTS.md`, `CLAUDE.md`, and nested files for security-critical folders (§23.10) | P0 (created when the project is first set up) |
| F34 | **Transfer days:** stays with check-in and check-out; derived start and end for each day; transfer-day labels, markers, brief data and timing checks (§7, §12.2) | P0 |
| F35 | **Offline viewing:** service worker for `/s/` and `/api/view/`, "Save for offline" with capped tile download, offline banner, purge on revoke (§14.5) | P0 |
| F36 | **Domain portability:** no hard-coded hosts; links built from `APP_BASE_URL`; redirect runbook (§14.6) | P0 |
| F37 | **Display format:** English only; 12-hour times; consistent date format (§17) | P0 |
| F38 | **Privacy note** next to Copy brief (§9) | P0 |
| F39 | **Editing after planning:** reopen wizard steps; plan marked "Out of date"; "Copy update for the assistant"; stable IDs (§7) | P0 |
| F40 | **Trash** (30-day restore) and the plan version cap (§6.3) | P1 |
| F41 | Weekly automatic backup (§15.3) | P2 |
| F42 | **Arrival points and the far-from-road check:** road-distance check when a place is added; optional arrival point per place (link or pin); assistant-suggested arrival points with review; routing and navigation use the arrival point (§7, §10, §12) | P0 |

**Acceptance criteria** for every P0 feature are in **Appendix C**. The screen list is in **Appendix D**.

## 17. Non-functional requirements

- **Cost:**
  - No paid services, and no third-party API keys required. Runs on the Vercel Hobby plan, within Vercel Blob's free allowance.
  - The only credentials are ones the planner sets (`ADMIN_PASSCODE_HASH`, `SESSION_SECRET`) and the storage access that Vercel provides automatically when Blob is connected to the project.
  - Optional third-party keys are supported but never required (§18.5).
  - **Storage operation budget:** every read and write to Blob counts against the free plan's monthly allowance of operations. The saving rules (§6.3), session caching (§6.2) and viewer caching (§14.5) keep usage low. M0 measures real usage per trip. If the allowance turns out to be tight, the `StorageProvider` is swapped for a free-tier key–value store (§18.4). Check the exact Hobby allowances in the Vercel dashboard.
- **Security and privacy:**
  - **Deny by default**, as in §6.2.
  - Trip data is stored only in **private** Blob storage and is never directly reachable by URL. It is read only by server code.
  - Viewer snapshots contain only the fields in §14.3.
  - Share tokens are looked up by their **SHA-256 hash**, so a storage listing does not reveal working links.
  - All traffic is over HTTPS. Logs never contain tokens, coordinates or trip content.
  - The server routes for short-link expansion and routing are planner-only, which also protects the free upstream services from abuse.
  - **Defence in depth:** each route handler checks access itself, not only `proxy.ts` (§6.2, INV-13).
  - The planner is told, in the app, that briefs send hotel locations to the chatbot provider (§9).
  - A viewer's offline copy may outlive a revocation on a device that stays offline. This is an accepted risk (§14.5).
  - A security review of the auth and sharing paths is required before launch.
- **Performance:**
  - Opening a viewer link on a phone over 4G: under 2 s to first map render (p75).
  - Import, validation and routing of a 7-day, 30-stop plan: under 5 s.
  - Recalculation after an edit: under 1.5 s.
- **Resilience:**
  - If routing is unavailable, the plan is still shown, with straight-line legs, Claude's times and a banner.
  - Published views never depend on the routing services.
- **Devices:** mobile-first. The latest two versions of the main browsers plus iOS Safari and Android Chrome. Copying and pasting large blocks of text must work smoothly on mobile.
- **Accessibility:** WCAG 2.1 AA, including the viewer page.
- **Language and formats (D13):**
  - English only.
  - **Times are always in 12-hour format**, `h:mm AM/PM` (e.g. 2:30 PM), whatever the browser's locale. Time inputs use AM/PM.
  - Dates are shown as `Sat, Dec 20` in timelines and `Sat, Dec 20, 2026` in headers and print.
  - Durations are shown as `1 h 25 min`, and distances in kilometres.
  - All formatting lives in one module (`lib/format`, C21).
  - Stored data and the chatbot formats keep 24-hour `HH:MM` and ISO dates. The app only converts them for display.
- **Time zone:** one per trip (§7). All calculations use the trip's zone, never the device's.

## 18. Technical architecture

> This section gives the technology details. For diagrams, the component map, folders, invariants and setup steps, see **§23 Architecture reference**.

### 18.1 Stack
- **Framework:** Next.js (App Router), TypeScript, Vercel Functions on the default Node.js runtime.
- **Route protection:** `proxy.ts` for route gating (§6.2). Sessions are signed cookies (`jose`, HS256 with `SESSION_SECRET`), and passcodes are hashed with Node's `crypto.scrypt`.
- **Map:** MapLibre GL JS with OpenFreeMap vector tiles, falling back to OSM raster tiles.
- **UI:** React, Tailwind CSS, `dnd-kit`, a QR code library.
- **State:** Zustand. Trips are loaded and saved through server API routes, with IndexedDB (`idb-keyval`) as a local cache and offline buffer.
- **Validation:** Zod schemas for `trip-input`, `trip-plan`, the stored trip, and the viewer snapshot.

### 18.2 External services (all keyless)
| Purpose | Primary | Fallback | Notes |
|---|---|---|---|
| Map tiles | OpenFreeMap | OSM standard tiles | Attribution required. Only the tile request reaches these servers, and the Referer header is stripped. |
| Driving routes and times | Public OSRM-compatible server (e.g. FOSSGIS `routing.openstreetmap.de`) | OSRM demo server | Low-volume and policy-limited. Planner only, cached, requests spaced out. |
| Geocoding (typed names) | Nominatim | — | At most 1 request per second; search on submit; planner only |
| Short-link expansion | Our server route | — | Allow-listed Google hosts only |
| Opening-hours cross-check (P2) | Overpass API | — | Coverage varies |

### 18.3 Server routes
| Route | Access | Purpose |
|---|---|---|
| `POST /api/auth/login`, `POST /api/auth/logout`, `POST /api/auth/logout-all` | Public (login) / planner | Session management |
| `GET/POST /api/trips`, `GET/PUT/DELETE /api/trips/:id` | Planner | List, create, read, update (with `revision` check) and delete trips |
| `POST /api/trips/:id/share` | Planner | Create the link and publish |
| `POST /api/trips/:id/share/publish` | Planner | Publish an update (replace the snapshot) |
| `POST /api/trips/:id/share/regenerate` | Planner | New token; old one deleted |
| `DELETE /api/trips/:id/share` | Planner | Revoke |
| `POST /api/expand-link` | Planner | Short-link expansion |
| `POST` / `DELETE /api/admin/publish` | Planner (admin passcode as a Bearer header; rate-limited) | **Interim (D19)** until the planner screens exist. `POST` creates or updates a share from a `ViewerSnapshot` (validated against the strict allow-list); `DELETE` revokes it. Used by `npm run publish-trip`. Replaced by `/api/trips/:id/share/*` in M1. |
| `POST /api/route` | Planner | Routing proxy with caching and fallback |
| `POST /api/trips/:id/restore` | Planner | Restore a trip from Trash |
| `GET /s/:token` (static page shell) | Link holder | Viewer app shell with no data. It loads the snapshot from `/api/view/:token` and works offline (§14.5). |
| `GET /api/view/:token` | Link holder | Hashes the token and reads the snapshot (bypassing the cache). Returns `ViewerSnapshot` JSON or the uniform 404. `Cache-Control: private, no-store`. Rate-limited. |
| `GET /sw.js`, `GET /manifest.webmanifest` | Public | Service worker scoped to `/s/` and `/api/view/`; web app manifest |

### 18.4 Storage: private Vercel Blob
The store is accessed only from server code, through a `StorageProvider` interface.

```
settings.json                     { sessionVersion, createdAt, lastFullExportAt }
trips/index.json                  [{ id, name, startDate, endDate, status, shareActive, updatedAt }]
trips/{tripId}.json               full Trip record incl. plan versions (+ revision)
trash/{tripId}.json               deleted trip; Blob TTL 30 days
shares/{sha256(token)}.json       { tripId, publishedVersionId, publishedAt, snapshot: ViewerSnapshot }
backups/{YYYY-MM-DD}.json         (P2) weekly backup of every trip; Blob TTL 90 days
```

**Storage implementation rules** (C16; confirmed against Vercel Blob documentation):
- **Always read fresh.** Private Blob reads can be served from a cache, and the default cache lifetime is long. Every read of `trips/*`, `shares/*` and `settings.json` must **bypass the cache** and read from origin storage (the SDK's no-cache option). Writes set the shortest allowed cache lifetime. This is what makes revocation and publish updates take effect immediately. M0 confirms it with a revoke-then-read test.
- **Conditional writes for conflicts.** Each trip document's **ETag** (Blob's version tag) is kept alongside `revision`. A save uses `put(..., { ifMatch: etag, allowOverwrite: true })`. A precondition failure becomes a 409 and the "keep mine / load latest" prompt (§6.3). This makes the conflict check atomic instead of read-then-write.
- **Write budget:** see the saving rules in §6.3. Login lockout counters are kept by the Vercel Firewall rate-limit rule, plus a short-lived in-memory counter, not in Blob.
- **Automatic expiry** (`ttlDays`) is used for Trash and backups.

- **Two separate private Blob stores (decision D8):**

  | Store | Connected to | Used by |
  |---|---|---|
  | `trips-prod` | **Production** environment only | The live site |
  | `trips-preview` | **Preview** environment (and optionally local development) | Test deployments, E2E tests, development |

  The stores share no data and use separate credentials. Local development uses an **in-memory `StorageProvider`** by default, or the preview store on request, and **never** the production store. At startup the server logs which store is in use (`prod` / `preview` / `memory`) and refuses to start if the deployment environment and the store don't match. For example, a Preview deployment holding production store credentials stops with an error.
- The trip record keeps the **plain token**, so the planner can copy the link again. The share object is keyed by the token's **hash**.
- **Revoke** deletes the `shares/` object and clears the token from the trip record. **Regenerate** does a revoke and then a create.
- **Consistency check in M0:** confirm that reading a deleted or overwritten private blob straight afterwards returns the new state, so that revocation is immediate. If Blob reads turn out to be cached or eventually consistent, switch the `StorageProvider` to a strongly consistent free-tier store, such as Upstash Redis from the Vercel Marketplace, without changing the app.

### 18.5 Provider abstraction and optional API keys
**Decision D1:** v1 ships with **no third-party API key**. Keys can be added later by configuration only.

```ts
interface RoutingProvider {
  id: string; requiresKey: boolean;
  route(points: LatLng[], opts: { profile: 'drive' }): Promise<RouteResult>;  // RouteResult includes each waypoint's snap distance
  nearest(point: LatLng): Promise<{ roadDistanceM: number; road: LatLng }>;  // far-from-road check (D18)
  roundTrip?(points: LatLng[]): Promise<number[]>;
}
interface GeocodingProvider { id: string; requiresKey: boolean; search(q: string): Promise<GeoResult[]> }
interface TileProvider      { id: string; requiresKey: boolean; styleUrl(key?: string): string; attribution: string }
interface PlaceInfoProvider { id: string; requiresKey: boolean; hours(p: LatLng & { name: string }): Promise<Hours | null> }
interface StorageProvider   { get; put; delete; list }   // Vercel Blob (private) by default
```

- A provider registry builds an **ordered chain** for each service type. Keyed providers are included only if their key is present, and the keyless defaults always stay last.
- **Server-side keys** are environment variables such as `ROUTING_PROVIDERS`, `ORS_API_KEY`, `GOOGLE_MAPS_SERVER_KEY` and `MAPTILER_KEY`, all optional. **Browser-side map-tile keys** use `NEXT_PUBLIC_*` variables.
- A missing or invalid key is skipped and never breaks anything. Keyed providers with traffic data switch off the manual traffic factor.
- A "Data sources" note credits the providers that were used.
- **Acceptance:** a fresh deploy with only the required environment variables (`ADMIN_PASSCODE_HASH`, `SESSION_SECRET`, `APP_BASE_URL`, Blob connected) passes the full end-to-end flow.

### 18.6 Data model (TypeScript sketch)
```ts
type Trip = {
  id: string; revision: number; schemaVersion: number;
  name: string; displayName?: string;               // displayName shown to viewers
  status: 'draft' | 'planned' | 'archived';        // "Published" is derived from `share`
  startDate: string; endDate: string; timeZone: string; // one IANA zone per trip
  locations: Location[];                            // h* (hotels / start-end points)
  stays: Stay[];                                    // drive the derived day start/end (§7)
  days: DayConfig[]; places: Place[]; prefs: Preferences;
  plans: PlanVersion[]; activePlanId?: string; starredPlanIds?: string[];
  inputVersion: number;                             // bumped when trip data changes (out-of-date detection)
  nextIds: { h: number; p: number; c: number };     // stable, never reused
  share?: { token: string; createdAt: string; publishedVersionId: string; publishedAt: string };
  createdAt: string; updatedAt: string;
};
type Location = { id: string; name: string; lat: number; lng: number; sourceUrl?: string };
type Stay = { locationId: string; checkIn: string; checkOut: string;
              checkInTime?: string; checkOutTime?: string };     // 24h "HH:MM"
type DayConfig = {
  date: string; startId: string; endId: string;    // derived from stays unless overridden
  startOverride?: boolean; endOverride?: boolean;
  transfer: boolean;                               // startId !== endId because the stay changes
  startTime: string; endTime: string; trafficFactor?: number;
};
type Place = {
  id: string; origin: 'link' | 'search' | 'pin' | 'assistant';
  name: string; lat: number; lng: number; sourceUrl?: string; featureId?: string;
  status: 'ok' | 'needs_pin' | 'unverified';
  mustDo: boolean; pinnedDate?: string; fixedTime?: string; visitMin?: number; notes?: string;
  hours?: Record<'mon'|'tue'|'wed'|'thu'|'fri'|'sat'|'sun', string>;
  hoursSource?: string; closedDates?: string[];
  roadDistanceM?: number;                           // pin to nearest road; > 500 → far-from-road warning (D18)
  arrival?: { name: string; lat: number; lng: number; sourceUrl?: string; note?: string;
              source: 'planner' | 'assistant' };   // routing and navigation target (D18)
};
type Preferences = {
  transitMinSavingMin: number; transitMinSavingPct: number;
  pace: 'relaxed' | 'balanced' | 'packed'; trafficFactor: number;
  meals: 'lunch_dinner' | 'lunch' | 'none'; extra?: string;
};
type PlanVersion = {
  id: string; label: string; createdAt: string; source: 'assistant_import' | 'app_edit';
  assistant?: 'claude' | 'chatgpt' | 'other';       // provenance (F31)
  instructionsVersion?: number;                     // Planning Instructions version used
  basedOnInputVersion: number;                      // trip.inputVersion when the brief was copied
  raw?: string; plan: TripPlan;                     // §10
  computed?: { days: ComputedDay[]; issues: Issue[] };
};
type ComputedDay = {
  date: string; polyline: string;
  legs: { fromId: string; toId: string; mode: 'drive' | 'transit';
          appMin?: number; assistantMin?: number; km?: number }[];
  stops: { placeId: string; appArrive: string; appDepart: string; waitMin: number }[];
  appReturn: string;
};
type Issue = { severity: 'error' | 'warning' | 'info'; date?: string; placeId?: string;
               code: string; message: string };

// Built server-side at publish time. Contains ONLY viewer-visible data (§14.3).
type ViewerSnapshot = {
  schemaVersion: number; title: string; startDate: string; endDate: string;
  timeZone: string; summary?: string; publishedAt: string;
  bases: { label: string; approxLat: number; approxLng: number }[]; // "Base (days 1–3)"; no name or exact coords
  days: {
    date: string; title?: string; notes?: string; depart: string; arriveEnd: string;
    startBase: number; endBase: number; transfer: boolean;
    polyline: string;                               // trimmed ~1 km from both ends
    stops: { n: number; name: string; lat: number; lng: number;  // the arrival point if set, otherwise the pin
             arrivalName?: string;                                // e.g. "Talisay boat jump-off"
             arrive: string; depart: string;
             note?: string; hours?: string; hoursSource?: string; googleMapsUrl?: string;
             legFromPrev: { min: number; mode: 'drive' | 'transit' } }[];
  }[];
};
```

## 19. Edge cases

| Case | Behaviour |
|---|---|
| Public visitor goes to `/trips` or any planner page | Redirected to `/login`. No trip data in the response. |
| Wrong, revoked or random `/s/` token | The same generic "This link isn't available" page and 404, with uniform timing. Rate-limited. |
| A viewer forwards the link | Anyone with the link can view; this is accepted under "link only" (decision D5). The planner can **regenerate** to cut off everyone, then resend the new link to the intended people. |
| The planner edits after publishing | Viewers keep seeing the published version. The status bar shows that there are unpublished changes. |
| Planner tries to publish with blocking issues | Allowed, after the checklist warns. |
| A note mentions the hotel | Warning in the pre-publish checklist with a link to edit the note. |
| Trip deleted while shared | The link is revoked as part of deleting. |
| Same trip edited on two devices | Revision conflict prompt; no silent overwrite. |
| Planner forgets the passcode | Set a new hash in Vercel and redeploy (README). |
| `SESSION_SECRET` rotated | All sessions end. Share links are unaffected, because they don't depend on sessions. |
| Blob storage unavailable | The planner can keep working from the IndexedDB cache ("Offline, changes kept locally") and changes sync later. Viewer links show a temporary error, which is different from "not available". |
| Reply has no `trip-plan` block | "No plan found." One-click request: "output the full trip-plan JSON". |
| Several JSON blocks / names instead of IDs / invented IDs / missing coordinates | Use the last block; match names; otherwise a validation error and a fix request. |
| JSON cut off (long trip) | Invalid, so suggest asking Claude for the days in parts. The app merges pastes. |
| Trip data changed after the brief was sent | Differences shown on import, with "Copy update for Claude". |
| Routing down or no road route | Fallback provider, then straight-line legs with Claude's times. |
| Place pinned in the middle of a lake, island or large park | Far-from-road warning. The planner or chatbot sets an arrival point, and routing goes there. Boat crossings count as part of the visit time (D18). |
| The chatbot suggests an arrival point that is wrong or vague | Shown for review with a pin preview; the planner adjusts, pastes a Google link, or rejects it. |
| Link has no coordinates / is a saved list / is not from Google | ⚠️ needs a pin / rejected with an explanation. |
| More stops than the Google Maps waypoint limit | Navigation split into legs. |
| The planning chatbot's saved instructions are older than the app's | The chatbot reports the mismatch (the brief asks it to). The app also detects the old format version on import, accepts it, and shows "update your Project". |
| The JSON was produced in a Claude artifact or ChatGPT canvas | The planner copies it from there. The importer accepts it, because extraction tolerates content without code fences. |
| A Preview deployment is configured with production store credentials | The server refuses to start, and the error is logged (D8). |
| Two saves race (two devices) | The conditional write fails for one of them, which gets a 409 and the conflict prompt (§18.4). |
| Hotel changes but the chatbot loops the day back to the old hotel | Reference check error: "Dec 23 should end at h2 (transfer day)". The fix request goes back to the chatbot. |
| Stays leave a gap night or overlap | Wizard validation error: every night from the start date to the night before the end date needs exactly one stay. On the last day there is no night, so it ends at the last hotel unless overridden. |
| A place has no known opening hours | Nothing about hours is shown, and no hours check runs (D14). |
| A viewer opens a saved trip offline after it was revoked | The saved copy is shown until the device is next online. Then it is purged and "not available" is shown (accepted risk, §14.5). |
| The offline tile download is interrupted or hits its cap | The trip still works offline, and areas without tiles show the route on a plain background. "Save for offline" can be retried. |
| The domain moves to a custom domain | The old address redirects (308) to the new one with the path kept. The planner signs in again. Viewers' offline copies are replaced on their next online visit (§14.6). |
| Trip data edited after planning | The plan is marked "Out of date", with the differences listed and "Copy update for the assistant" offered (§7). |

## 20. Milestones

| Phase | Scope | Exit criteria |
|---|---|---|
| **M0: Spikes (1 wk)** | Link parser on the 8 real place links for the first trip (`tests/fixtures/google-links.json`; a larger sample, including short links, is deferred, D16). Brief, Planning Instructions and schema tested in real chats with **both Claude Pro and ChatGPT** (inside Projects and without). Keyless routing from Vercel. **Consistency of revocation in private Blob.** Repository set up with `AGENTS.md`/`CLAUDE.md` (F33) and the two Blob stores (D8). **Blob checks:** cache-bypass reads, conditional writes, and operations counted for one full trip lifecycle. **Offline spike:** service worker plus capped tile pre-fetch on an iPhone and an Android phone. | ≥ 95% of links parse; ≥ 90% of replies validate first time **for each assistant**; revocation confirmed immediate; Blob operations per trip measured and within budget; offline viewer works in airplane mode |
| **M1: MVP (5–6 wks)** | All P0 features: F1–F23, F30, F33–F39, F42 | Acceptance criteria in Appendix C pass. Luzon scenario end to end, including a **transfer day** (Dec 23) | Luzon scenario end to end: sign in → wizard → brief → Claude → import → checks → publish → open on a phone as a viewer → revoke → link dead |
| **M2: Polish (2 wks)** | F24–F27, F31–F32, F40, accessibility pass, **security review of auth and sharing**, mobile copy-paste testing | WCAG AA; security review findings fixed; print layouts approved |
| **M3: Extras** | F28–F29, F41 | Decided on based on use |
| **Next version: Claude connector** | §22 | See §22 |

**Measures of success (personal-tool scale):**
- Claude replies that import without a fix request: ≥ 90%.
- Drive-time mismatch warnings after the first feedback round: none, on most trips.
- Wizard to first plan on the map: under 10 minutes.
- Viewer link to map on a phone: under 2 s.
- **No trip data reachable without a valid session or share token**, verified by an automated test that crawls every route without credentials.

## 21. Open questions, risks and decisions

### Open questions
None block development. All open questions are resolved (D11–D14, D18).

### Accepted risks
1. **Forwarded links:** with link-only access, a forwarded link works for whoever receives it. The mitigation is regenerating the link. Revisit if viewer passcodes or per-person links become necessary (both are easy additions on top of §14).
2. **Offline copies outlive revocation** on devices that stay offline, until they next connect (§14.5).
3. **Traffic realism:** a fixed multiplier (×1.2 / ×1.5 / ×1.8) is a rough approximation of real traffic. Keyed providers with traffic data can replace it later (§18.5).
4. **Free-service dependency:** the public routing, geocoding and tile servers have no service guarantee. Mitigated by fallbacks, caching, and published views not depending on routing.
5. **Blob operation allowance:** usage is unknown until M0 measures it. The `StorageProvider` swap is the fallback (§17).

### Decisions log
| # | Decision | Date |
|---|---|---|
| D1 | **API keys:** v1 runs with no third-party API key and only keyless services. Optional keys are supported through environment variables and provider interfaces (§18.5). | 2026-12-07 |
| D2 | **Claude custom connector:** not in v1. Planned for the next version (§22). The `trip-input`/`trip-plan` formats are the shared contract. | 2026-12-07 |
| D3 | **Access model:** a single planner (the site owner) signs in with an admin passcode, set as a hash in Vercel environment variables. No other accounts. The public sees nothing without a share link. | 2026-12-07 |
| D4 | **Storage:** all trips are stored server-side in private Vercel Blob, behind a `StorageProvider` interface, so the planner can use any device. IndexedDB is a cache only. | 2026-12-07 |
| D5 | **Share links:** random unguessable tokens only (≥ 128 bits). **One active link per trip.** Access is **link only**, with no viewer passcode. The planner can **revoke or regenerate** the link. No automatic expiry and no view tracking. | 2026-12-07 |
| D6 | **Publishing:** viewers see only **explicitly published** versions. The planner's later edits stay private until "Publish update". | 2026-12-07 |
| D7 | **Viewer content:** map, day timeline, notes, Claude's summary, navigation and print. *(Hotel hiding superseded by D20.)* ~~Hotel names and exact locations are hidden~~ (approximate "Start" location; route trimmed near the hotel; navigation starts from the viewer's current location). | 2026-12-07 |
| D8 | **Separate Blob stores:** `trips-prod` for the live site and `trips-preview` for test and preview deployments. Local development uses in-memory storage by default. A server with a mismatched store refuses to start (§18.4). | 2026-12-07 |
| D9 | **Any planning chatbot:** Claude Pro (primary) or ChatGPT. Same rules and the same `trip-plan` format; only labels and tips differ (§9.1). | 2026-12-07 |
| D10 | **Instruction files are kept separate from the PRD:** the planning chatbot gets only the Planning Instructions and trip data (§9.1); coding assistants get `AGENTS.md` (canonical) plus `CLAUDE.md` (imports it), which point into the PRD rather than copying it (§23.10). | 2026-12-07 |
| D11 | **Transfer days:** a day starts at the hotel of the previous night and ends at the hotel of that night. When the hotel changes, the day starts at the old hotel and ends at the new one. Check-out and check-in times are passed to the chatbot and checked (§7). | 2026-12-07 |
| D12 | **Offline viewing and domain:** viewers can open a published trip offline after one online visit (§14.5). Production uses `*.vercel.app`; the code is host-agnostic so a custom domain can be added later with a 308 redirect (§14.6). | 2026-12-07 |
| D13 | **Display, time zone and privacy note:** English only; 12-hour times; one time zone per trip; an in-app note that briefs send hotel locations to the chatbot provider. | 2026-12-07 |
| D14 | **Opening hours and inputs:** show hours where known and stay silent otherwise. Traffic factors stay ×1.2 / ×1.5 / ×1.8. Only individual Google Maps place links are supported (no saved lists). | 2026-12-07 |
| D15 | **Storage safeguards:** cache-bypassing reads, ETag conditional writes, a write budget, Trash with a 30-day expiry, a 50-version cap, and access checked in every handler as well as `proxy.ts` (§6.2, §18.4). | 2026-12-07 |
| D16 | **Link test sample:** the 8 real place links for the first trip are enough for M0 (all parse, 8/8). A larger sample, including `maps.app.goo.gl` short links, is deferred to a later testing pass. | 2026-12-07 |
| D17 | **Storage budget and route lines (M0 spike):** autosave at most once every 30 s; full route lines only on the active and published versions; no `list()` in normal flows; check Blob usage monthly. Cache-bypassed reads, conditional writes and immediate revocation are confirmed working (local and inside Vercel). Both keyless OSRM servers work from Vercel and give identical routes. Report: `docs/spikes/m0-storage-routing.md`. | 2026-12-07 |
| D18 | **Area places and arrival points (from the M0 routing spike):** when a place is added, the app checks how far its pin is from the nearest road and warns if it is more than 500 m. Each place can have an optional **arrival point** (entrance, car park or port), set by link or pin, or suggested by the chatbot and reviewed. Routing and navigation use the arrival point. Boat crossings count as part of the visit time; there is no boat travel mode. Affects the first trip's Talim Island, Taal Lake, Makiling and La Mesa Watershed. | 2026-12-07 |
| D19 | **Interim publishing for the first trip:** before the planner screens exist, the planner publishes with `npm run publish-trip`. It checks the plan, routes each day (keyless OSRM), builds the viewer snapshot locally (hotels hidden; it stops if a hotel name appears and warns on parts of one), and sends it to `/api/admin/publish` with the admin passcode. The viewer page (`/s/<token>`, `/api/view/<token>`) is the real M1 implementation. Pre-publish warnings also flag two-word pieces of hotel names (e.g. "Bayview Plaza"). | 2026-12-07 |
| D20 | **Start and end points are shown to viewers (supersedes D7's hotel hiding):** hotels and other start/end points (e.g. the airport) appear by name and exact location in the map and timeline. Route lines are full (start → stops → end), and "Navigate the day" runs from the start point to the end point. Google Maps only; no OpenStreetMap links. The strict allow-list still keeps planner-only data out. | 2026-12-07 |
| D21 | **Planning Instructions v2:** removed the rule telling the chatbot not to name hotels in titles, notes or the summary (no longer needed after D20). Owners re-save the instructions in their Claude/ChatGPT Project. Briefs now stamp the current version into `instructionsVersion`. | 2026-12-07 |
| D22 | **Interim trip creation and the planner's guide:** until the planner screens exist, `npm run new-trip` creates a trip in the console: dates, hotels from Google Maps links with check-in/out, optional arrival and departure points, pasted place links (short links expanded), must-do places, a far-from-road check and preferences. Day start/end come from `lib/stays` (D11). `docs/planner-guide.html` documents the whole process from a planner's point of view, including one-time setup and Claude/ChatGPT differences. | 2026-12-07 |

## 22. Next version: Claude custom connector (MCP)

**Goal:** remove the copy-paste steps. Claude Pro supports **custom connectors**, which are remote MCP servers added in claude.ai Settings → Connectors. Hosting one on Vercel would let Claude read the trip, check drive times and save plans into the app during the chat. This still needs **no Anthropic API key**.

**How it would work:**
1. The planner turns on "Connect to Claude" for a trip and gets a short **trip code**, for example `TAAL-7K2Q`. This code is separate from the viewer share token and never gives viewer access.
2. In Claude, the planner says "Plan trip TAAL-7K2Q". Claude calls the connector's tools:

   | Tool | Purpose |
   |---|---|
   | `get_trip(code)` | Returns the `trip-input` data and the planning rules |
   | `parse_google_link(url)` | Returns the name and coordinates for a link |
   | `check_day(code, dayPlan)` | Runs the §12 recalculation and checks, and returns the issues and app drive times |
   | `save_plan(code, tripPlan)` | Validates and stores the plan as a new plan version. Returns a link to the planner's view. **Never publishes**: publishing stays a manual step for the planner in the app (D6). |
   | `get_plan(code)` | Returns the latest plan, including the planner's edits made in the app |
3. The app shows new plan versions as they arrive.

**What it would need, and what is still to decide:**
- **Storage:** already in place from v1 (§18.4).
- **Access control:** the connector acts for the planner, so it must be authenticated. The options are OAuth on the connector, tied to the admin passcode sign-in, or a secret connector URL. Decide at the start of that version. OAuth is preferred.
- **Rate limiting:** connector calls go through the same planner-only routing proxy and cache (§18.3).
- **Fallback:** copy-paste stays available.
- **ChatGPT:** ChatGPT also offers MCP-based connectors on some plans. Because the tools are a standard MCP server, the same server could serve ChatGPT. Evaluate this in that version; Claude comes first.

**Exit criteria:**
- The Luzon scenario is planned in Claude Pro with no copy-paste.
- At least 95% of `save_plan` calls validate first time.
- A connector call without valid planner authorisation is rejected.

**What v1 must do to prepare:**
- Keep §12 in a pure module (`lib/plan-check/`).
- Use the Zod schemas as the single source for the brief and the validators.
- Keep the `trip-plan` format versioned and backward compatible.

## 23. Architecture reference (for developers and AI assistants)

> **Purpose.** This section is the map of the system. An AI assistant such as Claude Code, or a developer, should be able to understand any part of the app from here **without reading the whole codebase**, and then open only the folders that matter for the task.
>
> **How to use it selectively:**
> 1. Find the component in the **Component catalogue (§23.4)** by its ID (C01–C21) or by keyword.
> 2. Read that component's card: its job, folders, interfaces, dependencies and invariants.
> 3. Check the **Change-impact guide (§23.8)** for the other components a change touches.
> 4. Open only the listed folders and the listed PRD sections.
>
> **Maintenance rule:** whenever a folder, route, component or environment variable is added, renamed or removed, update §23.4–§23.7 in the same commit. The diagrams use Mermaid, which renders on GitHub and in VS Code and is readable as plain text.

### 23.1 Architectural style and the reasons for it

| Decision | Choice | Why (builder: the site owner with Claude Code) |
|---|---|---|
| Overall shape | **One Next.js application** (a modular monolith) in one GitHub repository, deployed as one Vercel project | One codebase and one deploy. Nothing to coordinate between services, which is easiest to build and maintain with an AI assistant. |
| Server | **Vercel Functions** (Node.js runtime), created from Next.js route handlers and server-rendered pages | No servers to run, patch or scale. Free on the Hobby plan. |
| Data | **Private Vercel Blob**: JSON documents, one per trip | No database server to administer. Trips are naturally self-contained documents. Hidden behind `StorageProvider` (C16) so it can be swapped. |
| Domain logic | Pure TypeScript modules in `lib/` with **no I/O** where possible | Easy to test, reusable in the browser, on the server and in the future MCP connector (§22). |
| Contracts | **Zod schemas** (C17) as the single source of truth for all data shapes | One definition drives validation, TypeScript types and the schema text in the Planning Brief. |
| External services | Keyless, behind provider interfaces (C15) | Meets the "no keys" rule (D1) while allowing keys later. |
| Security | Deny-by-default gate (C02), single planner session (C03), capability links for viewers (C12) | Meets D3 and D5 with the fewest moving parts. |
| AI | **None inside the app.** Claude Pro is used by the planner through copy-paste. | No Anthropic API key (§3). The app is deterministic and testable. |

### 23.2 System context (C4 level 1)

```mermaid
flowchart LR
  planner([Planner<br/>site owner])
  viewer([Viewer<br/>share-link holder])
  public([Public visitor])
  claude[[Claude Pro chat<br/>claude.ai]]

  subgraph vercel[Vercel project]
    app[Trip Planner app<br/>Next.js]
    blob[(Vercel Blob<br/>private store)]
  end

  osrm[OSRM routing<br/>keyless]
  nomi[Nominatim geocoding<br/>keyless]
  tiles[OpenFreeMap tiles<br/>keyless]
  gmaps[Google Maps<br/>links and navigation]

  planner -- HTTPS + session cookie --> app
  viewer -- HTTPS /s/token --> app
  public -- HTTPS: neutral page only --> app
  planner -. manual copy/paste of brief and JSON .- claude
  app -- read/write JSON --> blob
  app -- server-side, planner only --> osrm
  app -- server-side, planner only --> nomi
  app -- expand short links --> gmaps
  planner -- map tiles --> tiles
  viewer -- map tiles --> tiles
  planner -- open navigation --> gmaps
  viewer -- open navigation --> gmaps
```

**Key point:** in v1 there is **no system connection between the app and Claude**. The dashed line is a human copying and pasting. In the next version (§22), an MCP connector would replace it.

### 23.3 Containers and layers (C4 level 2)

```mermaid
flowchart TB
  subgraph BROWSER[Browser]
    direction TB
    PUI[C04 Planner UI<br/>dashboard, wizard, itinerary, share]
    VUI[C14 Viewer page UI + service worker offline cache]
    MAP[C10 Map and timeline renderer]
    ST[C05 Client store + IndexedDB cache]
    LP[C06 Link parser]
    BR[C07 Brief and feedback generator]
    IM[C08 Plan importer]
    PC[C09 Plan checker]
    NAV[C18 Navigation link builder]
  end

  subgraph SERVER[Vercel Functions - Node.js]
    direction TB
    GATE[C02 Access gate - proxy.ts]
    PUB[C01 Public pages]
    AUTH[C03 Auth service]
    TAPI[C11 Trip API + repository]
    SHR[C12 Share service]
    SNAP[C13 Snapshot builder]
    VSSR[C14 Viewer shell + /api/view]
    PRX[C19 Server proxies<br/>expand-link, route]
    PROV[C15 Provider layer]
    STO[C16 Storage provider]
  end

  SCH[C17 Schemas and types<br/>shared by browser and server]
  BLOB[(Vercel Blob private)]
  EXT[OSRM / Nominatim / Google short links]

  PUI --> ST
  PUI --> MAP
  PUI --> LP
  PUI --> BR
  PUI --> IM
  PUI --> PC
  VUI --> MAP
  MAP --> NAV
  ST -- fetch /api/* --> GATE
  GATE --> AUTH
  GATE --> TAPI
  GATE --> SHR
  GATE --> PRX
  GATE --> PUB
  GATE --> VSSR
  SHR --> SNAP
  TAPI --> STO
  SHR --> STO
  VSSR --> STO
  PRX --> PROV
  PROV --> EXT
  STO --> BLOB
  IM -.uses.-> SCH
  TAPI -.uses.-> SCH
  SNAP -.uses.-> SCH
  BR -.uses.-> SCH
```

**Layering rules:**
- **Domain layer**, in `lib/`: schemas, link parsing, brief, import, plan checking, snapshot building and navigation links. These modules have no knowledge of Next.js, HTTP or storage.
- **Application layer**, in `app/api/*` and the services in `lib/server/`: authentication, trip CRUD and sharing. These modules orchestrate the domain and storage.
- **Infrastructure layer**, in `lib/storage/` and `lib/providers/`: the only modules allowed to talk to Blob or to external services.
- **Presentation layer**, in `app/` pages and `components/`: React UI.
- **Dependencies point inward only.** Presentation → application → domain, and infrastructure is used through interfaces. Domain code never imports from `app/`, `components/`, `lib/storage/` or `lib/providers/`.

### 23.4 Component catalogue

**Source tree (target layout; component IDs in brackets)**
```
trip_planner/
├─ PRD.md                         # requirements + architecture (source of truth); §23 is the map
├─ AGENTS.md                      # [C20] coding-assistant rules (canonical; OpenAI Codex and others)
├─ CLAUDE.md                      # [C20] "@AGENTS.md" + Claude Code specifics
├─ proxy.ts                       # [C02] access gate + security headers
├─ app/
│  ├─ page.tsx                    # [C01] neutral public home
│  ├─ login/page.tsx              # [C01]
│  ├─ (planner)/trips/            # [C04] dashboard, [tripId]/setup|plan|share
│  ├─ s/[token]/page.tsx          # [C14] viewer page shell (no data)
│  ├─ sw.ts → /sw.js              # [C14] service worker (scope /s/ and /api/view/)
│  ├─ manifest.ts                 # [C14] web app manifest
│  └─ api/
│     ├─ auth/…                   # [C03]
│     ├─ view/[token]/route.ts    # [C14] snapshot JSON for link holders
│     ├─ trips/…                  # [C11] incl. [id]/restore; trips/[id]/share/… [C12]
│     ├─ expand-link/route.ts     # [C19]
│     └─ route/route.ts           # [C19]
├─ components/                    # [C04] dashboard, wizard, itinerary, handoff, share
│  ├─ map/  timeline/             # [C10]
│  └─ viewer/                     # [C14]
├─ lib/
│  ├─ schemas/                    # [C17] Zod contracts and types
│  ├─ links/                      # [C06] pure
│  ├─ brief/                      # [C07] pure; brief/instructions/ = Planning Instructions source
│  ├─ import/                     # [C08] pure
│  ├─ plan-check/                 # [C09] pure
│  ├─ snapshot/                   # [C13] pure; has nested AGENTS.md + CLAUDE.md (security-critical)
│  ├─ nav/                        # [C18] pure
│  ├─ format/                     # [C21] pure; 12-hour times, dates, durations, distances
│  ├─ stays/                      # [C09] pure; derive day start/end + transfer days from stays
│  ├─ client/                     # [C05] store, API client, IndexedDB cache
│  ├─ server/{auth,trips,share}/  # [C03] [C11] [C12] application services; auth/ and share/ have nested AGENTS.md + CLAUDE.md
│  ├─ providers/                  # [C15] routing, geocoding, tiles, place info, registry
│  └─ storage/                    # [C16] StorageProvider: Vercel Blob (prod/preview) + in-memory
├─ scripts/hash-passcode.ts       # [C03]
├─ scripts/new-trip.ts            # D22 npm run new-trip: console wizard → briefs/<tripId>.trip.json + briefs
├─ scripts/make-briefs.ts         # [C07] npm run briefs → briefs/ (git-ignored)
├─ scripts/check-reply.ts         # [C07/C08] npm run check-reply: validate a pasted chatbot reply
├─ scripts/spikes/                # M0 checks: blob-check.ts (preview store only), routing-check.ts
├─ docs/spikes/                   # spike reports (findings behind decisions, e.g. D17)
├─ docs/planner-guide.html        # end-to-end planner's guide (setup → new-trip → chatbot → check → publish)
├─ .github/workflows/ci.yml       # lint, typecheck, unit tests on every PR (§23.9)
└─ tests/{unit,e2e,fixtures}/     # §23.9; fixtures = real links + real chatbot replies
```

Each card lists: **Job · Folders/files · Interfaces · Depends on · Invariants · PRD sections**.

**C01 Public pages**
- **Job:** the neutral home page (`/`) and the login page (`/login`).
- **Files:** `app/page.tsx`, `app/login/page.tsx`
- **Interfaces:** the login form posts to C03.
- **Depends on:** C03.
- **Invariants:** reveals no app name, trip data or admin paths beyond `/login`.
- **PRD:** §6.1–6.2

**C02 Access gate**
- **Job:** decides, for every request, whether it may proceed. Applies the security headers.
- **Files:** `proxy.ts`
- **Interfaces:** allow-list = `/`, `/login`, `/api/auth/login`, `/s/*`, `/api/view/*`, `/sw.js`, `/manifest.webmanifest`, static assets. Everything else requires a valid session from C03, and is otherwise redirected (pages) or refused with 401 (APIs).
- **Depends on:** C03 (session verification).
- **Invariants:**
  - **Deny by default (INV-1).**
  - It is the **first gate only**: handlers check access again themselves (INV-13).
  - Every response carries `X-Robots-Tag: noindex, nofollow`, `Referrer-Policy: no-referrer` and the CSP.
- **PRD:** §6.2

**C03 Auth service**
- **Job:** verify the passcode, issue and verify the session cookie, apply the login lockout, and handle sign-out everywhere.
- **Files:** `lib/server/auth/`, `app/api/auth/*/route.ts`, `scripts/hash-passcode.ts`
- **Interfaces:** `verifyPasscode(input)`, `createSession()`, `verifySession(cookie)`, `requirePlanner(request)` (called by **every** planner handler and page), `logoutAll()`
- **Depends on:**
  - env `ADMIN_PASSCODE_HASH` and `SESSION_SECRET`;
  - C16 (`settings.json` holds the session version, cached in memory for 60 s).
  - Lockout counting uses the Firewall rule plus an in-memory counter; it is not stored in Blob.
- **Invariants:** the plain passcode is never stored or logged. Comparisons are constant-time.
- **PRD:** §6.1

**C04 Planner UI**
- **Job:** the trips dashboard, the setup wizard, the itinerary view with light edits, the Claude handoff panels and the share panel.
- **Files:** `app/(planner)/trips/**`, `components/{dashboard,wizard,itinerary,handoff,share}/`
- **Interfaces:** reads and writes state through C05 only.
- **Depends on:** C05, C06, C07, C08, C09, C10, C18.
- **Invariants:** no direct `fetch` calls (everything goes through the C05 API client). Every edit creates a new PlanVersion.
- **PRD:** §6.3, §7, §9, §11, §13, §14.2

**C05 Client store and cache**
- **Job:** in-memory state, save with a short delay, revision tracking, offline buffer, typed API client.
- **Files:** `lib/client/store.ts`, `lib/client/api.ts`, `lib/client/cache.ts` (IndexedDB)
- **Interfaces:** `useTrip(id)`, `saveTrip(trip, baseRevision)`, `api.*`
- **Depends on:** C11, C12, C19 (over HTTP); C17.
- **Invariants:** a save always sends `baseRevision`, and a 409 conflict triggers the "keep mine / load latest" prompt (INV-8).
- **PRD:** §6.3

**C06 Link parser**
- **Job:** turn Google Maps URLs into `{name, lat, lng, featureId, sourceUrl, status}`. Detect lists and directions links.
- **Files:** `lib/links/`
- **Interfaces:**
  - `parseLink(input) → ParsedLink` (place, short_link, text or rejected);
  - `parseMany(paste) → ParsedItem[]` (splits pastes, ignores numbering, marks duplicates);
  - `isSamePlace(a, b)`.
  - All are pure. Types come from `lib/schemas/place-link.ts`. Short links go through C19 `expand-link` and are then parsed again.
- **Tests:** `tests/unit/links.test.ts`, using real links in `tests/fixtures/google-links.json`.
- **Depends on:** none (pure).
- **Invariants:** coordinates come from `!3d/!4d` first, and `@lat,lng` is only a ⚠️ fallback.
- **PRD:** §8

**C07 Brief and feedback generator**
- **Job:** build the **Planning Instructions** file (§9.1), the Planning Brief, the trip-data-only brief, Feedback for the assistant, Current plan for the assistant, and fix requests. Assistant-specific tips are added for Claude, ChatGPT or Other.
- **Files:** `lib/brief/build.ts`, plus `lib/brief/instructions/text.ts` (master text and version) and `example.ts` (schema-validated example). Scripts: `scripts/make-briefs.ts` (`npm run briefs`) and `scripts/check-reply.ts` (`npm run check-reply`).
- **Interfaces:** `buildInstructions({assistant}) → {version, markdown}`, `buildBrief(trip, {mode, assistant})`, `buildFeedback(trip, version)`, `buildFixRequest(errors)`
- **Additional invariant:** the instructions and briefs contain only the planning rules, the reply format and trip data. They never contain PRD text, architecture, URLs or admin paths, or secrets (D10).
- **Depends on:** C17 (the schema text is generated from the Zod schemas).
- **Invariants:** the rules text is versioned with `trip-plan` `version`. Output is under 4,000 words for 60 places.
- **PRD:** §9, §12.3, Appendix A

**C08 Plan importer**
- **Job:** extract the last `trip-plan` JSON from a pasted reply, repair common formatting problems, validate it, check references, and match names to IDs.
- **Files:** `lib/import/`
- **Interfaces:** `importReply(text, trip) → {ok, plan, warnings} | {ok:false, errors}`
- **Depends on:** C17.
- **Invariants:** never changes the trip itself. It returns a candidate PlanVersion for C04 to save.
- **PRD:** §10, §11

**C09 Plan checker**
- **Job:** derive each day's start and end, and the transfer days, from the stays (`lib/stays`). Route each stop to its arrival point if set, otherwise its pin, and raise the far-from-road issue (D18). Rebuild the schedule using routed leg times × traffic factor, then run the §12.2 checks: hours checks only where hours are known, plus the transfer-day timing checks.
- **Files:** `lib/plan-check/`, `lib/stays/`
- **Interfaces:** `checkPlan(trip, plan, routes) → {computedDays, issues}` (pure; routes are passed in).
- **Depends on:** C17. Routes come from C19 via C05.
- **Invariants:** **pure, with no I/O (INV-3)**, so it can be reused server-side by the MCP connector (§22).
- **PRD:** §12

**C10 Map and timeline renderer**
- **Job:** the MapLibre map (markers, polylines, colour per day) and the timeline list. Used by both the planner and the viewer.
- **Files:** `components/map/`, `components/timeline/`
- **Interfaces:** `<TripMap days mode="planner"|"viewer">` and `<DayTimeline …>`
- **Depends on:** C15 tile style (`TileProvider`), C18.
- **Invariants:** in `viewer` mode it renders only `ViewerSnapshot` data. It never receives a full Trip.
- **PRD:** §13, §14.4

**C11 Trip API and repository**
- **Job:** create, read, update and delete trips, maintain the trips index, and check revisions.
- **Files:** `app/api/trips/**/route.ts`, `lib/server/trips/`
- **Interfaces:** the HTTP routes in §18.3, and `TripRepository.get/put/list/delete`
- **Depends on:** C03 (via C02), C16, C17.
- **Invariants:**
  - Writes are conditional on the stored ETag; a stale revision or ETag gets a 409.
  - Deleting a trip calls C12 revoke first, then moves the trip to `trash/` (30-day expiry).
  - `index.json` is rewritten only when summary fields change.
  - Plan versions are capped at 50 (published and starred versions are kept).
- **PRD:** §6.3, §18.3–18.4

**C12 Share service**
- **Job:** create, publish, regenerate and revoke the share link.
- **Files:** `app/api/trips/[id]/share/**`, `lib/server/share/`
- **Interfaces:** `createShare(tripId)`, `publish(tripId)`, `regenerate(tripId)`, `revoke(tripId)`
- **Depends on:** C13, C16, Node `crypto`.
- **Invariants:**
  - Tokens are ≥ 128-bit random (INV-9).
  - Share objects are keyed by `sha256(token)`.
  - One active link per trip.
  - Publishing is always a manual planner action (INV-7).
- **PRD:** §14.2, D5, D6

**C13 Snapshot builder**
- **Job:** convert the published PlanVersion and its computed routes into a `ViewerSnapshot`: start/end points by name and exact location (D20), full route lines, stops at their arrival points, and planner-only fields removed. Also runs the pre-publish checklist (open issues).
- **Files:** `lib/snapshot/`
- **Interfaces:** `buildSnapshot(trip, versionId) → ViewerSnapshot` (pure) and `prePublishChecks(trip, versionId)`
- **Depends on:** C17.
- **Invariants:** **the output contains only allow-listed viewer fields (INV-2)**, enforced by a strict schema and by tests.
- **PRD:** §14.3, D20

**C14 Viewer page and offline support**
- **Job:**
  - the static viewer shell at `/s/[token]`;
  - the snapshot endpoint `/api/view/[token]`;
  - the service worker and manifest for offline viewing;
  - "Save for offline" with the capped tile pre-fetch;
  - the offline banner, update checks, and purging the saved copy on revoke.
- **Files:** `app/s/[token]/page.tsx`, `app/api/view/[token]/route.ts`, `app/sw.ts`, `app/manifest.ts`, `components/viewer/`
- **Interfaces:** `GET /api/view/:token` → `ViewerSnapshot` or the uniform 404. The service worker caches only `/s/*`, `/api/view/*` and tiles saved for offline use.
- **Depends on:** C16, C10, C18, C21.
- **Invariants:**
  - `Cache-Control: private, no-store` on the API. The snapshot is read bypassing the Blob cache.
  - Identical 404 for every failure.
  - **No routing or geocoding calls (INV-6).**
  - Never reads `trips/*`.
  - The service worker never caches planner pages or APIs (INV-14).
  - The saved copy is purged when a 404 is seen online.
  - The tile pre-fetch is capped (about 30 MB / 2,000 tiles) and runs one request at a time.
- **PRD:** §14.4–14.6

**C15 Provider layer**
- **Job:** routing, geocoding, tile and place-info providers, plus the registry and fallback chain.
- **Files:** `lib/providers/{routing,geocoding,tiles,placeinfo}/`, `lib/providers/registry.ts`
- **Interfaces:** the interfaces in §18.5
- **Depends on:** env vars (optional keys).
- **Invariants:**
  - Works with **zero keys (INV-5)**.
  - Keyed providers are used only when their key is set.
  - Keyless providers always come last in the chain.
  - Server-side keys never reach the browser.
- **PRD:** §18.2, §18.5

**C16 Storage provider**
- **Job:** a key–value document store over private Vercel Blob.
- **Files:** `lib/storage/` (`StorageProvider` interface and `blob.ts`)
- **Interfaces:** `get(key)`, `put(key, json)`, `delete(key)`, `list(prefix)`
- **Depends on:** the Blob credentials Vercel provides automatically.
- **Invariants:**
  - The only module that imports `@vercel/blob`. All blobs are private.
  - **Reads bypass the cache**, and writes use `ifMatch` ETags (§18.4 storage rules).
  - It checks the environment and store at startup (INV-10).
- **PRD:** §18.4

**C17 Schemas and types**
- **Job:** Zod schemas and the TypeScript types derived from them: `TripInput`, `TripPlan`, `Trip`, `PlanVersion`, `ViewerSnapshot`, `Issue`.
- **Files:** `lib/schemas/`
- **Interfaces:** `TripPlanSchema` and the others, `type TripPlan = z.infer<…>`
- **Depends on:** none.
- **Invariants:** the **single source of truth (INV-4)**. Any change to `trip-plan` bumps `version` and keeps the old version importable.
- **PRD:** §10, §18.6

**C18 Navigation link builder**
- **Job:** Google Maps URLs for days, legs and stops; splitting days over the waypoint limit; the viewer variant without an origin.
- **Files:** `lib/nav/`
- **Interfaces:** `dayLinks(day, {audience})`, `stopLink(stop)`
- **Depends on:** C17.
- **Invariants:** "Navigate the day" runs start point → stops → end point, split into joined-up legs beyond 3 waypoints (D20). Stops navigate to their arrival point when one is set (D18).
- **PRD:** §15.1

**C19 Server proxies**
- **Job:** short-link expansion and the routing proxy (cache, spacing out requests, fallback).
- **Files:** `app/api/expand-link/route.ts`, `app/api/route/route.ts`
- **Interfaces:** `POST` JSON in and out (§18.3)
- **Depends on:** C15, the Vercel Runtime Cache.
- **Invariants:**
  - Planner-only.
  - Allow-listed Google hosts for expansion (SSRF guard).
  - Respects the usage policies of the upstream services.
- **PRD:** §8, §12.1, §18.3

**C21 Display formatting**
- **Job:** one place for everything shown to people: 12-hour times (`h:mm AM/PM`), dates (`Sat, Dec 20`), durations (`1 h 25 min`), distances (km), and conversion into the trip's time zone.
- **Files:** `lib/format/`
- **Interfaces:** `fmtTime("14:30") → "2:30 PM"`, `fmtDate(iso, {withYear})`, `fmtDuration(min)`, `fmtKm(km)`, `parseTimeInput("2:30 PM") → "14:30"`
- **Depends on:** none (pure).
- **Invariants:** English only. Output is **independent of the device locale**. Stored and exchanged data stay 24-hour or ISO; only this module converts them for display (D13).
- **PRD:** §17

**C20 Instruction files (repository; not run by the app)**
- **Job:** tell coding assistants how to work in this repository, and point them to the right PRD sections.
- **Files:** `/AGENTS.md` (canonical), `/CLAUDE.md` (`@AGENTS.md` plus Claude Code notes); nested `AGENTS.md` + `CLAUDE.md` in `lib/snapshot/`, `lib/server/auth/` and `lib/server/share/`
- **Depends on:** PRD §23.
- **Invariants:** points to the PRD and never copies requirement text. `CLAUDE.md` always imports `AGENTS.md`. Updated in the same commit as structural changes.
- **PRD:** §23.10, D10, Appendix B

### 23.5 Key flows (sequence diagrams)

**F-A: Plan with Claude and import**
```mermaid
sequenceDiagram
  actor P as Planner
  participant UI as Planner UI (C04)
  participant C as Claude Pro chat
  participant R as Route proxy (C19)
  participant O as OSRM
  participant API as Trip API (C11)
  participant S as Blob (C16)
  P->>UI: Copy Planning Brief
  UI-->>P: brief on clipboard (C07)
  P->>C: paste brief, discuss
  C-->>P: reply ending with trip-plan JSON
  P->>UI: paste reply
  UI->>UI: extract and validate (C08, C17)
  UI->>R: route for each day
  R->>O: request (cached, spaced out)
  O-->>R: polyline and leg times
  R-->>UI: routes
  UI->>UI: rebuild schedule and checks (C09)
  UI->>API: PUT trip with new PlanVersion (baseRevision)
  API->>S: write trips/{id}.json
  opt issues found
    UI-->>P: Copy feedback for Claude (C07)
  end
```

**F-B: Publish and view**
```mermaid
sequenceDiagram
  actor P as Planner
  participant SH as Share service (C12)
  participant SN as Snapshot builder (C13)
  participant S as Blob (C16)
  actor V as Viewer
  participant VP as Viewer page (C14)
  P->>SH: Publish
  SH->>S: read trips/{id}.json
  SH->>SN: build ViewerSnapshot
  SN-->>SH: snapshot (hotels hidden)
  SH->>S: write shares/{sha256(token)}.json
  SH-->>P: link /s/{token}
  P-->>V: sends link privately
  V->>VP: GET /s/{token} (static shell)
  VP->>S: GET /api/view/{token} → read shares/{sha256(token)}.json (cache bypassed)
  alt found
    VP-->>V: read-only itinerary (no-store, noindex); service worker saves copy
  else missing or revoked
    VP-->>V: 404 "This link isn't available"; saved copy purged
  end
  opt viewer offline later
    V->>VP: open /s/{token}
    VP-->>V: saved copy + "Offline" banner
  end
```

**F-C: Revoke or regenerate.** C12 deletes `shares/{sha256(oldToken)}.json` and clears `trip.share`. For regenerate, it then creates a new token and runs F-B's publish steps. The next viewer request for the old token takes the `missing` branch.

**F-D: Sign-in.** C01 form → `POST /api/auth/login` → C03 checks the lockout, verifies the scrypt hash, and sets a signed cookie containing `{v: sessionVersion, exp}` → C02 verifies the cookie on every later request.

### 23.6 Data architecture

**Entities and relationships**
```mermaid
erDiagram
  TRIP ||--o{ LOCATION : "start/end points (h*)"
  TRIP ||--|{ STAY : "check-in/out per hotel"
  STAY }o--|| LOCATION : "at"
  TRIP ||--o{ PLACE : "destinations (p*, c*)"
  TRIP ||--|{ DAY_CONFIG : "one per date"
  TRIP ||--o{ PLAN_VERSION : "history"
  PLAN_VERSION ||--o| COMPUTED_RESULT : "routes and issues"
  TRIP ||--o| SHARE : "0..1 active link"
  SHARE ||--|| VIEWER_SNAPSHOT : "published copy"
```

**Physical storage** (Blob keys): see §18.4. Each trip is **one JSON document** containing its locations, places, days, preferences, plan versions and computed results. A share is a separate document containing only the snapshot.

**Data classification**

| Class | Data | Where | Who can read |
|---|---|---|---|
| **Secret** | Passcode hash, `SESSION_SECRET`, optional provider keys | Vercel environment variables | Server code only |
| **Confidential** | Full trip: hotels, all places, notes, plan history, raw Claude replies | `trips/*`, the planner's IndexedDB cache | Planner session only |
| **Restricted (shareable)** | ViewerSnapshot | `shares/*` | Anyone with the token |
| **Public** | Neutral home page, login form | — | Everyone |

**Data lifecycle:**
- Trips live until the planner deletes them. They then stay in Trash for 30 days, removed by Blob's automatic expiry.
- Up to 50 plan versions are kept per trip.
- Snapshots live until revoked, regenerated, or the trip is deleted.
- Viewers' offline copies live on their own devices until they are purged at the next online check after revocation (§14.5).
- Route caches expire on their own time limit.
- Backups are the planner's JSON downloads, plus (P2) weekly automatic backups kept for 90 days (§15.3).

### 23.7 Deployment and environments

```mermaid
flowchart LR
  dev[Planner + Claude Code<br/>local machine] -- git push --> gh[GitHub repository]
  gh -- automatic build --> vb[Vercel build]
  vb --> prev[Preview deployments<br/>one per branch or PR]
  vb --> prod[Production<br/>project.vercel.app]
  env[Vercel env vars] --> prev
  env --> prod
  blobP[(Blob store: production)] --- prod
  blobV[(Blob store: preview)] --- prev
```

- **Environments:**
  - Local (`next dev`, with a local `.env.local` and a dev Blob store or an in-memory `StorageProvider`).
  - Preview (automatic for every branch).
  - Production (the `main` branch).
- **Preview safety (D8):**
  - Preview deployments use the separate **`trips-preview`** Blob store and their own passcode, so tests never touch real trips.
  - Local development defaults to in-memory storage.
  - A store and environment mismatch stops the server at startup.
  - Turn on Vercel **Deployment Protection** for previews.

**Environment variables**

| Variable | Required | Where used | Notes |
|---|---|---|---|
| `ADMIN_PASSCODE_HASH` | Yes | C03 | Created with `npm run hash-passcode` |
| `SESSION_SECRET` | Production, Preview | C03 | 32+ random bytes, stored as a Vercel **Secret**, with a different value in each environment. Rotating it signs every device out. Local development uses a temporary random secret if it is unset. |
| Blob credentials | Yes (automatic) | C16 | Added by Vercel when the Blob store is connected to the project |
| `APP_BASE_URL` | Production, Development | C12, C14 | Used to build share links. It is the **only** place a host name is configured (INV-12). Set to `https://trip-planner-seven-wine.vercel.app` (Production; change it to a custom domain later, §14.6) and `http://localhost:3000` (Development). Preview deployments leave it unset, and the code falls back to `https://${VERCEL_BRANCH_URL}`. |
| `EXPECTED_BLOB_STORE_ID` | Yes | C16 | The store ID this environment must use: `trips-prod` for Production, `trips-preview` for Preview and Development. The startup check compares it with the store in the Blob credentials (INV-10). Not secret. |
| `STORAGE_MODE` | No | C16 | `memory` (default locally) or `blob`. Deployed environments always use `blob`, and the server checks the store against `VERCEL_ENV` (D8). |
| `ROUTING_PROVIDERS`, `ORS_API_KEY`, `GOOGLE_MAPS_SERVER_KEY`, … | No | C15 | Optional future providers (§18.5) |
| `NEXT_PUBLIC_TILE_STYLE_URL`, `NEXT_PUBLIC_MAPTILER_KEY` | No | C10, C15 | Optional tile overrides |

**Setup status (2026-12-07):** steps 1–3 are done. The project is `chrischoos-projects/trip-planner`, connected to `github.com/chrischoo/trip_planner`. The private stores `trips-prod` and `trips-preview` are in region `iad1`. `SESSION_SECRET`, `EXPECTED_BLOB_STORE_ID` and `APP_BASE_URL` are set. **Still to do by the planner:** step 4 (`ADMIN_PASSCODE_HASH` for Production and Preview).

**First-time setup** (the planner already has Vercel and GitHub accounts):
1. Create a GitHub repository and push the project.
2. In Vercel, use "Add New → Project" and import the repository. The framework is detected as Next.js.
3. Under Storage, create **two private Blob stores**, "trips-prod" and "trips-preview". Connect `trips-prod` to **Production only** and `trips-preview` to **Preview** (and Development, if you want to use it locally).
4. Run `npm run hash-passcode` locally. Add `ADMIN_PASSCODE_HASH`, `SESSION_SECRET` and `APP_BASE_URL` in Project → Settings → Environment Variables.
5. Deploy, then sign in at `/login`.
6. Optional: add a Vercel Firewall rate-limit rule for `/api/auth/login` and `/s/*`.

**Routine operations:**

| Task | How |
|---|---|
| Change the passcode | New hash → update the environment variable → redeploy |
| Sign out every device | "Sign out of all devices" in the app, or rotate `SESSION_SECRET` |
| Check for errors | Vercel → Project → Logs (logs contain no tokens or trip content) |
| **Watch storage usage (monthly)** | Vercel → Usage → Blob. Advanced operations (writes) are limited to **2,000/month** on Hobby, and running out blocks storage. If usage nears the limit, lengthen the autosave throttle or move `trips/*` to a free-tier key–value store behind `StorageProvider` (§18.4). See `docs/spikes/m0-storage-routing.md`. |
| Back up | Settings → "Export all trips" |
| Roll back a bad release | Vercel → Deployments → promote the previous deployment |
| Restore a deleted trip | Dashboard → Trash → Restore (within 30 days) |
| **Move to a custom domain** | 1. Vercel → Project → Domains → add the domain. 2. Set `APP_BASE_URL` to `https://<new-domain>` and redeploy. 3. In Domains, set `<project>.vercel.app` to **redirect (308)** to the new domain. 4. Open an old share link and check it reaches the same trip on the new domain. 5. Sign in again. |

**Continuous integration:** GitHub Actions (`.github/workflows/ci.yml`) runs lint, type-check and unit tests on every pull request. Playwright E2E tests run against the pull request's Vercel Preview deployment, which uses the `trips-preview` store.

**Before the first coding session (one-time, on the planner's machine):**
- Sign in to GitHub from the command line: `gh auth login`.
- Install and sign in to the Vercel CLI: `npm i -g vercel`, then `vercel login`.
- Node.js 24+ and git are already installed.

### 23.8 Change-impact guide

| If you change… | Also check | Tests to run |
|---|---|---|
| `trip-plan` format (C17) | C07 brief text, C08 importer, C09, C13, Appendix A, the §22 tool contracts. Bump `version`. | Schema round-trip; import of old-version fixtures |
| What viewers can see (C13) | §14.3, the ViewerSnapshot schema, C10 viewer mode, C18 viewer links | **No-leak tests (INV-2)** |
| Routes or pages (C02) | The allow-list in `proxy.ts`, §6.2, §18.3 | **Unauthenticated crawler test (INV-1)** |
| Auth (C03) | C02, §6.1, the env var table | Login, lockout, sign out everywhere |
| Storage backend (C16) | §18.4, revocation consistency (M0) | Storage contract tests; revoke-then-read test |
| Routing provider (C15) | C19 rate limits and policies, §18.2 | Provider fallback test |
| Link formats (C06) | §8 | Parser fixtures (the 8 real links in `tests/fixtures/google-links.json`; add new link formats as fixtures when they appear) |
| Planning rules or instructions text (C07) | §9.1, Appendix A; bump the instructions version; re-test with Claude **and** ChatGPT | INV-11 deny-list test; import fixtures for each assistant |
| Commands, folders, invariants (any) | `AGENTS.md`, nested `AGENTS.md` (C20), §23.4–23.7 | — (review) |
| Check rules (C09) | §12.2, C07 feedback text | Checker fixtures |
| Stays or transfer-day logic (`lib/stays`, C09) | §7, §9.2 `trip-input`, C13 bases and markers, C18 planner links, Appendix A rule 1 | Day-derivation fixtures (gaps, overlaps, first and last day, overrides) |
| Viewer offline / service worker (C14) | §14.5, INV-14, the CSP (`worker-src`) | Offline E2E in airplane mode; revoke-then-reconnect purge test |
| Display formats (C21) | §17, print layout | Format unit tests (12-hour edge cases: 12:00 AM/PM) |
| Host names or domains | §14.6, `APP_BASE_URL` | INV-12 grep test |

### 23.9 System invariants (must always hold; each has an automated test)

| ID | Invariant | Enforced by | Test |
|---|---|---|---|
| INV-1 | No response contains trip data without a valid planner session, except `/s/:token`, which returns only a ViewerSnapshot | C02, C11, C14 | A crawler requests every route without credentials and asserts no trip fields |
| INV-2 | A ViewerSnapshot contains only allow-listed viewer fields: never unscheduled places, questions, preferences, history or raw replies. Start/end points are shown by name since D20. | C13, C17 | Strict-schema test; snapshot fixtures search for planner-only keys |
| INV-3 | `lib/plan-check`, `lib/links`, `lib/snapshot`, `lib/brief` and `lib/import` do no I/O | Lint rule (restricted imports) | Lint in CI |
| INV-4 | All data shapes come from `lib/schemas` | Code review and lint | Type-check |
| INV-5 | The app runs fully with no third-party keys | C15 | E2E test on a keyless environment |
| INV-6 | The viewer path never calls routing or geocoding | C14 | E2E test with outbound requests mocked to fail |
| INV-7 | Only a planner action can publish (no automatic publish, including the future MCP connector) | C12 | Unit test on the share service |
| INV-8 | No write silently overwrites newer data | C05, C11 | Revision conflict test |
| INV-9 | Share tokens are ≥ 128-bit random, looked up by hash, and never logged | C12, logging config | Unit test; log redaction test |
| INV-10 | Preview and local environments never read or write the production Blob store | C16 startup check | Unit test of the environment/store check |
| INV-11 | Planning Instructions and briefs contain no PRD, architecture, URL or admin-path, or secret content | C07 | Snapshot test of generated instructions against a deny-list |
| INV-12 | No host name is written into the code; all absolute URLs come from `APP_BASE_URL` | Code review, CI grep | A CI step fails on `vercel.app` or `https://` literals outside the config or tests |
| INV-13 | Every planner handler and page calls `requirePlanner()`; viewer routes validate the token; `proxy.ts` is not the only check | C03, C11, C12, C14, C19 | A test calls each handler directly (bypassing `proxy.ts`) without credentials and expects 401/404 |
| INV-14 | The service worker caches only `/s/*`, `/api/view/*` and saved tiles, never planner pages, planner APIs or login | C14 | E2E test that inspects the Cache Storage after planner use |

**Testing tools:**
- Vitest for unit tests of the pure modules.
- Playwright for end-to-end tests: the M1 scenario, the crawler for INV-1, and the viewer test for INV-6.
- Tests run on every pull request, and preview deployments are used for E2E.

### 23.10 Instruction files: what each AI reads (D10)

The project has **four kinds of instruction document**, each written for a different reader. They must stay separate. Each points to the others instead of copying them.

| Document | Reader | Contains | Must **not** contain |
|---|---|---|---|
| `PRD.md` | Humans; coding assistants (selectively, via §23) | Requirements, decisions, architecture: the **what** and **why** | Repository working rules or commands (those go in `AGENTS.md`); trip data |
| `AGENTS.md` (+ `CLAUDE.md`) | **Coding assistants**: OpenAI Codex and other tools that read `AGENTS.md`; Claude Code reads `CLAUDE.md` | How to work in this repository: commands, layering and invariant rules, workflow, and **pointers** to PRD sections | Requirement text copied from the PRD; trip data; secrets |
| Planning Instructions (`trip-planner-instructions.md`, generated by C07) | **Trip-planning chatbot**: a Claude Project or a ChatGPT Project / custom GPT | Planning rules, reply format, privacy and output rules (§9.1) | PRD content, architecture, code, URLs or admin paths, secrets, trip data |
| Planning Brief (generated per trip by C07) | **Trip-planning chatbot**, in a single chat | Trip data (and the rules, if no Project is used) | Same as above, plus other trips' data |

**Coding-assistant files:**
- **`AGENTS.md` is the canonical file.** OpenAI Codex reads it, and so do other agents that follow the AGENTS.md convention.
- **`CLAUDE.md` imports it** using Claude Code's `@AGENTS.md` import line, then adds only Claude Code-specific notes. This keeps the rules in one place, so the two files can't drift apart.
- **Watch for Next.js-generated content.** Next.js 16.3+ writes an agent-rules block into `AGENTS.md` that points to its bundled docs, and some versions also write a `CLAUDE.md` that imports `@AGENTS.md`. Keep that generated block intact and inside its markers, and put the project's own content in the marked sections. After any Next.js upgrade, review the diff to these files.
- **Nested files for security-critical folders.** `lib/snapshot/`, `lib/server/auth/` and `lib/server/share/` each have a short `AGENTS.md` (≤ 20 lines) restating that folder's invariants and required tests, plus a `CLAUDE.md` containing `@AGENTS.md`. Assistants then pick up those rules automatically when working in those folders, without reading the whole PRD.
- **Size and style:**
  - The root `AGENTS.md` is ≤ 150 lines.
  - It holds commands and rules, not explanations.
  - It refers to the PRD by section number (`PRD §23.9 INV-2`) and never copies requirement text.
- **Maintenance:**
  - A change to commands, folders or invariants updates `AGENTS.md` and PRD §23 **in the same commit**.
  - A change to planning rules or the reply format is made in `lib/brief/instructions/` and bumps the instructions version. Neither `AGENTS.md` nor the PRD appendix is the master copy of that text.

Templates for these files are in **Appendix B**.

## Appendix A: Draft Planning Instructions and Brief template

This text is a description only. The master copy is `lib/brief/instructions/text.ts` (§9.1). Generate the current text with `npm run briefs`.
- The **Planning Instructions** file (saved in a Claude or ChatGPT Project) contains the heading, the intro, **Rules** and **Reply format**.
- The **full brief** adds **Trip data**.
- The **trip-data-only brief** contains just the version line and **Trip data**.

````markdown
# Trip planning request (Planning Instructions v2)

You are helping me plan a holiday itinerary. We'll refine it together in this chat.
My trip-planner app will import your plan, draw it on a map and check drive times.

## Rules
1. Each day starts at that day's start location (`startId`) and ends at its `endId`,
   within the day's `startTime`–`endTime`. Usually these are the same hotel. On **transfer days**
   (`"transfer": true`) start at the old hotel and finish at the new one: plan around the
   old hotel's check-out time and the new hotel's check-in time (see `stays`), and luggage.
   All times in the JSON are 24-hour "HH:MM".
2. Default travel is driving/ride-hail. Suggest transit for a leg only if it saves at least
   {transitMinSavingMin} min AND {transitMinSavingPct}% vs driving; give the line/route in `transitNote`.
3. Respect opening hours on the actual date. Use web search to check hours/closures
   where you can and say where hours came from in `placeInfo.hoursSource`.
   If you can't find hours for a place, leave them out; don't guess.
4. Schedule every must-do place, or list it in `unscheduled` with a clear reason.
   Keep pinned places on their pinned date/time.
5. Group nearby places by day; avoid backtracking. Pace: {pace} ({buffer} min between stops).
6. Meals: {meals}. Any place you add must have an id `c1`, `c2`…, a name, accurate lat/lng,
   and a Google Maps link if possible.
7. Large places (lakes, islands, forests, parks) are often pinned far from any road; the trip
   data shows `roadDistanceM` for those. For each one without an `arrival`, suggest where to
   arrive by road (entrance, car park or port) in `placeInfo[].arrival` with accurate
   coordinates. Count any boat crossing or walk in the stop's visit time and explain it in a note.
8. Ask me questions when useful. Explain choices briefly in plain language.
9. **Whenever you present a full or revised plan, end your reply with the complete plan
   as ONE ```json code block in the trip-plan format below.** Refer to my places by id.
   Always send the whole plan, not just changes.

## Trip data
```json
{ "format": "trip-input", "version": 1, ...generated by the app... }
```

## Reply format (trip-plan v1)
...schema summary and short example from §10...
````

## Appendix B: Templates for the coding-assistant instruction files (C20)

**`/AGENTS.md`** (canonical; read by OpenAI Codex and other tools that use AGENTS.md)
````markdown
# AGENTS.md: Trip Planner

## What this is
Private trip-itinerary web app (Next.js on Vercel). Trips are planned in the owner's chatbot
(Claude or ChatGPT) by copy-paste; the app validates, maps, checks and privately shares plans.

## Source of truth: read selectively
- Requirements and decisions: `PRD.md`. Do not restate them here; cite sections (e.g. "PRD §14.3").
- Architecture map: read **PRD §23** first. Find the component (C01–C21) in §23.4,
  then open only the folders on its card. Check §23.8 before changing anything.
- Do not change product behaviour without updating the PRD section it comes from.

## Commands
- `npm run dev`: local dev (in-memory storage by default)
- `npm test` / `npm run test:e2e` / `npm run lint` / `npm run typecheck`
- `npm run hash-passcode`: create ADMIN_PASSCODE_HASH

## Rules
- Layering: dependencies point inward (PRD §23.3). Pure modules do no I/O (INV-3).
- Keep invariants INV-1…INV-14 (PRD §23.9); run the listed test when you touch one.
- Display text: format times, dates and durations only through `lib/format` (12-hour, English; PRD §17).
- Never write a host name into code; use `APP_BASE_URL` (INV-12). Every handler checks access itself (INV-13).
- Data shapes only from `lib/schemas` (INV-4). Changing `trip-plan`: follow PRD §23.8.
- No third-party API keys required (INV-5). Never commit secrets or `.env*` files.
- Storage: local = memory or `trips-preview`; never the production store (INV-10).
- Planning-chatbot text lives in `lib/brief/instructions/` (bump its version; INV-11).
- Structural change (folders, routes, env vars, components): update PRD §23.4–23.7
  and this file in the same commit.

## Workflow
- Work on a branch; open a PR; CI must pass; preview deploy is used for E2E.

<!-- BEGIN: Next.js generated agent rules (do not edit by hand) -->
<!-- END: Next.js generated agent rules -->
````

**`/CLAUDE.md`** (Claude Code)
````markdown
@AGENTS.md

## Claude Code notes
- Use plan mode before changing C02, C03, C12 or C13 (security paths).
- Keep this file to Claude-specific notes only; shared rules belong in AGENTS.md.
````

**Nested example: `lib/snapshot/AGENTS.md`** (with a sibling `CLAUDE.md` containing `@AGENTS.md`)
````markdown
# lib/snapshot: viewer snapshot builder (C13)
- Pure module: no I/O, no imports from app/, components/, lib/storage, lib/providers.
- Output must satisfy ViewerSnapshotSchema (strict allow-list, INV-2): never planner-only data.
- Since D20, start/end points are shown by name and exact location; route lines run start → stops → end.
- Any change: run the snapshot tests and update PRD §14.3 if behaviour changes.
````

## Appendix C: Acceptance criteria (P0 features)

Each criterion should become at least one automated test (unit or E2E), unless it is marked *(manual)*. "Luzon fixture" means the §4 scenario: Dec 20–25, h1 (Quezon City) for the nights of Dec 20–22, h2 (Tagaytay) for Dec 23–24, and 18 place links. Dec 23 is a transfer day.

**Test data the planner must provide before M0 ends:**
- the 8 real Google Maps place links for the first trip (provided 2026-12-07, in `tests/fixtures/google-links.json`); more links and short links are deferred (D16);
- 3–5 real replies from Claude and 3–5 from ChatGPT, produced with the Planning Instructions.

These are stored in `tests/fixtures/`, with hotel names replaced by placeholders.

| Feature | Acceptance criteria |
|---|---|
| **F1 Sign-in** | (1) The correct passcode → dashboard, with a session cookie that is `HttpOnly`, `Secure` and `SameSite=Lax`. (2) A wrong passcode → the same generic error every time; the 6th failure within 15 minutes from one IP → lockout message. (3) "Sign out of all devices" → another signed-in browser is sent to `/login` within 60 seconds. |
| **F2 Route protection** | (1) Without a session, every planner page redirects to `/login` and every planner API returns 401 (crawler test, INV-1). (2) Calling each handler **directly**, without `proxy.ts`, also returns 401 or 404 (INV-13). (3) Every response has `X-Robots-Tag: noindex, nofollow` and `Referrer-Policy: no-referrer`. (4) `/` shows no app name, trip name or link other than "Planner sign-in". |
| **F3 Dashboard** | (1) Create, open, duplicate, archive and delete all work, and the list updates. (2) Delete requires typing the trip name; afterwards the share link returns 404 and the trip appears in Trash. (3) The JSON export of a trip, imported again, produces an identical trip under a new ID. |
| **F4 Storage and conflicts** | (1) An edit made on device A appears on device B after a reload. (2) Editing the same trip on two devices, then saving both → the second save gets the conflict prompt; neither version is lost. (3) Unsaved edits survive a page reload while offline, and sync when the connection returns. (4) Reading straight after a write returns the new data (cache bypass). |
| **F5 Dates and time zone** | (1) An end date before the start date, or a trip longer than 21 days → validation error. (2) The time zone defaults to `Asia/Manila` for a Quezon City hotel and can be changed. (3) Schedule times are unchanged when the device's own time zone is switched. |
| **F6 + F34 Stays and transfer days** | (1) Luzon fixture → Dec 20–22 are loops at h1; Dec 23 is a transfer day h1 → h2; Dec 24–25 are loops at h2. (2) A gap night or overlapping stays → validation error that names the night. (3) Overriding the start of Day 1 (airport) or the end of the last day is kept, and passed into the brief. (4) The transfer day shows Start and End markers and the label "Transfer day". (5) Leaving h1 after its check-out time → an information-level message, not an error. |
| **F7 Link parsing** | (1) The Taal Lake URL gives the name "Taal Lake" and coordinates 13.9750341, 121.0220422 (from `!3d/!4d`, not `@`). (2) ≥ 95% of the fixture links parse with coordinates. (3) The same place pasted twice → one card. (4) A saved-list or directions URL → rejected with the explanation. |
| **F8 Short links** | (1) A `maps.app.goo.gl` fixture link expands and parses. (2) A non-Google host → rejected without any outbound request (SSRF test). (3) Without a session → 401. |
| **F9 Destination flags** | Must-do, pinned day, fixed time, visit length and notes are saved and appear in `trip-input`. A fixed time outside the day's window → validation error. |
| **F10 Preferences** | The defaults are 20 min and 25% for transit, Balanced pace, ×1.5 traffic, lunch only. Changes appear in `trip-input.prefs`. |
| **F11 Brief** | (1) The full brief contains the rules, `trip-input` (valid against its schema) and the reply format. (2) The trip-data-only brief starts with the expected Planning Instructions version. (3) For 60 places, the brief is under 4,000 words. (4) The brief contains no PRD or architecture text, URLs or admin paths, or secrets (INV-11). (5) Places that need a pin are left out, with a warning. |
| **F12 Import** | (1) Each fixture reply imports, or fails with readable errors and a "fix request". (2) The last `trip-plan` block wins. (3) Smart quotes and trailing commas are tolerated. (4) Wrong transfer-day endpoints, unknown IDs or uncovered dates → named errors. (5) Two partial pastes merge by date. (6) An older `trip-plan` version is accepted, with the "update your Project" notice. |
| **F13 Map** | Each day shows the start (and end, on transfer days), numbered stops in order, and the routed polyline in the day's colour. Selecting a marker highlights its timeline entry, and the reverse. |
| **F14 Recalculation** | (1) Leg times = routing service time × traffic factor (+ buffer); waits are added before opening time where hours are known. (2) Where the assistant's time differs, both are shown. (3) If routing is unavailable, straight-line legs are shown with the assistant's times and a banner. |
| **F15 Checks** | (1) Each §12.2 check fires on its fixture and not on a clean plan. (2) A place with no hours → no hours text and no hours issue (D14). |
| **F16 Copy for assistant** | The feedback text lists every issue, gives app leg times for the affected days, includes an edit diff, and asks for a complete `trip-plan`. "Copy update" lists changes to the trip data since the plan was made. |
| **F17 Light edits** | Reorder, move between days, move to and from Unscheduled, change duration, remove a stop and edit a note each recalculate in under 1.5 s and create a new plan version. Undo and redo restore the previous state. Keyboard "Move to…" works without a mouse. |
| **F18 Assistant-added places** | `c*` places show "Added by Claude/ChatGPT". Accept, adjust the pin or reject each work. A rejected place is listed in the feedback text. |
| **F19 Share link** | (1) The token is ≥ 22 URL-safe characters (≥ 128 bits); 10,000 generated tokens have no collisions. (2) The link is built from `APP_BASE_URL`. (3) Copy and QR code work. (4) Storage contains `shares/{sha256}` and never the plain token as a key. |
| **F20 Publish** | (1) Publishing creates a snapshot of the active version; later edits are **not** visible to viewers until "Publish update". (2) The checklist flags notes that mention a hotel and open issues, and shows a viewer preview. (3) The status bar shows the published version and when there are unpublished changes. |
| **F21 Revoke and regenerate** | (1) After revoke, the old link returns 404 on the next request (no delay). (2) After regenerate, the old link returns 404 and the new link shows the same version. (3) A viewer who is online when the link is revoked gets "not available", and their offline copy is deleted. |
| **F22 Viewer page** | (1) Each day shows its start and end point by name and exact location (e.g. the hotel, and Example Airport Terminal 1 on the last day), and route lines run from start to end (D20). (2) Unscheduled places, questions, issues and history are absent. (3) Bad, revoked and random tokens give an identical response and status (404). (4) No routing or geocoding requests are made (INV-6). (5) First map render in under 2 s on simulated 4G *(manual + Lighthouse)*. |
| **F23 Navigation links** | (1) The planner's day link goes from the start to the end with the stops as waypoints (old hotel → new hotel on transfer days). (2) The viewer's "Navigate the day" link also starts at the start point and ends at the end point (D20). (3) A day with more stops than the waypoint limit → Leg 1 / Leg 2 links that join up. |
| **F30 Planning Instructions** | (1) The download or copy contains the version header, rules and reply format, and no trip data (INV-11). (2) Setup guides exist for Claude Projects and ChatGPT Projects. (3) *(manual)* Planning the Luzon fixture in each assistant using only the saved instructions plus the trip-data brief yields a reply that imports. |
| **F33 Instruction files** | `AGENTS.md`, `CLAUDE.md` (starting with `@AGENTS.md`) and the nested files exist and match Appendix B. The root `AGENTS.md` is ≤ 150 lines. |
| **F35 Offline viewing** | (1) After one online visit and "Save for offline", the trip opens in **airplane mode** on iPhone Safari and Android Chrome *(manual + Playwright offline)*, with the "Offline: showing the copy saved on …" banner. (2) The tile download stops at about 30 MB / 2,000 tiles and shows progress. (3) Cache Storage contains no planner pages, APIs or login (INV-14). (4) After publish update, the next online visit replaces the saved copy. |
| **F36 Domain portability** | (1) The CI grep finds no hard-coded host (INV-12). (2) With `APP_BASE_URL` set to a test domain, share links and QR codes use it. (3) *(manual, at migration time)* An old `vercel.app` link redirects (308) to the same path on the new domain. |
| **F37 Display format** | (1) `14:30` → "2:30 PM", `00:05` → "12:05 AM", `12:00` → "12:00 PM". (2) Output is the same with the device locale set to `en-GB` or `fil-PH`. (3) Time inputs accept AM/PM and store 24-hour times. (4) Every on-screen and printed time uses the 12-hour format. |
| **F38 Privacy note** | The note is shown next to every Copy-brief button. It reappears after it has been dismissed if a new hotel is added. |
| **F42 Arrival points** | (1) Adding Taal Lake and Talim Island from the fixtures shows "⚠ Far from road" (5.5 km and 8.1 km); Rizal Park does not. (2) Setting an arrival point by link or pin clears the warning, and the next route goes to the arrival point. (3) `trip-input` includes `roadDistanceM` and `arrival`. (4) An arrival point suggested in `placeInfo` is shown for review; once accepted it is saved with `source: "assistant"` and used for routing. (5) Planner and viewer navigation links for that stop use the arrival point's coordinates. (6) A planner-set arrival point is not replaced by a suggestion without confirmation. |
| **F39 Editing after planning** | (1) Changing a stay, date or place after an import marks the active plan "Out of date" and lists the differences. (2) "Copy update" includes only the changes. (3) IDs stay stable: deleting p3 and adding a new place gives the new place the next unused number, and p3 is not reused. |

## Appendix D: Screen inventory

| # | Screen | Route | Who | Key elements | States to design |
|---|---|---|---|---|---|
| S1 | Private-site page | `/` | Everyone | One sentence and a small "Planner sign-in" link | — |
| S2 | Sign-in | `/login` | Everyone | Passcode field, "Don't remember this device", submit | Error, locked out |
| S3 | Trips dashboard | `/trips` | Planner | Trip cards (name, dates, status, share badge), New trip, Trash, Settings, export reminder | Empty (first use), loading, offline |
| S4 | Wizard: dates | `/trips/[id]/setup?step=dates` | Planner | Name, date range, time zone | Validation errors |
| S5 | Wizard: hotels and days | `…step=stays` | Planner | Stay list (hotel input: link, search or pin; check-in/out dates and times), per-day table (start, end, transfer badge, time window, overrides) | Gap or overlap error, transfer days highlighted |
| S6 | Wizard: destinations | `…step=places` | Planner | Large paste box, place cards (status, mini-map, flags, notes) | Parsing, ⚠️ needs a pin, ❌ rejected, duplicates merged |
| S7 | Wizard: preferences | `…step=prefs` | Planner | Travel and transit thresholds, pace, traffic factor, meals, free text, assistant selector | — |
| S8 | Plan with assistant (handoff) | `/trips/[id]/plan` (panel) | Planner | Copy brief (full / trip data only), privacy note, Planning Instructions download and setup guide, paste-reply box | Import errors with "Copy fix request", out-of-date banner |
| S9 | Itinerary (main workspace) | `/trips/[id]/plan` | Planner | Day tabs and All days, map, timeline, Issues panel, Unscheduled, edit controls, version picker, publish status bar | No plan yet, routing unavailable, unsaved, conflict prompt |
| S10 | Share panel | `/trips/[id]/share` | Planner | Create link, copy, QR, publish update, revoke, regenerate, pre-publish checklist, viewer preview | No link, published (current), unpublished changes |
| S11 | Settings | `/trips/settings` | Planner | Default assistant, sign out of all devices, export all trips, data sources note | — |
| S12 | Trash | `/trips/trash` | Planner | Deleted trips with days remaining, Restore | Empty |
| S13 | Viewer | `/s/[token]` | Link holders | Header (display name, dates, "Updated …"), day tabs, map, timeline, Navigate, Print, Save for offline | Loading, offline banner, saving tiles (progress), "not available" |
| S14 | Print layouts | print CSS of S9 and S13 | Planner, link holders | One day per page: header, map image, timeline table, QR codes | Planner variant (with hotels) and viewer variant (without) |

**S9 Itinerary: desktop (low fidelity)**
```
┌──────────────────────────────────────────────────────────────────────────────┐
│ ◀ Trips   Luzon, December · Dec 20–25, 2026      v6 ▾  Viewers see v4 [Publish update] │
├──────────────────────────────────────────────────────────────────────────────┤
│ [All] [Sat 20] [Sun 21] [Mon 22] [Tue 23 · Transfer] [Wed 24] [Thu 25]       │
├───────────────────────────────────────────────┬──────────────────────────────┤
│                                               │ Tue, Dec 23 · Taal Lake…     │
│        MAP                                    │ Start Hotel A   8:30 AM      │
│   (S)──1──2────3──(E)                         │ ① Taal Lake  9:15–11:45 AM   │
│                                               │    45 min drive · 9:15 vs 9:20│
│                                               │ ② Balay Dako 12:20–1:30 PM   │
│                                               │ …                            │
│                                               │ End Hotel B   ~5:30 PM       │
│                                               ├──────────────────────────────┤
│                                               │ Issues (2) · Unscheduled (1) │
└───────────────────────────────────────────────┴──────────────────────────────┘
  [Copy brief] [Paste reply] [Copy feedback]            Saved ✓
```

**S13 Viewer: mobile (low fidelity)**
```
┌──────────────────────────┐
│ Luzon trip · Dec 20–25   │
│ Updated Dec 7, 6:05 PM   │
│ ⚡Offline: saved Dec 7    │  ← only when offline
├──────────────────────────┤
│ [20][21][22][23][24][25] │
│                          │
│      MAP                 │
│   (S)─1──2──3─(E)        │
│                          │
├──── drag up ─────────────┤
│ Depart 8:30 AM           │
│ ① Taal Lake 9:15–11:45 AM│
│   [Navigate] [Open place]│
│ ② Balay Dako 12:20 PM    │
│ Arrive next stay ~5:30 PM│
│ [Navigate day] [Print]   │
│ [Save for offline]       │
└──────────────────────────┘
```
