/**
 * TripPace domain model — shared by the browser and the server actions so
 * pacing and budgets read the same everywhere.
 * Pure functions only: no DOM, no SDK imports (it runs in the worker too).
 */

import { BUDGET_TIERS, CATEGORIES, SLOTS } from '../schemas/trip-schemas'

export type Category = (typeof CATEGORIES)[number]
export type Slot = (typeof SLOTS)[number]
export type BudgetTier = (typeof BUDGET_TIERS)[number]

export interface Trip {
  title: string
  destination: string
  days: number
  startDate?: string
  budgetTier?: BudgetTier
  dailyBudget?: number
  notes?: string
  summary?: string
  summaryUrl?: string
  isSample?: boolean
}

export interface ItineraryItem {
  day: number
  slot: Slot
  position: number
  time: string
  name: string
  category: Category
  cost: number
  duration: number
  tip: string
  indoor?: boolean
  summary?: string
  summaryUrl?: string
  source?: 'sample' | 'ai' | 'manual'
}

export interface ItemVote {
  itemId: string
  userId: string
}

export interface TripLink {
  userId: string
  roomId: string
  ownerUserId: string
  tripId: string
  title: string
  destination: string
  days: number
  isSample?: boolean
  lastOpenedAt?: number
}

export const BUDGETS: {
  id: BudgetTier
  sym: string
  label: string
  desc: string
  perDay: number
  overhead: number
}[] = [
  { id: 'budget', sym: '$', label: 'Budget', desc: 'Free sights & quick bites', perDay: 40, overhead: 15 },
  { id: 'balanced', sym: '$$', label: 'Balanced', desc: 'Casual dining & paid exhibits', perDay: 95, overhead: 35 },
  { id: 'splurge', sym: '$$$', label: 'Premium', desc: 'Sit-down dining & tours', perDay: 200, overhead: 75 },
]

export const DAILY_BUDGET_MIN = 20
export const DAILY_BUDGET_MAX = 400

export function budgetFor(tier: BudgetTier | undefined) {
  return BUDGETS.find((b) => b.id === tier) ?? BUDGETS[1]
}

/** The tier a daily budget falls in — the slider and the tier buttons stay in step. */
export function tierForDailyBudget(amount: number): BudgetTier {
  if (amount < 65) return 'budget'
  if (amount < 150) return 'balanced'
  return 'splurge'
}

export const SLOT_ORDER: Record<Slot, number> = { Morning: 0, Afternoon: 1, Evening: 2 }

export function sortItems<T extends { data: ItineraryItem }>(items: T[]): T[] {
  return [...items].sort(
    (a, b) =>
      a.data.day - b.data.day ||
      SLOT_ORDER[a.data.slot] - SLOT_ORDER[b.data.slot] ||
      (a.data.position ?? 0) - (b.data.position ?? 0) ||
      minutesOf(a.data.time) - minutesOf(b.data.time),
  )
}

/** "9:30 AM" → minutes after midnight (unknown times sort last). */
export function minutesOf(time: string | undefined): number {
  const m = /^(\d{1,2}):(\d{2})\s*([AP]M)?$/i.exec((time ?? '').trim())
  if (!m) return 24 * 60
  let h = Number(m[1]) % 12
  if (m[3]?.toUpperCase() === 'PM') h += 12
  if (!m[3] && Number(m[1]) >= 12) h = Number(m[1])
  return h * 60 + Number(m[2])
}

export interface Pace {
  label: string
  cls: 'pace-relaxed' | 'pace-balanced' | 'pace-packed'
  bar: string
}

export function paceFor(activeHours: number): Pace {
  if (activeHours < 4.5) return { label: 'Relaxed Pace', cls: 'pace-relaxed', bar: 'bg-primary' }
  if (activeHours <= 7.5) return { label: 'Balanced Pace', cls: 'pace-balanced', bar: 'bg-info' }
  return { label: 'Packed Day - High Fatigue', cls: 'pace-packed', bar: 'bg-warning' }
}

