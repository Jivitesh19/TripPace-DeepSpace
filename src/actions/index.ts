/**
 * TripPace server actions — every paid integration call goes through here so
 * each one is (1) billed to the caller (src/integrations.ts: billing 'user'),
 * (2) capped per user per day, and (3) authorized against the trip room the
 * caller names before anything is written.
 *
 *   generateItinerary  openai/chat-completion (gpt-4o-mini), one request per
 *                      day in parallel → inserts straight into itinerary_items
 *   enrichStop         wikipedia/get-page-summary, falling back to exa/search
 *
 * Writes to the plan run AS the caller in the trip room (`openTripRoom`), so
 * the room's RBAC is the authority: viewers cannot regenerate or edit stops.
 */

import type { ActionHandler, ActionResult, ActionTools } from 'deepspace/worker'
import type { Env } from '../../worker'
import {
  budgetFor,
  completionText,
  MAX_STOPS_PER_DAY,
  MIN_STOPS_PER_DAY,
  parseTripStops,
  tripPrompt,
  withFallbackStops,
  type BudgetTier,
  type ItineraryItem,
  type Trip,
} from '../lib/trip-model'
import { canEdit, loadTrip, openTripRoom, writeTripFields } from '../server/trip-rooms'
import { BUDGET_TIERS } from '../schemas/trip-schemas'

// ---------------------------------------------------------------------------
// Per-user daily rate limit
// ---------------------------------------------------------------------------

export const DAILY_LIMITS = {
  generate: 12,
  enrich: 60,
} as const

type LimitKind = keyof typeof DAILY_LIMITS

/**
 * Count one call against the caller's daily allowance, or refuse. The
 * counter row lives in the app room and only server actions can write it.
 */
async function takeDailyAllowance(
  tools: ActionTools,
  userId: string,
  kind: LimitKind,
  cost = 1,
): Promise<{ ok: true; remaining: number } | { ok: false; error: string }> {
  const day = new Date().toISOString().slice(0, 10)
  const recordId = `${kind}-${day}-${userId}`
  const existing = await tools.get<{ count?: number }>('generation_usage', recordId)
  const used = existing.success ? Number(existing.data.record.data.count ?? 0) : 0
  const limit = DAILY_LIMITS[kind]
  if (used + cost > limit) {
    return {
      ok: false,
      error: `Daily limit reached (${limit} ${kind} calls per day). It resets at midnight UTC.`,
    }
  }
  await tools.create('generation_usage', { userId, day, kind, count: used + cost }, recordId)
  return { ok: true, remaining: limit - used - cost }
}

function fail(error: string): ActionResult<never> {
  return { success: false, error }
}

// ---------------------------------------------------------------------------
// generateItinerary
// ---------------------------------------------------------------------------

/**
 * One gpt-4o-mini call plans every target day together, so the model sees the
 * whole trip and can keep venues and activities from repeating across days.
 * Unusable JSON gets one cooler retry; any day still short of the minimum is
 * topped up with labelled placeholder stops.
 */
async function generateTrip(
  tools: ActionTools,
  opts: { destination: string; days: number; targetDays: number[]; tier: BudgetTier; notes: string; alreadyPlanned: string[] },
): Promise<
  | { ok: true; byDay: Map<number, ItineraryItem[]>; fallbackDays: number[] }
  | { ok: false; error: string }
