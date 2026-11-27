/**
 * Trip rooms — one RecordRoom Durable Object per trip.
 *
 * A trip's records (its `trips` row, `itinerary_items`, `item_votes`) and its
 * collaborator roster (`users`, with per-trip admin/member/viewer roles) live
 * in their own room named `trip:<ownerUserId>:<tripId>`.
 *
 * The owner id is part of the name, so the worker can pin the creator as that
 * room's admin (RecordRoom's `ownerUserId`) without a lookup — nobody can mint
 * a room that makes them admin of someone else's trip, because the admin is
 * whoever the name says, and only that verified user gets the role.
 *
 * Shared by the worker (room routing, schema choice) and the client (URLs,
 * RecordScope ids), so both agree on one format.
 */

export const TRIP_ROOM_PREFIX = 'trip'

/** User ids and trip ids are URL-safe tokens; nothing else is a valid room. */
const SEGMENT = /^[A-Za-z0-9_-]{1,64}$/

export function isValidSegment(value: string): boolean {
  return SEGMENT.test(value)
}

export function tripRoomId(ownerUserId: string, tripId: string): string {
  if (!isValidSegment(ownerUserId) || !isValidSegment(tripId)) {
    throw new Error('Invalid trip room segment')
  }
  return `${TRIP_ROOM_PREFIX}:${ownerUserId}:${tripId}`
}

export function parseTripRoomId(
  roomId: string | undefined | null,
): { ownerUserId: string; tripId: string } | null {
  if (!roomId) return null
  const parts = roomId.split(':')
  if (parts.length !== 3 || parts[0] !== TRIP_ROOM_PREFIX) return null
  const [, ownerUserId, tripId] = parts
  if (!isValidSegment(ownerUserId) || !isValidSegment(tripId)) return null
  return { ownerUserId, tripId }
}

export function isTripRoomId(roomId: string | undefined | null): boolean {
  return parseTripRoomId(roomId) !== null
}

/** The trip room's single trip record always uses this id. */
export const TRIP_RECORD_ID = 'trip'

/** The sample trip each user gets on first sign-in uses this trip id. */
export const SAMPLE_TRIP_ID = 'tokyo-sample'

/** Browser path for a trip room. */
export function tripPath(ownerUserId: string, tripId: string): string {
  return `/trips/${ownerUserId}/${tripId}`
}

/** A short random trip id (URL-safe). */
export function newTripId(): string {
  const bytes = new Uint8Array(9)
  crypto.getRandomValues(bytes)
  return Array.from(bytes, (b) => 'abcdefghijkmnpqrstuvwxyz23456789'[b % 32]).join('')
}
