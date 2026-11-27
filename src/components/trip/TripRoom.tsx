/**
 * Mount one trip's Durable Object room, and seed rooms the caller owns.
 *
 * `<TripRoomScope>` nests a RecordScope for `trip:<owner>:<tripId>` inside the
 * app scope. Hooks below it read the trip room's collections (trips,
 * itinerary_items, item_votes, users/roles) locally and still reach app-room
 * collections (trip_links, AI chat history) through the scope registry.
 * `isolated` keeps several trip rooms (the open trip + a seeding one) from
 * registering the same collection names globally.
 */

import { useCallback, useEffect, useRef, type ReactNode } from 'react'
import { RecordScope, useAuth, useMutations, useQuery } from 'deepspace'
import { tripRoomSchemas } from '../../schemas'
import { tripRoomId, TRIP_RECORD_ID } from '../../trip-room'
import type { ItineraryItem, Trip, TripLink } from '../../lib/trip-model'

export function TripRoomScope({
  ownerUserId,
  tripId,
  children,
}: {
  ownerUserId: string
  tripId: string
  children: ReactNode
}) {
  return (
    <RecordScope roomId={tripRoomId(ownerUserId, tripId)} schemas={tripRoomSchemas} isolated>
      {children}
    </RecordScope>
  )
}

/**
 * Write the trip row (and optional starter stops) into the current trip room
 * once it is connected and empty. Ids are deterministic (`trip`,
 * `seed-<day>-<n>`), so a repeated or concurrent run upserts the same rows.
 * Only the room's owner (pinned admin) may create the trip row.
 */
export function SeedTripRoom({
  trip,
  items = [],
  onDone,
  onError,
}: {
  trip: Trip
  items?: ItineraryItem[]
  onDone: () => void
  onError?: (message: string) => void
}) {
  const { records, status } = useQuery<Trip>('trips')
  const trips = useMutations<Trip>('trips')
  const stops = useMutations<ItineraryItem>('itinerary_items')
  const started = useRef(false)

  useEffect(() => {
    if (started.current || status !== 'ready' || !trips.ready || !stops.ready) return
    started.current = true
    if (records.some((r) => r.recordId === TRIP_RECORD_ID)) {
      onDone()
      return
    }
    ;(async () => {
      try {
        await trips.putConfirmed(TRIP_RECORD_ID, trip)
        await Promise.all(items.map((it) => stops.putConfirmed(`seed-${it.day}-${it.position}`, it)))
        onDone()
      } catch (e) {
        started.current = false
        onError?.(e instanceof Error ? e.message : 'Could not create the trip')
      }
    })()
  }, [status, trips, stops, records, trip, items, onDone, onError])

  return null
}

/** Upsert the caller's private bookmark (app room) for a trip room. */
export function useTripLinks() {
  const { userId } = useAuth()
  const { records, status } = useQuery<TripLink>('trip_links')
  const { put, ready } = useMutations<Omit<TripLink, 'userId'>>('trip_links')

  const save = useCallback(
    (ownerUserId: string, tripId: string, fields: Partial<Omit<TripLink, 'userId' | 'roomId' | 'ownerUserId' | 'tripId'>>) => {
      if (!userId) return Promise.resolve()
      return put(`${userId}--${ownerUserId}--${tripId}`, {
        roomId: tripRoomId(ownerUserId, tripId),
        ownerUserId,
        tripId,
        ...fields,
      } as Omit<TripLink, 'userId'>)
    },
    [put, userId],
  )

  const remove = useMutations('trip_links').remove

  return { links: records, status, ready, save, remove }
}
