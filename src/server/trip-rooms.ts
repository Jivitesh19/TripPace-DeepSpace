/**
 * Worker-side access to trip rooms (`trip:<ownerUserId>:<tripId>`).
 *
 * Every path into a trip room from server code goes through `openTripRoom`:
 * it verifies the caller is on that trip's roster (a signed-in visit to the
 * trip creates the row; viewers join on first open) and returns
 *
 * - `asUser` — record tools that run AS the caller, so the trip room's own
 *   RBAC decides every write (a viewer cannot insert itinerary items, a member
 *   cannot delete the trip). Generation writes through this.
 * - `role` — the caller's per-trip role, for early, friendly refusals.
 *
 * The one privileged write (`writeTripFields`) is narrow on purpose: it only
 * patches the derived destination summary on the trip row, so a viewer who
 * looks it up shares it with everyone without being able to edit the plan.
 */

import { createUserToolExecutor, resolveAppMembership } from 'deepspace/worker'
import type { Env } from '../../worker.js'
import { parseTripRoomId, TRIP_RECORD_ID } from '../trip-room.js'

export type TripRole = 'admin' | 'member' | 'viewer'

export interface RecordEnvelope<T> {
  recordId: string
  data: T
  createdBy?: string
  createdAt?: string
  updatedAt?: string
}

export interface ToolEnvelope<T = unknown> {
  success: boolean
  data?: T
  error?: string
}

export type RoomTool = <T = unknown>(
  tool: string,
  params: Record<string, unknown>,
) => Promise<ToolEnvelope<T>>

export interface TripRoomHandle {
  roomId: string
  ownerUserId: string
  tripId: string
  role: TripRole
  asUser: RoomTool
}

export type OpenTripRoomResult =
  | { ok: true; room: TripRoomHandle }
  | { ok: false; error: string; status: 400 | 403 | 503 }

export async function openTripRoom(
  env: Env,
  userId: string,
  roomId: unknown,
  signal: AbortSignal = new AbortController().signal,
): Promise<OpenTripRoomResult> {
  const parsed = typeof roomId === 'string' ? parseTripRoomId(roomId) : null
  if (!parsed || typeof roomId !== 'string') {
    return { ok: false, error: 'roomId must be a trip room id (trip:<owner>:<tripId>)', status: 400 }
  }
  const membership = await resolveAppMembership(env, userId, signal, { room: roomId })
  if (!membership) return { ok: false, error: 'Could not verify trip access — try again', status: 503 }
  if (!membership.member) {
    return { ok: false, error: 'Open the trip once in the app before using it here', status: 403 }
  }
  const executor = createUserToolExecutor(env, userId, signal, { room: roomId })
  const asUser: RoomTool = async (tool, params) =>
    (await executor(tool, params)) as ToolEnvelope<never>
  const role = (['admin', 'member', 'viewer'] as const).includes(membership.role as TripRole)
    ? (membership.role as TripRole)
    : 'viewer'
  return { ok: true, room: { roomId, ...parsed, role, asUser } }
}

export function canEdit(role: TripRole): boolean {
  return role === 'admin' || role === 'member'
}

/** Patch derived trip fields (destination summary) with RBAC off. */
export async function writeTripFields(
  env: Env,
  roomId: string,
  userId: string,
  patch: Record<string, unknown>,
): Promise<ToolEnvelope> {
  const ALLOWED = new Set(['summary', 'summaryUrl'])
  const safe = Object.fromEntries(Object.entries(patch).filter(([k]) => ALLOWED.has(k)))
  const stub = env.RECORD_ROOMS.get(env.RECORD_ROOMS.idFromName(roomId))
  const res = await stub.fetch(
    new Request('https://internal/api/tools/execute', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'X-User-Id': userId, 'X-App-Action': 'true' },
      body: JSON.stringify({
        tool: 'records.update',
        params: { collection: 'trips', recordId: TRIP_RECORD_ID, data: safe },
      }),
    }),
  )
  return (await res.json()) as ToolEnvelope
}

/** Read the trip row and its items in one go, as the caller. */
export async function loadTrip<TTrip, TItem>(room: TripRoomHandle): Promise<{
  trip: RecordEnvelope<TTrip> | null
  items: RecordEnvelope<TItem>[]
}> {
  const [tripRes, itemsRes] = await Promise.all([
    room.asUser<{ record: RecordEnvelope<TTrip> }>('records.get', {
      collection: 'trips',
      recordId: TRIP_RECORD_ID,
    }),
    room.asUser<{ records: RecordEnvelope<TItem>[] }>('records.query', {
      collection: 'itinerary_items',
      limit: 500,
    }),
  ])
  return {
    trip: tripRes.success ? (tripRes.data?.record ?? null) : null,
    items: itemsRes.success ? (itemsRes.data?.records ?? []) : [],
  }
}
