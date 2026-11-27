/**
 * TripPace collections.
 *
 * Two kinds of room hold them:
 *
 * - The app room (`app:<APP_ID>`) holds each person's private bookmarks to
 *   the trips they created or joined (`trip_links`) and the server-owned
 *   generation counters behind the per-user daily rate limit
 *   (`generation_usage`).
 *
 * - Each trip room (`trip:<ownerUserId>:<tripId>`, see src/trip-room.ts) holds
 *   one trip: its `trips` row, its `itinerary_items`, its `item_votes`, and its
 *   own `users` roster. Roles are per trip: the creator is pinned admin by the
 *   worker, anyone else who opens the trip link joins as a `viewer`, and an
 *   admin promotes collaborators to `member` (editor) or `admin`.
 *
 * Permissions are enforced in the Durable Object, never in the UI.
 */

import { USERS_COLUMNS, type CollectionSchema } from 'deepspace/schema'

export const CATEGORIES = ['Food', 'Museum', 'Sightseeing', 'Outdoor', 'Chill'] as const
export const SLOTS = ['Morning', 'Afternoon', 'Evening'] as const
export const BUDGET_TIERS = ['budget', 'balanced', 'splurge'] as const

const closed = { read: false, create: false, update: false, delete: false } as const

// ---------------------------------------------------------------------------
// App room
// ---------------------------------------------------------------------------

/** A person's private list of trips they can open. One row per (user, room). */
export const tripLinksSchema: CollectionSchema = {
  name: 'trip_links',
  columns: [
    { name: 'userId', storage: 'text', interpretation: 'plain', userBound: true, immutable: true },
    { name: 'roomId', storage: 'text', interpretation: 'plain', required: true, maxLength: 160 },
    { name: 'ownerUserId', storage: 'text', interpretation: 'plain', required: true, maxLength: 64 },
    { name: 'tripId', storage: 'text', interpretation: 'plain', required: true, maxLength: 64 },
    { name: 'title', storage: 'text', interpretation: 'plain', maxLength: 120 },
    { name: 'destination', storage: 'text', interpretation: 'plain', maxLength: 120 },
    { name: 'days', storage: 'number', interpretation: 'plain' },
    { name: 'isSample', storage: 'number', interpretation: { kind: 'boolean' } },
    { name: 'lastOpenedAt', storage: 'number', interpretation: 'plain' },
  ],
  ownerField: 'userId',
  uniqueOn: ['userId', 'roomId'],
  permissions: {
    '*': closed,
    viewer: { read: 'own', create: true, update: 'own', delete: 'own' },
    member: { read: 'own', create: true, update: 'own', delete: 'own' },
    admin: { read: 'own', create: true, update: 'own', delete: 'own' },
  },
}

/** Per-user, per-day call counters. Written only by server actions. */
export const generationUsageSchema: CollectionSchema = {
  name: 'generation_usage',
  columns: [
    { name: 'userId', storage: 'text', interpretation: 'plain', required: true },
    { name: 'day', storage: 'text', interpretation: 'plain', required: true },
    { name: 'kind', storage: 'text', interpretation: 'plain', required: true },
    { name: 'count', storage: 'number', interpretation: 'plain' },
  ],
  ownerField: 'userId',
  permissions: {
    '*': closed,
    viewer: { read: 'own', create: false, update: false, delete: false },
    member: { read: 'own', create: false, update: false, delete: false },
    admin: { read: true, create: false, update: false, delete: false },
  },
}

// ---------------------------------------------------------------------------
// Trip room
// ---------------------------------------------------------------------------

/**
 * The trip room's roster. Same columns as the app's users schema; a person
 * who opens a shared trip link joins as a viewer until an admin promotes them.
 */
export const tripUsersSchema: CollectionSchema = {
  name: 'users',
  columns: [...USERS_COLUMNS],
  defaultRole: 'viewer',
  permissions: {
    '*': closed,
    viewer: { read: 'own', create: false, update: 'own', delete: false },
    member: { read: 'own', create: false, update: 'own', delete: false },
    admin: { read: true, create: false, update: true, delete: true },
  },
}