export function activeHours(items: ItineraryItem[]): number {
  return Math.min(24, Math.max(0, items.reduce((s, i) => s + (i.duration || 0), 0) / 60))
}

/** Sum of the stops' own `cost` fields — nothing added, nothing scaled. */
export function sumCosts(items: ItineraryItem[]): number {
  return items.reduce((s, i) => s + Math.round(Number(i.cost) || 0), 0)
}

/**
 * Estimated trip cost vs. the target budget. `total` depends only on the
 * itinerary items; `dailyBudget` only moves the target it is compared with.
 */
export function tripTotals(days: number, dailyBudget: number, items: ItineraryItem[]) {
  const total = sumCosts(items)
  const budget = Math.round(dailyBudget) * days
  return { total, avg: days ? Math.round(total / days) : 0, budget, remaining: budget - total }
}

/** The calendar date (YYYY-MM-DD) of trip day `day` (1-based). */
export function dateForDay(startDate: string | undefined, day: number): string | null {
  if (!startDate || !/^\d{4}-\d{2}-\d{2}$/.test(startDate)) return null
  const d = new Date(`${startDate}T00:00:00Z`)
  d.setUTCDate(d.getUTCDate() + day - 1)
  return d.toISOString().slice(0, 10)
}

export function todayIso(): string {
  return new Date().toISOString().slice(0, 10)
}

// ---------------------------------------------------------------------------
// AI output → itinerary items
// ---------------------------------------------------------------------------

/** Compact tuple the model returns per stop, to keep generation fast. */
export type StopTuple = [string, string, string, string, number, number, string, number?]

const CAT_SET = new Set<string>(CATEGORIES)
const SLOT_SET = new Set<string>(SLOTS)

export function normalizeStop(raw: unknown, day: number, position: number): ItineraryItem | null {
  let slot: unknown, time: unknown, name: unknown, category: unknown, cost: unknown
  let duration: unknown, tip: unknown, indoor: unknown
  if (Array.isArray(raw)) {
    ;[slot, time, name, category, cost, duration, tip, indoor] = raw
  } else if (raw && typeof raw === 'object') {
    const r = raw as Record<string, unknown>
    ;({ slot, time, name, category, cost, duration, tip, indoor } = r)
  } else return null
  if (typeof name !== 'string' || !name.trim()) return null
  return {
    day,
    position,
    slot: (SLOT_SET.has(String(slot)) ? slot : 'Morning') as Slot,
    time: typeof time === 'string' && time.length <= 16 ? time : '10:00 AM',
    name: name.trim().slice(0, 160),
    category: (CAT_SET.has(String(category)) ? category : 'Sightseeing') as Category,
    cost: Math.max(0, Math.min(2000, Math.round(Number(cost) || 0))),
    duration: Math.max(15, Math.min(360, Math.round(Number(duration) || 60))),
    tip: typeof tip === 'string' ? tip.slice(0, 400) : '',
    indoor: indoor === 1 || indoor === true,
  }
}

/** Pull the assistant text out of whatever envelope the completion returned. */
export function completionText(data: unknown): string {
  if (typeof data === 'string') return data
  const d = data as Record<string, unknown> | null
  if (!d) return ''
  const choices = d.choices as Array<{ message?: { content?: string }; text?: string }> | undefined
  return (
    choices?.[0]?.message?.content ??
    choices?.[0]?.text ??
    (typeof d.content === 'string' ? d.content : undefined) ??
    (typeof d.text === 'string' ? d.text : undefined) ??
    (typeof d.output_text === 'string' ? d.output_text : undefined) ??
    ''
  )
}

