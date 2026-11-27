/**
 * Trips dashboard (/home).
 *
 * Signed out: TripPace sign-in with Google and GitHub.
 * Signed in: the person's trips (their own + ones shared with them), a
 * "new trip" form, and — on first sign-in — the Tokyo sample trip, seeded
 * into a room the person owns so the app works before anyone spends credits.
 */

import { useCallback, useMemo, useState } from 'react'
import { useNavigate, Link } from 'react-router-dom'
import { useAuth } from 'deepspace'
import { ArrowUpRight, CalendarDays, Compass, Loader2, MapPin, Plus, Sparkles, Trash2, Users } from 'lucide-react'
import { useToast } from '@/components/ui'
import { SignInPanel } from '../../components/trip/SignInPanel'
import { SeedTripRoom, TripRoomScope, useTripLinks } from '../../components/trip/TripRoom'
import { sampleItems, sampleTrip } from '../../lib/sample-trip'
import { coverUrl } from '../../lib/actions-client'
import { budgetFor, todayIso, type Trip } from '../../lib/trip-model'
import { newTripId, SAMPLE_TRIP_ID, tripPath } from '../../trip-room'

export default function HomePage() {
  const { isLoaded, isSignedIn } = useAuth()
  if (!isLoaded) return null
  if (!isSignedIn) return <SignInPanel />
  return <TripsDashboard />
}

