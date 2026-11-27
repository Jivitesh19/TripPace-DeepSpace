/**
 * Collection Schemas
 *
 * All collections with columns and RBAC permissions.
 * Single source of truth — imported by both worker and frontend.
 *
 * Two room shapes:
 * - `schemas` — the app room (`app:<APP_ID>`): users, settings, each person's trip bookmarks and rate-limit counters.
 * - `tripRoomSchemas` — every trip room (`trip:<owner>:<tripId>`): the trip,
 *   its itinerary items, votes, and a per-trip roster with its own roles.
 */

import type { CollectionSchema } from 'deepspace/schema'
import { usersSchema } from './schemas/users-schema'
import { settingsSchema } from './schemas/admin-schema'
import {
  generationUsageSchema,
  tripLinksSchema,
  tripRoomSchemas,
} from './schemas/trip-schemas'
import { isTripRoomId } from './trip-room'

export const schemas: CollectionSchema[] = [
  usersSchema,
  settingsSchema,
  tripLinksSchema,
  generationUsageSchema,
]

export { tripRoomSchemas }

/** The schema set a RecordRoom serves, chosen by its room name. */
export function schemasForRoom(roomName: string | undefined): CollectionSchema[] {
  return isTripRoomId(roomName) ? tripRoomSchemas : schemas
}