/** Parse model JSON, tolerating code fences and leading prose. */
export function parseJsonLoose(text: string): unknown {
  const cleaned = text.replace(/```(?:json)?/gi, '').trim()
  try {
    return JSON.parse(cleaned)
  } catch {
    const start = cleaned.search(/[[{]/)
    const end = Math.max(cleaned.lastIndexOf(']'), cleaned.lastIndexOf('}'))
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(cleaned.slice(start, end + 1))
      } catch {
        return null
      }
    }
    return null
  }
}

export const MIN_STOPS_PER_DAY = 3
export const MAX_STOPS_PER_DAY = 5

/**
 * Suggested theme per day, offered to the model as a starting point so a
 * multi-day plan moves through different parts of the city instead of
 * circling the same headline sights. The model may adapt them.
 */
export const DAY_FOCUS: string[] = [
  'iconic city landmarks & downtown — the headline sights first-time visitors expect',
  'distinct neighborhoods, local food & markets — where residents eat, shop and hang out',
  'outdoor & scenic spots and cultural museums — parks, gardens, viewpoints, waterfronts, galleries',
  'off-the-beaten-path districts & evening experiences — lesser-known areas, nightlife, night markets, shows',
  'a nearby day trip or a different side of the city — a neighbouring town, island, coast or hills',
  'arts, design, crafts & shopping streets — studios, workshops, independent shops, design districts',
  'slow, local favourites — cafés, bathhouses or spas, small parks, a long lunch, a final sunset',
]

/** The focus for a given trip day (1-based). A one-day trip gets a "best of" mix. */
export function focusForDay(day: number, days: number): string {
  if (days === 1) return 'a best-of day mixing one or two iconic sights with a local neighborhood, food and an evening experience'
  return DAY_FOCUS[(day - 1) % DAY_FOCUS.length]
}

export function tripPrompt(opts: {
  destination: string
  /** Total trip length. */
  days: number
  /** The days to plan in this call: all of 1..days, or just the one being regenerated. */
  targetDays: number[]
  tier: BudgetTier
  /** The traveller's raw notes / preferences, passed through as written. */
  notes?: string
  /** Stop names on days NOT being planned in this call. */
  alreadyPlanned?: string[]
}): string {
  const tierText =
    opts.tier === 'budget'
      ? 'keep costs low or free ($0-$15)'
      : opts.tier === 'balanced'
        ? 'moderate dining & standard admissions ($15-$45)'
        : 'fine dining, exclusive access or premium tours ($50-$150+)'
  const { days, targetDays, destination } = opts
  const notes = opts.notes?.trim()
  const whole = targetDays.length === days
  const dayList = targetDays.map((d) => `Day ${d}`).join(', ')
  const themes = targetDays.map((d) => `Day ${d}: ${focusForDay(d, days).split(' — ')[0]}`).join('; ')
  const multi = days > 1
  return [
    whole
      ? `Plan a cohesive ${days}-day trip to ${destination}, all ${days} day${multi ? 's' : ''} together as one connected itinerary.`
      : `Re-plan only ${dayList} of a ${days}-day trip to ${destination}; the other days are already planned and stay as they are.`,

    // 1. The traveller's own words come first and override everything else.
    notes
      ? [
          'MANDATORY USER REQUIREMENTS (highest priority — they override every suggestion below):',
          `"""${notes}"""`,
          '- Include a concrete, real, named stop for EVERY specific activity, place, food or interest mentioned above. None may be skipped or swapped for something generic.',
          multi
            ? `- If several activities are listed (e.g. "include skiing and sandboarding"), give each its own stop — on different days of the ${days}-day trip — rather than repeating one of them.`
            : '- If several activities are listed, include each as its own stop today.',
          `- Anything requested "every day" or "daily" must appear on every day${whole ? '' : ` being planned (${dayList})`}.`,
          '- Dietary rules (e.g. vegetarian, vegan, halal, gluten-free) apply to EVERY Food stop; pace, budget, accessibility and who-is-travelling needs shape every day.',
          whole
            ? ''
            : '- Requested items already covered by the "already planned" stops below need not be repeated; add any that are still missing.',
        ]
          .filter(Boolean)
          .join('\n')
      : '',

    `Budget: ${opts.tier} — ${tierText}. Costs are realistic USD per person; free parks, landmarks and free museums are 0.`,

    // 2. Daily rhythm: one meal per time block, never two eateries back-to-back.
    'DAILY CADENCE (strict): each time block has AT MOST ONE Food stop (any restaurant, café, bar, bakery, food market or food tour):',
    '- Morning: at most 1 breakfast or café, then non-food sightseeing/activities.',
    '- Afternoon: at most 1 lunch, paired with non-food sightseeing/activities.',
    '- Evening: at most 1 dinner, paired with a non-food activity (a show, viewpoint, walk, night market stroll, etc.).',
    '- Never put two Food stops back-to-back in the same Morning, Afternoon or Evening. Every other stop must be Museum, Sightseeing, Outdoor or Chill.',

    `Give each day its own area or theme and keep each day's stops geographically close. Suggested themes (adapt to ${destination}${notes ? ' and to the user requirements' : ''}): ${themes}.`,
    `Zero duplicates: every venue appears at most once in the whole trip, and no activity is repeated on another day (no second river cruise, second food tour or second sunset viewpoint) — unless the user explicitly asks for it "every day" or "daily", in which case include it on every day. Different restaurants for different meals are fine.`,
    opts.alreadyPlanned?.length
      ? `Already planned — do not repeat: ${opts.alreadyPlanned.slice(0, 40).join('; ')}.`
      : '',
    `Return ${MIN_STOPS_PER_DAY + 1}–${MAX_STOPS_PER_DAY} stops for each of ${dayList}, spread over Morning, Afternoon and Evening, as compact JSON:`,
    `{"s":[[${targetDays[0]},"Morning","9:00 AM","Exact venue name","Museum",0,90,"Short insider tip",1]]}`,
    `Tuple = [day, slot, time, name, category, costUSD, minutes, tip (max 12 words), indoor(1|0)]. day ∈ {${targetDays.join(', ')}}.`,
    'category ∈ Museum|Food|Sightseeing|Outdoor|Chill. Use real, specific venue names.',
    notes
      ? 'Before answering, check: every user requirement has its own named stop, and no time block has more than one Food stop. JSON only, no prose.'
      : 'Before answering, check that no time block has more than one Food stop. JSON only, no prose.',
  ]
    .filter(Boolean)
    .join('\n')
}

