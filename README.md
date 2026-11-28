# TripPace

**Plan multi-day trips together, in real time.** TripPace is a collaborative itinerary planner: share a trip link, edit day plans and budgets with friends live, and generate a whole cohesive trip with AI in one step.

- **Repository:** https://github.com/Jivitesh19/TripPace-DeepSpace
- **Live app:** https://trippace-live.app.space

---

## Key features

- **Real-time collaboration.** Every trip has its own live room. Edits, upvotes, reordering, duration tweaks and budget-slider moves appear instantly for everyone. Presence avatars show who's on the trip and which day they're viewing, and the stop a collaborator is hovering is highlighted.
- **Role-based access per trip.** The creator owns the trip (admin). Anyone signed in who opens the share link joins as a **viewer** (can browse and upvote). The owner can promote people to **editor** (or admin) from the Collaborators panel, and the server enforces those roles on every write.
- **Unified AI itinerary generation.** A single `gpt-4o-mini` call plans all days together as one connected itinerary, so:
  - **user preferences are mandatory** — every activity, place or dietary rule in the notes gets its own named stop; listed activities are spread across different days; anything asked for "every day" / "daily" appears on every day;
  - **zero duplicate venues or repeated activities across days** (unless requested daily);
  - **a clean daily meal cadence** — at most one food stop per time block (breakfast/café in the morning, lunch in the afternoon, dinner in the evening), always paired with non-food activities. A server-side check backs this up.
  - Regenerating a single day passes every other day's stops as "already planned — do not repeat".
  - Malformed model output gets one retry, then clearly labelled placeholder stops, so every day always has 3–5 stops.
- **Transparent budget tracking.** The estimated trip cost is simply the sum of the stops' `cost` fields — nothing scaled or added. The daily budget slider only sets the target that sum is compared against ("$X left" / "Over by $X"); budget-style presets (Budget / Balanced / Premium) set the tier and target without touching stop costs.
- **Pacing at a glance.** Active hours per day with a relaxed / balanced / packed indicator, ported from the original TripPace design.
- **Destination & stop guides.** Short summaries from Wikipedia, with Exa web search as a fallback.
- **Instant start.** A five-day Tokyo sample trip is seeded on first sign-in — no AI credits needed to try the app.
- **Spend controls.** AI and lookup calls are billed to the signed-in user and capped per user per day in the server actions.

## Architecture & tech stack

| Layer | Technology |
| --- | --- |
| Frontend | Vite, React 19, TypeScript, Tailwind CSS v4, file-based routing (generouted) |
| Backend | Hono on Cloudflare Workers, built on the [DeepSpace SDK](https://docs.deep.space) |
| Real-time state | Cloudflare Durable Objects (SQLite-backed) over WebSockets |
| Auth | DeepSpace auth (Google / GitHub sign-in), JWT-verified on every socket and action |
| AI | `openai/chat-completion` with `gpt-4o-mini` via the DeepSpace integration proxy |
| Enrichment | `wikipedia/get-page-summary`, `exa/search` |

```
Browser (React)                         Cloudflare Worker (Hono)
┌──────────────────────────┐            ┌───────────────────────────────────────────┐
│ /home   trips dashboard  │──WS───────▶│ app:<APP_ID>        RecordRoom DO         │
│                          │            │   users · trip_links · generation_usage   │
│ /trips/:owner/:tripId    │──WS───────▶│ trip:<owner>:<tripId>  RecordRoom DO      │
│   live planner           │            │   trips · itinerary_items · item_votes    │
│                          │            │   users (per-trip roles)                  │
│                          │──WS───────▶│ PresenceRoom DO (who's here, which day)   │
│                          │──POST─────▶│ /api/actions/* ──▶ gpt-4o-mini, Wikipedia │
└──────────────────────────┘            └───────────────────────────────────────────┘
```

**Per-trip Durable Objects.** Each trip lives in its own Durable Object named `trip:<ownerUserId>:<tripId>` (see `src/trip-room.ts`). Because the owner's id is part of the name, the worker pins that user as the room's admin without any lookup — nobody can mint a room that makes them admin of someone else's trip. The room holds the trip, its stops, votes and its own roster, and broadcasts every accepted write to all connected clients.

**Role-based access.** Permissions are declared per collection in `src/schemas/trip-schemas.ts` and enforced inside the Durable Object before any data is sent or written:

| Role | Who | Can |
| --- | --- | --- |
| Owner (admin) | Trip creator, pinned by the room name | Everything, including promoting collaborators |
| Editor (`member`) | Promoted by an admin | Edit the trip, add / reorder / remove stops, generate |
| Viewer | Default for anyone opening the link | Read the trip and upvote stops |

Trip-room WebSockets require a verified JWT; signed-out sockets are refused.

**Server actions.** `src/actions/index.ts` runs AI generation and lookups. Each action verifies the caller's membership in the named trip room, then writes **as the caller**, so the room's own RBAC still decides what's allowed (a viewer cannot regenerate the plan). A per-user daily limit is counted in the app room.

## Project structure

```
src/
├── actions/index.ts         Server actions: generateItinerary (single gpt-4o-mini call),
│                            enrichStop (Wikipedia → Exa), per-user daily limits
├── trip-room.ts             Trip room naming: trip:<owner>:<tripId>, parsing, URLs
├── components/trip/         Planner UI
│   ├── TripPlanner.tsx      Trip details, budget, metrics, generation
│   ├── DayPlan.tsx          Day tabs and the day timeline of stops
│   ├── Collaborators.tsx    Presence avatars, roster and role management
│   ├── TripRoom.tsx         Mounts a trip's Durable Object room; seeds new rooms
│   └── SignInPanel.tsx      Google / GitHub sign-in
├── lib/
│   ├── trip-model.ts        Shared domain logic: types, pacing, budget totals,
│   │                        AI prompt, response parsing, meal cadence, fallbacks
│   ├── trip-model.test.ts   Unit tests for the above
│   └── sample-trip.ts       The seeded five-day Tokyo trip
├── schemas/trip-schemas.ts  Collections and per-role permissions
├── server/                  WebSocket routing (trip-room guard), trip-room helpers
├── pages/                   Routes: / (static landing), /home, /trips/:ownerId/:tripId
└── integrations.ts          Integration billing (billed to the signed-in user)
worker.ts                    Worker entry: routes and Durable Object classes
```

## Local development

**Prerequisites:** Node.js 22.15+ / 24 / 26, npm 11.6+, and a [DeepSpace](https://deep.space) account.

```bash
npm install                       # install dependencies
npx deepspace auth login          # sign in to DeepSpace (browser OAuth)
npx deepspace dev start           # local dev server at http://localhost:5173
npx deepspace test run            # Playwright smoke / API / multi-user tests
npx deepspace deploy              # deploy to https://<app-name>.app.space
```

Other useful scripts:

```bash
npm run test:unit                 # Vitest unit tests (src/lib/trip-model.test.ts)
npm run type-check                # tsc --noEmit
npm run build                     # production build
```

No API keys are needed: OpenAI, Wikipedia and Exa calls go through the DeepSpace integration proxy and are billed to the signed-in user's DeepSpace credits. App secrets, if you add any, belong in `npx deepspace secrets`, never in source.

## License

Released under the [MIT License](LICENSE). © 2026 Jivitesh.
