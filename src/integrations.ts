/**
 * Integration Billing Config
 *
 * Configure who pays for each integration's API calls.
 *
 * - 'developer': The app owner pays (default).
 * - 'user': The calling user pays.
 *
 * Every integration requires a signed-in caller. Set `anonymous: true` on a
 * 'developer' integration to let signed-out visitors call it too — the owner
 * then pays for anyone who can reach the app.
 *
 * Integrations not listed here default to 'developer' with sign-in required.
 *
 * IMPORTANT: any integration backed by per-user connected accounts (Google,
 * Composio) must be 'user' — the api-worker resolves the account from the
 * JWT subject. With 'developer' the app owner's JWT is forwarded, so every
 * signed-in user connects and acts on the app owner's account. Server code
 * that acts for a user in the background (e.g. a cron job) uses
 * `callComposio(env, ..., { asUser })` from 'deepspace/worker' instead.
 *
 * TripPace: every paid call is billed to the signed-in person who triggers
 * it, and the server actions in src/actions/index.ts add a per-user daily cap
 * on top (the platform does not rate-limit these endpoints itself).
 *   - openai/chat-completion       itinerary generation (gpt-4o-mini, JSON)
 *   - wikipedia/get-page-summary   destination + stop enrichment
 *   - exa/search                   fallback enrichment when Wikipedia has no page
 */

export const integrations: Record<
  string,
  { billing: 'developer' | 'user'; anonymous?: boolean }
> = {
  google: { billing: 'user' },
  composio: { billing: 'user' },
  openai: { billing: 'user' },
  wikipedia: { billing: 'user' },
  exa: { billing: 'user' },
}