/**
 * Backstop for the cadence rule: within each time block keep only the first
 * Food stop and drop later ones — but never take a day below the minimum, so
 * a short day keeps what it has rather than falling back to placeholders.
 */
export function enforceMealCadence(stops: ItineraryItem[]): ItineraryItem[] {
  const out = [...stops]
  const seenFood = new Set<Slot>()
  for (let i = 0; i < out.length; ) {
    const s = out[i]
    if (s.category !== 'Food') {
      i++
      continue
    }
    if (!seenFood.has(s.slot)) {
      seenFood.add(s.slot)
      i++
      continue
    }
    if (out.length <= MIN_STOPS_PER_DAY) break
    out.splice(i, 1)
  }
  return out.map((s, idx) => ({ ...s, position: idx }))
}

/**
 * Read the whole-trip response into stops grouped by day. Each tuple is
 * `[day, slot, time, name, …]` (objects with a `day` field are accepted too).
 * Stops for days outside `targetDays` are ignored. Each day gets the
 * meal-cadence backstop first (so a dropped extra meal frees room for an
 * activity), then is capped at MAX_STOPS_PER_DAY.
 */
export function parseTripStops(text: string, targetDays: number[]): Map<number, ItineraryItem[]> {
  const parsed = parseJsonLoose(text) as { s?: unknown[] } | unknown[] | null
  const raw = Array.isArray(parsed) ? parsed : Array.isArray(parsed?.s) ? parsed.s : []
  const wanted = new Set(targetDays)
  const byDay = new Map<number, ItineraryItem[]>(targetDays.map((d) => [d, []]))
  for (const entry of raw) {
    let day: number
    let rest: unknown
    if (Array.isArray(entry)) {
      day = Math.round(Number(entry[0]))
      rest = entry.slice(1)
    } else if (entry && typeof entry === 'object') {
      day = Math.round(Number((entry as { day?: unknown }).day))
      rest = entry
    } else continue
    // A single-day call may omit/garble the day number; it can only mean that day.
    if (!wanted.has(day) && targetDays.length === 1) day = targetDays[0]
    const list = byDay.get(day)
    if (!list || list.length >= MAX_STOPS_PER_DAY * 2) continue
    const stop = normalizeStop(rest, day, list.length)
    if (stop) list.push(stop)
  }
  for (const [day, list] of byDay) {
    byDay.set(
      day,
      enforceMealCadence(list)
        .slice(0, MAX_STOPS_PER_DAY)
        .map((s, idx) => ({ ...s, position: idx })),
    )
  }
  return byDay
}

