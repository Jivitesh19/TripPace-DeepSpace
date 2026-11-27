/**
 * TripPlanner — the TripPace planner, live and multiplayer.
 *
 * Ported layout: trip-details aside (destination, trip length, budget style +
 * daily budget slider, notes, Generate) beside the destination header,
 * pacing / cost metrics, day tabs and the day timeline.
 *
 * Everything reads from and writes to the trip's own room, so two people on
 * the same trip see each other's edits, votes, slider moves and cursors (the
 * day they're on, the stop they're hovering) as they happen.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth, useMutations, usePresenceRoom, useQuery, useUser } from 'deepspace'
import {
  ArrowUpRight,
  CalendarDays,
  Check,
  Compass,
  Footprints,
  Loader2,
  MapPin,
  Sparkles,
  Wallet,
} from 'lucide-react'
import { useToast } from '@/components/ui'
import {
  activeHours,
  BUDGETS,
  budgetFor,
  DAILY_BUDGET_MAX,
  DAILY_BUDGET_MIN,
  paceFor,
  sortItems,
  tripTotals,
  type BudgetTier,
  type ItemVote,
  type ItineraryItem,
  type Trip,
} from '../../lib/trip-model'
import { callAction, coverUrl } from '../../lib/actions-client'
import { SAMPLE_TRIP_ID, tripRoomId, TRIP_RECORD_ID } from '../../trip-room'
import { useTripLinks } from './TripRoom'
import { DayPlan, DayTabs, type PeerView } from './DayPlan'
import { CollaboratorsPanel, PresenceStack } from './Collaborators'

export type TripRole = 'admin' | 'member' | 'viewer'

/**
 * A text field shared through a record: shows live remote value until the
 * local user starts typing, then commits (debounced while typing, and on blur).
 */
function useSharedText(remote: string, commit: (v: string) => void, delay = 500) {
  const [draft, setDraft] = useState(remote)
  const editing = useRef(false)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  useEffect(() => {
    if (!editing.current) setDraft(remote)
  }, [remote])
  useEffect(() => () => clearTimeout(timer.current), [])
  return {
    value: draft,
    onFocus: () => {
      editing.current = true
    },
    onChange: (v: string) => {
      setDraft(v)
      clearTimeout(timer.current)
      timer.current = setTimeout(() => commit(v), delay)
    },
    onBlur: () => {
      editing.current = false
      clearTimeout(timer.current)
      if (draft !== remote) commit(draft)
    },
  }
}