> {
  const ask = (temperature: number) =>
    tools.integration<unknown>('openai/chat-completion', {
      model: 'gpt-4o-mini',
      temperature,
      // ~45 tokens per compact stop, up to MAX_STOPS_PER_DAY per day, plus slack.
      max_tokens: Math.min(4000, 300 + opts.targetDays.length * MAX_STOPS_PER_DAY * 60),
      messages: [
        {
          role: 'system',
          content:
            'You are TripPace, a precise travel planner. You plan whole trips as one cohesive itinerary, answer with compact JSON only, and use real, specific venue names.',
        },
        { role: 'user', content: tripPrompt(opts) },
      ],
    })

  const count = (m: Map<number, ItineraryItem[]>) => [...m.values()].reduce((n, l) => n + l.length, 0)
  const short = (m: Map<number, ItineraryItem[]>) => opts.targetDays.some((d) => (m.get(d)?.length ?? 0) < MIN_STOPS_PER_DAY)

  const first = await ask(0.4)
  // The provider itself failed (credits, outage): report it, don't invent a trip.
  if (!first.success) return { ok: false, error: first.error }
  let byDay = parseTripStops(completionText(first.data), opts.targetDays)

  // Malformed or truncated JSON: one cooler retry; keep whichever parsed more.
  if (short(byDay)) {
    const retry = await ask(0.2)
    if (retry.success) {
      const again = parseTripStops(completionText(retry.data), opts.targetDays)
      if (count(again) > count(byDay)) byDay = again
    }
  }

  const fallbackDays: number[] = []
  for (const day of opts.targetDays) {
    const stops = byDay.get(day) ?? []
    if (stops.length < MIN_STOPS_PER_DAY) fallbackDays.push(day)
    byDay.set(day, withFallbackStops(stops, day, opts.destination))
  }
  return { ok: true, byDay, fallbackDays }
}

interface GenerateParams {
  roomId?: string
  destination?: string
  days?: number
  budgetTier?: string
  notes?: string
  /** Regenerate only this day (1-based); omitted = the whole trip. */
  day?: number
}

const generateItinerary: ActionHandler<Env> = async ({ userId, params, tools, env }) => {
  const started = Date.now()
  const p = params as GenerateParams
  const opened = await openTripRoom(env, userId, p.roomId)
  if (!opened.ok) return fail(opened.error)
  const room = opened.room
  if (!canEdit(room.role)) return fail('Only trip editors can generate an itinerary. Ask an admin for edit access.')

  const { trip, items } = await loadTrip<Trip, ItineraryItem>(room)
  if (!trip) return fail('Trip not found in this room')

  const destination = String(p.destination ?? trip.data.destination ?? '').trim().slice(0, 120)
  if (!destination) return fail('Pick a destination first')
  const days = Math.max(1, Math.min(7, Math.round(Number(p.days ?? trip.data.days) || 1)))
  const tier = (BUDGET_TIERS as readonly string[]).includes(String(p.budgetTier))
    ? (p.budgetTier as Trip['budgetTier'] & string)
    : (trip.data.budgetTier ?? 'balanced')
  // `notes` is the "Must-visit spots & notes" textarea (TripPlanner sends
  // notes.value). Same 2000-char limit as the textarea and the trips schema,
  // so nothing the traveller typed is silently cut before the prompt.
  const notes = String(p.notes ?? trip.data.notes ?? '').trim().slice(0, 2000)
  const onlyDay = p.day ? Math.max(1, Math.min(days, Math.round(Number(p.day)))) : null
  const targetDays = onlyDay ? [onlyDay] : Array.from({ length: days }, (_, i) => i + 1)

  const allowance = await takeDailyAllowance(tools, userId, 'generate')
  if (!allowance.ok) return fail(allowance.error)

  // Regenerating one day: every other day's stops go in as "already planned —
  // do not repeat". A full regeneration replaces everything, so nothing is kept.
  const kept = items.filter((i) => !targetDays.includes(i.data.day) && i.data.day <= days)
  const alreadyPlanned = kept.map((i) => i.data.name)

  const result = await generateTrip(tools, { destination, days, targetDays, tier, notes, alreadyPlanned })
  if (!result.ok) return fail(result.error)

  // Replace the generated days (and anything beyond the trip's length).
  const replaceDays = new Set(targetDays)
  const toDelete = items.filter((i) => replaceDays.has(i.data.day) || i.data.day > days)
  const toCreate = targetDays.flatMap((d) => result.byDay.get(d) ?? [])

  const [deletes, creates, tripUpdate] = await Promise.all([
    Promise.all(toDelete.map((i) => room.asUser('records.delete', { collection: 'itinerary_items', recordId: i.recordId }))),
    Promise.all(
      toCreate.map((s) =>
        room.asUser('records.create', { collection: 'itinerary_items', data: { ...s, source: 'ai' } }),
      ),
    ),
    room.asUser('records.update', {
      collection: 'trips',
      recordId: 'trip',
      data: {
        destination,
        days,
        budgetTier: tier,
        notes,
        ...(trip.data.budgetTier !== tier ? { dailyBudget: budgetFor(tier).perDay } : {}),
        ...(destination !== trip.data.destination ? { summary: '', summaryUrl: '' } : {}),
        isSample: false,
      },
    }),
  ])

  const refused = [...deletes, ...creates, tripUpdate].find((r) => !r.success)
  if (refused) return fail(refused.error ?? 'A write was refused by the trip room')

  return {
    success: true,
    data: {
      created: toCreate.length,
      replacedDays: [...replaceDays],
      elapsedMs: Date.now() - started,
      remainingToday: allowance.remaining,
      fallbackDays: result.fallbackDays,
    },
  }
}