function TripsDashboard() {
  const { userId } = useAuth()
  const navigate = useNavigate()
  const { error } = useToast()
  const { links, status, ready, save, remove } = useTripLinks()

  const sorted = useMemo(
    () => [...links].sort((a, b) => (b.data.lastOpenedAt ?? 0) - (a.data.lastOpenedAt ?? 0)),
    [links],
  )
  const hasSample = links.some((l) => l.data.isSample)
  const needsSample = status === 'ready' && ready && !hasSample && !!userId

  // Starter content, built once per mount (dates relative to today).
  const sample = useMemo(() => ({ trip: sampleTrip(), items: sampleItems() }), [])
  const onSampleSeeded = useCallback(() => {
    if (!userId) return
    void save(userId, SAMPLE_TRIP_ID, {
      title: sample.trip.title,
      destination: sample.trip.destination,
      days: sample.trip.days,
      isSample: true,
      lastOpenedAt: Date.now(),
    })
  }, [save, userId, sample])

  // New trip
  const [draft, setDraft] = useState({ destination: '', days: 3, startDate: todayIso() })
  const [creating, setCreating] = useState<{ tripId: string; trip: Trip } | null>(null)
  function startCreate(e: React.FormEvent) {
    e.preventDefault()
    const destination = draft.destination.trim()
    if (!destination) return
    const trip: Trip = {
      title: `${destination.split(',')[0]} trip`,
      destination,
      days: draft.days,
      startDate: draft.startDate,
      budgetTier: 'balanced',
      dailyBudget: budgetFor('balanced').perDay,
      notes: '',
    }
    setCreating({ tripId: newTripId(), trip })
  }
  const onCreated = useCallback(() => {
    if (!creating || !userId) return
    void save(userId, creating.tripId, {
      title: creating.trip.title,
      destination: creating.trip.destination,
      days: creating.trip.days,
      lastOpenedAt: Date.now(),
    })
    navigate(tripPath(userId, creating.tripId))
  }, [creating, navigate, save, userId])

  return (
    <div className="page-width py-9">
      {needsSample && userId && (
        <TripRoomScope ownerUserId={userId} tripId={SAMPLE_TRIP_ID}>
          <SeedTripRoom trip={sample.trip} items={sample.items} onDone={onSampleSeeded} onError={(m) => error('Could not set up the sample trip', m)} />
        </TripRoomScope>
      )}
      {creating && userId && (
        <TripRoomScope ownerUserId={userId} tripId={creating.tripId}>
          <SeedTripRoom
            trip={creating.trip}
            onDone={onCreated}
            onError={(m) => {
              setCreating(null)
              error('Could not create the trip', m)
            }}
          />
        </TripRoomScope>
      )}

      <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="eyebrow mb-2">Your trips</p>
          <h1 className="font-display text-3xl font-medium sm:text-4xl">
            Where to next<span className="text-primary">?</span>
          </h1>
        </div>
        <span className="flex items-center gap-2 text-sm text-muted-foreground">
          <Users className="h-4 w-4" /> Share any trip link to plan together, live.
        </span>
      </div>

      <div className="grid items-start gap-8 lg:grid-cols-[320px_minmax(0,1fr)] xl:gap-12">
        <form onSubmit={startCreate} className="space-y-5 lg:sticky lg:top-6">
          <div className="flex items-center gap-2 border-b border-border pb-4">
            <Compass className="h-4 w-4 text-primary" />
            <h2 className="text-base font-semibold">New trip</h2>
          </div>
          <label className="block">
            <span className="mb-2.5 block text-sm font-medium">Destination</span>
            <div className="relative">
              <MapPin className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-muted-foreground" />
              <input
                className="form-input with-icon"
                placeholder="e.g., Lisbon, Portugal"
                value={draft.destination}
                onChange={(e) => setDraft({ ...draft, destination: e.target.value })}
                maxLength={120}
                required
              />
            </div>
          </label>
          <label className="block">
            <span className="mb-2.5 flex items-baseline justify-between text-sm font-medium">
              Trip length <span className="font-display text-xl">{draft.days} <span className="text-xs text-muted-foreground">day{draft.days > 1 && 's'}</span></span>
            </span>
            <input type="range" className="range" min={1} max={7} value={draft.days} onChange={(e) => setDraft({ ...draft, days: Number(e.target.value) })} aria-label="Trip length in days" />
          </label>
          <label className="block">
            <span className="mb-2.5 block text-sm font-medium">Start date</span>
            <input type="date" className="form-input" value={draft.startDate} onChange={(e) => setDraft({ ...draft, startDate: e.target.value })} />
          </label>
          <button type="submit" disabled={!ready || !!creating} className="flex h-12 w-full items-center justify-between rounded-md bg-primary px-4 font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-60">
            <span className="flex items-center gap-2">
              {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
              {creating ? 'Creating…' : 'Create trip'}
            </span>
            <ArrowUpRight className="h-4 w-4" />
          </button>
          <p className="text-xs text-muted-foreground">
            You can generate a full plan with <Sparkles className="inline h-3 w-3" /> AI on the next screen.
          </p>
        </form>

        <section aria-label="Trips" aria-busy={status === 'loading'}>
          {status === 'loading' || (needsSample && sorted.length === 0) ? (
            <div className="grid gap-4 sm:grid-cols-2">
              {[0, 1].map((i) => (
                <div key={i} className="h-[200px] animate-pulse rounded-lg border border-border bg-card" />
              ))}
            </div>
          ) : sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground">No trips yet — create one on the left.</p>
          ) : (
            <div className="grid gap-4 sm:grid-cols-2">
              {sorted.map((l) => (
                <div key={l.recordId} className="group relative">
                  <Link to={tripPath(l.data.ownerUserId, l.data.tripId)} className="trip-card" data-testid="trip-card">
                    <div className="trip-thumb">
                      <img src={coverUrl(l.data.destination ?? '', 640, 240)} alt="" loading="lazy" />
                      {l.data.isSample && <span className="role-chip absolute left-3 top-3 bg-background/70">Sample</span>}
                      {l.data.ownerUserId !== userId && <span className="role-chip member absolute left-3 top-3 bg-background/70">Shared with you</span>}
                    </div>
                    <div className="p-4">
                      <h3 className="font-display text-lg font-semibold">{l.data.title || l.data.destination}</h3>
                      <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                        <MapPin className="h-3.5 w-3.5" /> {l.data.destination}
                        <span className="cover-dot" />
                        <CalendarDays className="h-3.5 w-3.5" /> {l.data.days} day{(l.data.days ?? 1) > 1 && 's'}
                      </p>
                    </div>
                  </Link>
                  {!l.data.isSample && (
                    <button
                      type="button"
                      className="icon-button danger absolute right-2 top-2 bg-background/70 opacity-0 transition-opacity group-hover:opacity-100 focus:opacity-100"
                      aria-label={`Remove ${l.data.title} from my trips`}
                      title="Remove from my trips (the trip itself is kept)"
                      onClick={() => remove(l.recordId)}
                    >
                      <Trash2 />
                    </button>
                  )}
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  )
}