/** The trip itself: one row (recordId `trip`) per trip room. */
export const tripsSchema: CollectionSchema = {
  name: 'trips',
  columns: [
    { name: 'title', storage: 'text', interpretation: 'plain', required: true, maxLength: 120 },
    { name: 'destination', storage: 'text', interpretation: 'plain', required: true, maxLength: 120 },
    { name: 'days', storage: 'number', interpretation: 'plain', required: true },
    { name: 'startDate', storage: 'text', interpretation: { kind: 'date' } },
    { name: 'budgetTier', storage: 'text', interpretation: { kind: 'select', options: [...BUDGET_TIERS] } },
    { name: 'dailyBudget', storage: 'number', interpretation: { kind: 'currency', symbol: '$', decimals: 0 } },
    { name: 'notes', storage: 'text', interpretation: 'plain', maxLength: 2000 },
    { name: 'summary', storage: 'text', interpretation: 'plain', maxLength: 4000 },
    { name: 'summaryUrl', storage: 'text', interpretation: { kind: 'url' } },
    { name: 'isSample', storage: 'number', interpretation: { kind: 'boolean' } },
  ],
  permissions: {
    '*': closed,
    viewer: { read: true, create: false, update: false, delete: false },
    member: { read: true, create: false, update: true, delete: false },
    admin: { read: true, create: true, update: true, delete: true },
  },
}

/** One stop on the itinerary. `position` orders stops within a day + slot. */
export const itineraryItemsSchema: CollectionSchema = {
  name: 'itinerary_items',
  columns: [
    { name: 'day', storage: 'number', interpretation: 'plain', required: true },
    { name: 'slot', storage: 'text', interpretation: { kind: 'select', options: [...SLOTS] }, required: true },
    { name: 'position', storage: 'number', interpretation: 'plain' },
    { name: 'time', storage: 'text', interpretation: 'plain', maxLength: 16 },
    { name: 'name', storage: 'text', interpretation: 'plain', required: true, maxLength: 160 },
    { name: 'category', storage: 'text', interpretation: { kind: 'select', options: [...CATEGORIES] } },
    { name: 'cost', storage: 'number', interpretation: { kind: 'currency', symbol: '$', decimals: 0 } },
    { name: 'duration', storage: 'number', interpretation: 'plain' },
    { name: 'tip', storage: 'text', interpretation: 'plain', maxLength: 400 },
    { name: 'indoor', storage: 'number', interpretation: { kind: 'boolean' } },
    { name: 'summary', storage: 'text', interpretation: 'plain', maxLength: 2000 },
    { name: 'summaryUrl', storage: 'text', interpretation: { kind: 'url' } },
    { name: 'source', storage: 'text', interpretation: { kind: 'select', options: ['sample', 'ai', 'manual'] } },
  ],
  permissions: {
    '*': closed,
    viewer: { read: true, create: false, update: false, delete: false },
    member: { read: true, create: true, update: true, delete: true },
    admin: { read: true, create: true, update: true, delete: true },
  },
}

/** One upvote per person per stop — viewers can vote too. */
export const itemVotesSchema: CollectionSchema = {
  name: 'item_votes',
  columns: [
    { name: 'itemId', storage: 'text', interpretation: 'plain', required: true, immutable: true },
    { name: 'userId', storage: 'text', interpretation: 'plain', userBound: true, immutable: true },
  ],
  ownerField: 'userId',
  uniqueOn: ['itemId', 'userId'],
  permissions: {
    '*': closed,
    viewer: { read: true, create: true, update: false, delete: 'own' },
    member: { read: true, create: true, update: false, delete: 'own' },
    admin: { read: true, create: true, update: false, delete: true },
  },
}

/** Everything a trip room serves. */
export const tripRoomSchemas: CollectionSchema[] = [
  tripUsersSchema,
  tripsSchema,
  itineraryItemsSchema,
  itemVotesSchema,
]