export function TripPlanner({ ownerUserId, tripId }: { ownerUserId: string; tripId: string }) {
  const roomId = tripRoomId(ownerUserId, tripId)
  const { userId } = useAuth()
  const me = userId ?? ''
  const { user } = useUser() // role here is the role in THIS trip room
  const role = ((['admin', 'member', 'viewer'] as const).includes(user?.role as TripRole) ? user?.role : 'viewer') as TripRole
  const canEdit = role === 'admin' || role === 'member'
  const { success, error, warning } = useToast()

  const tripQ = useQuery<Trip>('trips')
  const itemsQ = useQuery<ItineraryItem>('itinerary_items')
  const votesQ = useQuery<ItemVote>('item_votes')
  const tripM = useMutations<Trip>('trips')
  const itemsM = useMutations<ItineraryItem>('itinerary_items')
  const votesM = useMutations<ItemVote>('item_votes')

  const tripRec = tripQ.records.find((r) => r.recordId === TRIP_RECORD_ID)
  const trip = tripRec?.data
  const items = useMemo(() => sortItems(itemsQ.records), [itemsQ.records])
  const writable = canEdit && tripM.ready

  const putTrip = useCallback((patch: Partial<Trip>) => void tripM.put(TRIP_RECORD_ID, patch), [tripM])

  // ---- live presence: who's here, which day, which stop -------------------
  const [day, setDayState] = useState(1)
  const presence = usePresenceRoom(roomId)
  const { updateState } = presence
  const setDay = useCallback(
    (d: number) => {
      setDayState(d)
      updateState({ day: d })
    },
    [updateState],
  )
  useEffect(() => {
    if (presence.connected) updateState({ day, focus: null })
    // re-announce after (re)connect; the room forgets state on disconnect
     
  }, [presence.connected])
  const peers: PeerView[] = useMemo(
    () =>
      presence.peers.map((p) => ({
        userId: p.userId,
        userName: p.userName || 'Traveller',
        day: typeof p.state.day === 'number' ? p.state.day : undefined,
        focus: typeof p.state.focus === 'string' ? p.state.focus : null,
      })),
    [presence.peers],
  )
  const onlineIds = useMemo(() => new Set([me, ...peers.map((p) => p.userId)]), [me, peers])
  const onFocusItem = useCallback((id: string | null) => updateState({ focus: id }), [updateState])

  useEffect(() => {
    if (trip && day > trip.days) setDayState(trip.days)
  }, [trip, day])

  // ---- bookmark this trip in the caller's own list ------------------------
  const { save: saveLink, ready: linksReady } = useTripLinks()
  const linkKey = trip ? `${trip.title}|${trip.destination}|${trip.days}` : ''
  useEffect(() => {
    if (!trip || !linksReady || !me) return
    void saveLink(ownerUserId, tripId, {
      title: trip.title,
      destination: trip.destination,
      days: trip.days,
      isSample: tripId === SAMPLE_TRIP_ID && ownerUserId === me,
      lastOpenedAt: Date.now(),
    })
     
  }, [linkKey, linksReady, me])

  // ---- shared form fields --------------------------------------------------
  const title = useSharedText(trip?.title ?? '', (v) => v.trim() && putTrip({ title: v.trim().slice(0, 120) }))
  const destination = useSharedText(trip?.destination ?? '', (v) => v.trim() && putTrip({ destination: v.trim().slice(0, 120) }))
  const notes = useSharedText(trip?.notes ?? '', (v) => putTrip({ notes: v.slice(0, 2000) }))

  // Daily budget slider: local while dragging, throttled writes so others see it move.
  const [budgetDrag, setBudgetDrag] = useState<number | null>(null)
  const lastBudgetWrite = useRef(0)
  const dailyBudget = budgetDrag ?? trip?.dailyBudget ?? budgetFor(trip?.budgetTier).perDay
  function onBudgetSlide(v: number) {
    setBudgetDrag(v)
    const now = Date.now()
    if (now - lastBudgetWrite.current > 120) {
      lastBudgetWrite.current = now
      putTrip({ dailyBudget: v })
    }
  }
  function onBudgetRelease() {
    if (budgetDrag !== null) putTrip({ dailyBudget: budgetDrag })
    setBudgetDrag(null)
  }

  /** Budget style preset: sets the tier and the slider's target. Stop costs are never touched. */
  function chooseTier(tier: BudgetTier) {
    if (!trip) return
    putTrip({ budgetTier: tier, dailyBudget: budgetFor(tier).perDay })
  }

  // ---- AI generation (server action → itinerary_items) ---------------------
  const [generating, setGenerating] = useState<null | 'all' | number>(null)
  const [lastRun, setLastRun] = useState<{ ms: number; created: number } | null>(null)
  async function generate(onlyDay?: number) {
    if (!trip) return
    destination.onBlur()
    notes.onBlur()
    setGenerating(onlyDay ?? 'all')
    const t0 = performance.now()
    const r = await callAction<{ created: number; elapsedMs: number; fallbackDays: number[]; remainingToday: number }>(
      'generateItinerary',
      { roomId, destination: destination.value, days: trip.days, budgetTier: trip.budgetTier, notes: notes.value, day: onlyDay },
    )
    setGenerating(null)
    if (!r.success) {
      error('Generation failed', r.error)
      return
    }
    const ms = Math.round(performance.now() - t0)
    setLastRun({ ms, created: r.data.created })
    if (!onlyDay) setDay(1)
    if (r.data.fallbackDays.length) warning('Some days got placeholder stops', `Day ${r.data.fallbackDays.join(', ')} came back incomplete — regenerate ${r.data.fallbackDays.length > 1 ? 'those days' : 'that day'} for specific venues.`)
    else success(`${r.data.created} stops in ${(ms / 1000).toFixed(1)}s`, `${r.data.remainingToday} generations left today`)
  }

  // ---- enrichment (Wikipedia / Exa) ----------------------------------------
  const [enrichingId, setEnrichingId] = useState<string | null>(null)
  async function enrich(itemId?: string) {
    setEnrichingId(itemId ?? 'trip')
    const r = await callAction('enrichStop', { roomId, itemId })
    setEnrichingId(null)
    if (!r.success) warning('No guide found', r.error)
  }
  const summaryAsked = useRef<string | null>(null)
  useEffect(() => {
    if (!trip || trip.summary || !canEdit || summaryAsked.current === trip.destination) return
    summaryAsked.current = trip.destination
    void enrich()
     
  }, [trip?.summary, trip?.destination, canEdit])

  // ---- render ---------------------------------------------------------------
  if (tripQ.status === 'loading' || (tripQ.status === 'ready' && !trip && itemsQ.status === 'loading')) {
    return <div aria-busy="true" className="page-width py-9"><div className="h-[210px] animate-pulse rounded-lg bg-card" /></div>
  }
  if (tripQ.status === 'error' || !trip) {
    return (
      <div className="page-width py-16 text-center">
        <p className="text-muted-foreground">{tripQ.error ?? "This trip doesn't exist (or hasn't been created yet)."}</p>
        <Link to="/home" className="mt-4 inline-block text-primary">Back to your trips</Link>
      </div>
    )
  }

  const visibleItems = items.filter((i) => i.data.day <= trip.days)
  const hiddenCount = items.length - visibleItems.length
  const dayItems = visibleItems.filter((i) => i.data.day === day).map((i) => i.data)
  const hours = activeHours(dayItems)
  const pace = paceFor(hours)
  // Sum of the visible stops' costs; the slider (dailyBudget) only sets the target.
  const totals = tripTotals(trip.days, dailyBudget, visibleItems.map((i) => i.data))
  const overBudget = totals.total > totals.budget
  const tier = budgetFor(trip.budgetTier)

  return (
    <div className="min-h-full bg-background text-foreground">
      <main id="planner" className="page-width py-9">
        <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
          <div className="min-w-0">
            <p className="eyebrow mb-2">
              <Link to="/home" className="hover:text-foreground">Your trips</Link> / {role === 'admin' ? 'You own this trip' : role === 'member' ? 'You can edit' : 'View only'}
            </p>
            <input
              className="w-full bg-transparent font-display text-3xl font-medium outline-none focus:underline disabled:cursor-default sm:text-4xl"
              value={title.value}
              onFocus={title.onFocus}
              onChange={(e) => title.onChange(e.target.value)}
              onBlur={title.onBlur}
              disabled={!writable}
              aria-label="Trip name"
              maxLength={120}
            />
          </div>
          <div className="flex items-center gap-5">
            <PresenceStack peers={peers} connected={presence.connected} />
            <span className="hidden items-center gap-2 text-sm text-muted-foreground sm:flex">
              <CalendarDays className="h-4 w-4" /> {trip.days}-day itinerary <span className="mx-1 text-border">/</span>
              <span className="text-foreground">{tier.label}</span>
            </span>
          </div>
        </div>

        <div className="grid items-start gap-8 lg:grid-cols-[320px_minmax(0,1fr)] xl:gap-12">
          {/* ---------------- Trip details (ported aside) ---------------- */}
          <aside className="space-y-6 lg:sticky lg:top-6">
            <div className="flex items-center gap-2 border-b border-border pb-4">
              <Compass className="h-4 w-4 text-primary" />
              <h2 className="text-base font-semibold">Trip details</h2>
              <span className="ml-auto font-mono text-xs text-muted-foreground">01</span>
            </div>

            <Field label="Destination" htmlFor="destination">
              <div className="relative">
                <MapPin className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground" />
                <input id="destination" className="form-input with-icon" value={destination.value} onFocus={destination.onFocus} onChange={(e) => destination.onChange(e.target.value)} onBlur={destination.onBlur} disabled={!writable} maxLength={120} placeholder="e.g., Kyoto, Japan" />
              </div>
            </Field>

            <Field label="Trip length">
              <div className="mb-3 flex items-baseline justify-between">
                <span className="font-display text-2xl">
                  {trip.days} <span className="text-sm text-muted-foreground">day{trip.days > 1 && 's'}</span>
                </span>
                <span className="text-xs text-muted-foreground">Up to 1 week</span>
              </div>
              <input type="range" className="range" min={1} max={7} step={1} value={trip.days} onChange={(e) => putTrip({ days: Number(e.target.value) })} disabled={!writable} aria-label="Trip length in days" />
              <div className="mt-1 flex justify-between font-mono text-xs text-muted-foreground">
                <span>1 day</span>
                <span>7 days</span>
              </div>
              {hiddenCount > 0 && <p className="mt-2 text-xs text-muted-foreground">{hiddenCount} stop(s) on later days are hidden until you lengthen the trip or regenerate.</p>}
            </Field>

            <Field label="Start date" htmlFor="startDate">
              <input id="startDate" type="date" className="form-input" value={trip.startDate ?? ''} onChange={(e) => putTrip({ startDate: e.target.value })} disabled={!writable} />
            </Field>

            <Field label="Budget style">
              <div className="space-y-2" role="group" aria-label="Budget style">
                {BUDGETS.map((b) => (
                  <button key={b.id} type="button" onClick={() => chooseTier(b.id)} aria-pressed={trip.budgetTier === b.id} disabled={!writable} className={`budget-option ${trip.budgetTier === b.id ? 'budget-selected' : ''}`}>
                    <span className="budget-symbol">{b.sym}</span>
                    <span className="min-w-0 flex-1">
                      <span className="flex items-baseline justify-between gap-2">
                        <span className="font-semibold">{b.label}</span>
                        <span className="text-xs text-muted-foreground">~${b.perDay}{b.id === 'splurge' && '+'}/day</span>
                      </span>
                      <span className="mt-1 block text-xs font-normal text-muted-foreground">{b.desc}</span>
                    </span>
                    <span className="budget-check">{trip.budgetTier === b.id && <Check className="h-3 w-3" />}</span>
                  </button>
                ))}
              </div>
              <div className="mt-4">
                <div className="mb-1 flex items-baseline justify-between text-sm">
                  <span className="text-muted-foreground">Daily budget</span>
                  <span className="font-display text-xl tabular-nums">${dailyBudget}</span>
                </div>
                <input type="range" className="range" min={DAILY_BUDGET_MIN} max={DAILY_BUDGET_MAX} step={5} value={dailyBudget} onChange={(e) => onBudgetSlide(Number(e.target.value))} onPointerUp={onBudgetRelease} onKeyUp={onBudgetRelease} onBlur={onBudgetRelease} disabled={!writable} aria-label="Daily budget in dollars" data-testid="budget-slider" />
              </div>
            </Field>

            <Field label="Must-visit spots & notes" htmlFor="notes">
              <textarea id="notes" rows={3} className="form-input resize-y" value={notes.value} onFocus={notes.onFocus} onChange={(e) => notes.onChange(e.target.value)} onBlur={notes.onBlur} disabled={!writable} placeholder="Museums, local favorites, a great ramen spot…" maxLength={2000} />
            </Field>

            <button type="button" onClick={() => generate()} disabled={!canEdit || generating !== null} className="flex h-12 w-full items-center justify-between rounded-md bg-primary px-4 font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60" data-testid="generate-button">
              <span className="flex items-center gap-2">
                {generating === 'all' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
                {generating === 'all' ? 'Building…' : 'Generate Itinerary'}
              </span>
              <ArrowUpRight className="h-4 w-4" />
            </button>
            <p className="-mt-3 text-xs text-muted-foreground">
              {!canEdit
                ? 'Viewers can browse and upvote; ask an admin for edit access.'
                : lastRun
                  ? `Last run: ${lastRun.created} stops in ${(lastRun.ms / 1000).toFixed(1)}s`
                  : 'gpt-4o-mini plans the whole trip in one request'}
            </p>

            <CollaboratorsPanel me={me} myRole={role} ownerUserId={ownerUserId} onlineIds={onlineIds} />
          </aside>

          {/* ---------------- Itinerary ---------------- */}
          <section className="min-w-0 space-y-6" aria-label="Your itinerary" aria-busy={generating !== null}>
            <div className="destination-cover">
              <img key={trip.destination} src={coverUrl(trip.destination)} alt="" onError={(e) => (e.currentTarget.style.display = 'none')} />
              <div className="cover-content">
                <span className="cover-eyebrow">
                  <MapPin className="h-3.5 w-3.5" /> YOUR DESTINATION
                </span>
                <h2 className="font-display text-3xl font-medium sm:text-4xl">{trip.destination || 'Your next destination'}</h2>
                <span className="mt-2 flex flex-wrap items-center gap-2 text-sm">
                  <CalendarDays className="h-4 w-4" /> {trip.days} day{trip.days > 1 && 's'} <span className="cover-dot" /> {visibleItems.length} experiences
                </span>
                {trip.summary && (
                  <p className="mt-3 line-clamp-2 max-w-xl text-xs opacity-80">
                    {trip.summary}{' '}
                    {trip.summaryUrl && (
                      <a href={trip.summaryUrl} target="_blank" rel="noreferrer" className="underline">
                        Wikipedia
                      </a>
                    )}
                  </p>
                )}
              </div>
              <span className="cover-stamp">
                <Compass className="h-6 w-6" />
              </span>
            </div>

            <div className="metrics-grid">
              <div className="metric-block">
                <div className="eyebrow flex items-center gap-2">
                  <Footprints className="h-4 w-4" /> Day {day} pacing
                </div>
                <div className="mt-3 flex flex-wrap items-baseline gap-2">
                  <span className="font-display text-3xl tabular-nums">{hours.toFixed(1)}</span>
                  <span className="text-sm text-muted-foreground">hours active</span>
                  <span className={`pace-tag ${pace.cls}`}>{pace.label}</span>
                </div>
                <div className="mt-4 flex gap-1.5" aria-label={`${hours.toFixed(1)} hours active`}>
                  {Array.from({ length: 20 }, (_, i) => (
                    <span key={i} className={`h-1.5 flex-1 rounded-sm ${i < Math.min(20, hours * 2) ? pace.bar : 'bg-muted'}`} />
                  ))}
                </div>
              </div>
              <div className="metric-block">
                <div className="eyebrow flex items-center gap-2">
                  <Wallet className="h-4 w-4" /> Estimated trip cost
                </div>
                <div className="mt-3 flex flex-wrap items-baseline gap-2">
                  <span className={`font-display text-3xl tabular-nums ${overBudget ? 'over-budget' : ''}`}>${totals.total}</span>
                  <span className="text-sm text-muted-foreground">/ ${totals.budget} budget</span>
                  <span className="ml-auto text-sm text-primary">
                    ${totals.avg}
                    <span className="text-xs text-muted-foreground"> / day</span>
                  </span>
                </div>
                <div className="mt-3 h-1.5 overflow-hidden rounded-sm bg-muted">
                  <div className={`h-full ${overBudget ? 'bg-warning' : 'bg-primary'}`} style={{ width: `${Math.min(100, (totals.total / Math.max(1, totals.budget)) * 100)}%` }} />
                </div>
                <p className="mt-2 text-xs text-muted-foreground">
                  {overBudget ? `Over by $${-totals.remaining} — pick a cheaper budget style or trim paid stops.` : `$${totals.remaining} left of your $${dailyBudget}/day target`}
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
              <h2 className="font-display text-xl font-semibold">The daily plan</h2>
              <div className="flex items-center gap-3 text-xs text-muted-foreground">
                {canEdit && (
                  <button type="button" onClick={() => generate(day)} disabled={generating !== null} className="flex items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 hover:bg-accent disabled:opacity-50">
                    {generating === day ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />} Regenerate day {day}
                  </button>
                )}
              </div>
            </div>

            <DayTabs trip={trip} day={day} setDay={setDay} peers={peers} />

            <DayPlan
              trip={trip}
              day={day}
              items={visibleItems}
              votes={votesQ.records}
              me={me}
              canEdit={canEdit}
              itemsM={itemsM}
              votesM={votesM}
              peers={peers}
              onFocusItem={onFocusItem}
              onEnrich={(id) => void enrich(id)}
              enrichingId={enrichingId}
            />

            <div className="flex items-center justify-center gap-2 border-t border-border py-5 text-xs text-muted-foreground">
              <Compass className="h-4 w-4 text-primary" /> A good trip leaves room to wander.
            </div>
          </section>
        </div>
      </main>
    </div>
  )
}

function Field({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-2.5 block text-sm font-medium">
        {label}
      </label>
      {children}
    </div>
  )
}