const FALLBACK_STOPS: Array<Omit<ItineraryItem, 'day' | 'position' | 'name'> & { label: string }> = [
  { slot: 'Morning', time: '9:30 AM', label: 'Old town walk', category: 'Sightseeing', cost: 0, duration: 90, tip: '', indoor: false },
  { slot: 'Afternoon', time: '12:30 PM', label: 'Local food market lunch', category: 'Food', cost: 15, duration: 60, tip: '', indoor: false },
  { slot: 'Evening', time: '7:00 PM', label: 'Dinner in a lively neighbourhood', category: 'Food', cost: 25, duration: 90, tip: '', indoor: true },
  { slot: 'Morning', time: '10:00 AM', label: 'Main city museum', category: 'Museum', cost: 12, duration: 120, tip: '', indoor: true },
  { slot: 'Afternoon', time: '2:30 PM', label: 'Central park stroll', category: 'Outdoor', cost: 0, duration: 75, tip: '', indoor: false },
  { slot: 'Evening', time: '6:00 PM', label: 'Sunset viewpoint', category: 'Sightseeing', cost: 0, duration: 60, tip: '', indoor: false },
  { slot: 'Morning', time: '9:00 AM', label: 'Neighbourhood café breakfast', category: 'Food', cost: 10, duration: 45, tip: '', indoor: true },
  { slot: 'Afternoon', time: '3:00 PM', label: 'Waterfront or riverside walk', category: 'Outdoor', cost: 0, duration: 75, tip: '', indoor: false },
  { slot: 'Evening', time: '8:30 PM', label: 'Evening market or night stroll', category: 'Chill', cost: 10, duration: 75, tip: '', indoor: false },
]

/**
 * Top a day up to MIN_STOPS_PER_DAY with clearly-labelled generic stops, used
 * only when the model's JSON for that day couldn't be parsed (even on retry).
 * Picks a different trio per day so fallback days don't look identical.
 */
export function withFallbackStops(stops: ItineraryItem[], day: number, destination: string): ItineraryItem[] {
  if (stops.length >= MIN_STOPS_PER_DAY) return stops
  const city = destination.split(',')[0].trim() || destination
  const taken = new Set(stops.map((s) => s.slot))
  const out = [...stops]
  const offset = ((day - 1) * 3) % FALLBACK_STOPS.length
  for (let k = 0; k < FALLBACK_STOPS.length && out.length < MIN_STOPS_PER_DAY; k++) {
    const { label, ...f } = FALLBACK_STOPS[(offset + k) % FALLBACK_STOPS.length]
    if (taken.has(f.slot) && taken.size < 3) continue
    taken.add(f.slot)
    out.push({
      ...f,
      day,
      position: out.length,
      name: `${label}, ${city}`.slice(0, 160),
      tip: 'Placeholder stop — regenerate this day for specific venues.',
    })
  }
  return out
}