// ---------------------------------------------------------------------------
// enrichStop
// ---------------------------------------------------------------------------

interface WikiSummary {
  title?: string
  extract?: string
  url?: string
  description?: string
}

async function lookupSummary(
  tools: ActionTools,
  name: string,
  destination: string,
): Promise<{ summary: string; url: string; source: 'wikipedia' | 'exa' } | null> {
  const wiki = await tools.integration<WikiSummary>('wikipedia/get-page-summary', { title: name })
  const extract = wiki.success ? wiki.data?.extract?.trim() : ''
  if (wiki.success && extract && !/may refer to/i.test(extract)) {
    return {
      summary: extract.slice(0, 1200),
      url: wiki.data?.url ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(name)}`,
      source: 'wikipedia',
    }
  }
  const exa = await tools.integration<{ results?: Array<{ title: string; url: string; text?: unknown }> }>(
    'exa/search',
    {
      query: `${name}, ${destination} — visitor guide`,
      numResults: 1,
      contents: { text: { maxCharacters: 600 } },
    },
  )
  const top = exa.success ? exa.data?.results?.[0] : undefined
  if (!top) return null
  const text = typeof top.text === 'string' ? top.text.replace(/\s+/g, ' ').trim() : top.title
  return { summary: text.slice(0, 600), url: top.url, source: 'exa' }
}

const enrichStop: ActionHandler<Env> = async ({ userId, params, tools, env }) => {
  const opened = await openTripRoom(env, userId, params.roomId)
  if (!opened.ok) return fail(opened.error)
  const room = opened.room
  const { trip } = await loadTrip<Trip, ItineraryItem>(room)
  if (!trip) return fail('Trip not found in this room')

  const itemId = typeof params.itemId === 'string' ? params.itemId : null

  // Destination summary (no itemId): shared derived field, any collaborator.
  if (!itemId) {
    const allowance = await takeDailyAllowance(tools, userId, 'enrich')
    if (!allowance.ok) return fail(allowance.error)
    const city = trip.data.destination.split(',')[0].trim()
    const found = await lookupSummary(tools, city, trip.data.destination)
    if (!found) return fail(`No summary found for ${city}`)
    const written = await writeTripFields(env, room.roomId, userId, {
      summary: found.summary,
      summaryUrl: found.url,
    })
    if (!written.success) return fail(written.error ?? 'Could not save the summary')
    return { success: true, data: found }
  }

  if (!canEdit(room.role)) return fail('Only trip editors can enrich stops')
  const item = await room.asUser<{ record: { data: ItineraryItem } }>('records.get', {
    collection: 'itinerary_items',
    recordId: itemId,
  })
  if (!item.success || !item.data) return fail('Stop not found')

  const allowance = await takeDailyAllowance(tools, userId, 'enrich')
  if (!allowance.ok) return fail(allowance.error)
  const found = await lookupSummary(tools, item.data.record.data.name, trip.data.destination)
  if (!found) return fail(`Nothing found for ${item.data.record.data.name}`)
  const written = await room.asUser('records.update', {
    collection: 'itinerary_items',
    recordId: itemId,
    data: { summary: found.summary, summaryUrl: found.url },
  })
  if (!written.success) return fail(written.error ?? 'Could not save the summary')
  return { success: true, data: found }
}

export const actions: Record<string, ActionHandler<Env>> = {
  generateItinerary,
  enrichStop,
}
