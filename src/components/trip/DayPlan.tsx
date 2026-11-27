/**
 * Day tabs and the day's timeline of stops —
 * ported from the TripPace day cards. Every edit is a record write in the
 * trip room, so collaborators see it immediately; controls are disabled for
 * viewers (the room would refuse the write anyway).
 */

import { useMemo, useState } from 'react'
import type { RecordData } from 'deepspace'
import { getUserColor } from 'deepspace'
import {
  ArrowDown,
  ArrowUp,
  BookOpen,
  ChevronDown,
  Coffee,
  Landmark,
  Lightbulb,
  Loader2,
  MapPin,
  Minus,
  Moon,
  Plus,
  Sun,
  Sunset,
  ThumbsUp,
  Trash2,
  Trees,
  Utensils,
} from 'lucide-react'
import { CATEGORIES, SLOTS } from '../../schemas/trip-schemas'
import {
  activeHours,
  dateForDay,
  type Category,
  type ItemVote,
  type ItineraryItem,
  type Slot,
  type Trip,
} from '../../lib/trip-model'

type Item = RecordData<ItineraryItem>
type Vote = RecordData<ItemVote>

export interface PeerView {
  userId: string
  userName: string
  day?: number
  focus?: string | null
}

export interface ItemMutations {
  ready: boolean
  create: (data: ItineraryItem) => Promise<string>
  put: (id: string, data: Partial<ItineraryItem>) => Promise<void>
  remove: (id: string) => Promise<void>
}

export interface VoteMutations {
  ready: boolean
  create: (data: ItemVote) => Promise<string>
  remove: (id: string) => Promise<void>
}

const CAT_CLASS: Record<Category, string> = {
  Food: 'category-food',
  Museum: 'category-museum',
  Sightseeing: 'category-sightseeing',
  Outdoor: 'category-outdoor',
  Chill: 'category-chill',
}
const CAT_ICON = { Food: Utensils, Museum: Landmark, Sightseeing: MapPin, Outdoor: Trees, Chill: Coffee }
const SLOT_ICON: Record<Slot, typeof Sun> = { Morning: Sun, Afternoon: Sunset, Evening: Moon }

export function DayTabs({
  trip,
  day,
  setDay,
  peers,
}: {
  trip: Trip
  day: number
  setDay: (d: number) => void
  peers: PeerView[]
}) {
  return (
    <div className="flex flex-wrap gap-2 border-b border-border pb-4" role="group" aria-label="Itinerary days">
      {Array.from({ length: trip.days }, (_, i) => {
        const d = i + 1
        const date = dateForDay(trip.startDate, d)
        const here = peers.filter((p) => p.day === d)
        return (
          <button key={d} type="button" onClick={() => setDay(d)} aria-pressed={day === d} className={`day-tab ${day === d ? 'day-selected' : ''}`}>
            <span className="flex items-center gap-2 font-medium">
              Day {String(d).padStart(2, '0')}
              {here.length > 0 && (
                <span className="flex gap-0.5" aria-label={`${here.map((p) => p.userName).join(', ')} viewing`}>
                  {here.slice(0, 3).map((p) => (
                    <span key={p.userId} className="h-1.5 w-1.5 rounded-full" style={{ background: getUserColor(p.userId) }} />
                  ))}
                </span>
              )}
            </span>
            <span className="flex items-center gap-2 text-[11px] opacity-80">
              {date ? new Date(`${date}T00:00:00Z`).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }) : '—'}
            </span>
          </button>
        )
      })}
    </div>
  )
}

export function DayPlan({
  trip,
  day,
  items,
  votes,
  me,
  canEdit,
  itemsM,
  votesM,
  peers,
  onFocusItem,
  onEnrich,
  enrichingId,
}: {
  trip: Trip
  day: number
  items: Item[]
  votes: Vote[]
  me: string
  canEdit: boolean
  itemsM: ItemMutations
  votesM: VoteMutations
  peers: PeerView[]
  onFocusItem: (id: string | null) => void
  onEnrich: (id: string) => void
  enrichingId: string | null
}) {
  const [open, setOpen] = useState<Record<Slot, boolean>>({ Morning: true, Afternoon: true, Evening: true })
  const [adding, setAdding] = useState<Slot | null>(null)
  const dayItems = items.filter((i) => i.data.day === day)

  const votesByItem = useMemo(() => {
    const m = new Map<string, Vote[]>()
    for (const v of votes) m.set(v.data.itemId, [...(m.get(v.data.itemId) ?? []), v])
    return m
  }, [votes])

  const writable = canEdit && itemsM.ready

  /** Move a stop within its slot by renumbering the whole slot (ties included). */
  function reorder(list: Item[], from: number, to: number) {
    if (to < 0 || to >= list.length) return
    const next = [...list]
    const [moved] = next.splice(from, 1)
    next.splice(to, 0, moved)
    next.forEach((it, idx) => {
      if (it.data.position !== idx) void itemsM.put(it.recordId, { position: idx })
    })
  }

  function moveToDay(it: Item, toDay: number) {
    const pos = Math.max(-1, ...items.filter((i) => i.data.day === toDay && i.data.slot === it.data.slot).map((i) => i.data.position ?? 0)) + 1
    void itemsM.put(it.recordId, { day: toDay, position: pos })
  }

  function toggleVote(itemId: string) {
    const mine = votesByItem.get(itemId)?.find((v) => v.data.userId === me)
    if (mine) void votesM.remove(mine.recordId)
    else void votesM.create({ itemId, userId: me })
  }

  return (
    <div className="space-y-5">
      {SLOTS.map((slot) => {
        const Icon = SLOT_ICON[slot]
        const list = dayItems.filter((i) => i.data.slot === slot)
        return (
          <div key={slot}>
            <button type="button" onClick={() => setOpen((o) => ({ ...o, [slot]: !o[slot] }))} aria-expanded={open[slot]} className="slot-heading">
              <Icon className="text-muted-foreground" />
              <span>{slot}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {list.length} stop{list.length !== 1 && 's'}
              </span>
              <span className="ml-2 h-px flex-1 bg-border" />
              <ChevronDown className={`ml-2 text-muted-foreground transition-transform ${open[slot] ? '' : '-rotate-90'}`} />
            </button>
            {open[slot] && (
              <div className="timeline">
                {list.length === 0 && <p className="py-2 text-sm text-muted-foreground">Nothing planned — free time.</p>}
                {list.map((it, idx) => {
                  const a = it.data
                  const CatIcon = CAT_ICON[a.category] ?? MapPin
                  const itemVotes = votesByItem.get(it.recordId) ?? []
                  const voted = itemVotes.some((v) => v.data.userId === me)
                  const focusers = peers.filter((p) => p.focus === it.recordId)
                  return (
                    <article
                      key={it.recordId}
                      className={`activity-card ${focusers.length ? 'peer-focus' : ''}`}
                      style={focusers.length ? ({ '--peer-color': getUserColor(focusers[0].userId) } as React.CSSProperties) : undefined}
                      onMouseEnter={() => onFocusItem(it.recordId)}
                      onMouseLeave={() => onFocusItem(null)}
                      data-testid="activity-card"
                    >
                      <span className="timeline-dot" />
                      {focusers.length > 0 && (
                        <span className="absolute -top-2.5 right-3 rounded px-1.5 text-[10px] font-semibold text-black" style={{ background: getUserColor(focusers[0].userId) }}>
                          {focusers.map((f) => f.userName.split(' ')[0]).join(', ')}
                        </span>
                      )}
                      <div className="flex items-start gap-3">
                        <span className={`activity-icon ${CAT_CLASS[a.category] ?? ''}`}>
                          <CatIcon className="h-5 w-5" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="mb-1.5 flex flex-wrap items-center gap-x-3 gap-y-1">
                            <span className="font-mono text-xs text-muted-foreground">{a.time}</span>
                            <span className={`category-label ${CAT_CLASS[a.category] ?? ''}`}>{a.category}</span>
                            {a.indoor && <span className="text-[10px] text-muted-foreground">Indoor</span>}
                            <span className="ml-auto text-xs font-medium text-muted-foreground">{!a.cost ? 'Free' : `$${Math.round(a.cost)}`}</span>
                          </div>
                          <h3 className="text-base font-semibold leading-snug">{a.name}</h3>
                        </div>
                        <div className="-mr-2 -mt-1.5 flex items-center">
                          <button type="button" className="icon-button" disabled={!writable || idx === 0} onClick={() => reorder(list, idx, idx - 1)} aria-label={`Move ${a.name} earlier`} title="Move earlier">
                            <ArrowUp />
                          </button>
                          <button type="button" className="icon-button" disabled={!writable || idx === list.length - 1} onClick={() => reorder(list, idx, idx + 1)} aria-label={`Move ${a.name} later`} title="Move later">
                            <ArrowDown />
                          </button>
                          <button type="button" className="icon-button danger" disabled={!writable} onClick={() => itemsM.remove(it.recordId)} aria-label={`Remove ${a.name}`} title="Remove stop">
                            <Trash2 />
                          </button>
                        </div>
                      </div>
                      {a.summary && (
                        <p className="mt-3 line-clamp-3 text-xs leading-relaxed text-muted-foreground">
                          {a.summary}{' '}
                          {a.summaryUrl && (
                            <a href={a.summaryUrl} target="_blank" rel="noreferrer" className="text-primary hover:underline">
                              Source
                            </a>
                          )}
                        </p>
                      )}
                      <div className="activity-bottom">
                        <p className="flex items-start gap-2 text-xs leading-relaxed text-muted-foreground">
                          <Lightbulb className="mt-0.5 h-3.5 w-3.5 shrink-0 text-tip" />
                          {a.tip || 'No tip yet.'}
                        </p>
                        <div className="flex flex-wrap items-center gap-2">
                          <button type="button" className={`vote-button ${voted ? 'voted' : ''}`} disabled={!votesM.ready} onClick={() => toggleVote(it.recordId)} aria-pressed={voted} aria-label={`${voted ? 'Remove upvote from' : 'Upvote'} ${a.name}`}>
                            <ThumbsUp /> {itemVotes.length}
                          </button>
                          {!a.summary && (
                            <button type="button" className="icon-button" disabled={!canEdit || enrichingId === it.recordId} onClick={() => onEnrich(it.recordId)} aria-label={`Look up ${a.name}`} title="Add a short guide from Wikipedia">
                              {enrichingId === it.recordId ? <Loader2 className="animate-spin" /> : <BookOpen />}
                            </button>
                          )}
                          <select
                            className="h-9 rounded-md border border-border bg-card px-2 text-xs text-muted-foreground disabled:opacity-50"
                            value={a.day}
                            disabled={!writable}
                            onChange={(e) => moveToDay(it, Number(e.target.value))}
                            aria-label={`Move ${a.name} to another day`}
                          >
                            {Array.from({ length: trip.days }, (_, d) => (
                              <option key={d} value={d + 1}>
                                Day {d + 1}
                              </option>
                            ))}
                          </select>
                          <div className="duration-control">
                            <button type="button" disabled={!writable} onClick={() => itemsM.put(it.recordId, { duration: Math.max(15, a.duration - 15) })} aria-label={`Decrease duration of ${a.name}`} title="Decrease by 15 minutes">
                              <Minus />
                            </button>
                            <span className="w-16 text-center font-mono text-xs tabular-nums">{a.duration} min</span>
                            <button type="button" disabled={!writable} onClick={() => itemsM.put(it.recordId, { duration: Math.min(360, a.duration + 15) })} aria-label={`Increase duration of ${a.name}`} title="Increase by 15 minutes">
                              <Plus />
                            </button>
                          </div>
                        </div>
                      </div>
                    </article>
                  )
                })}
                {canEdit &&
                  (adding === slot ? (
                    <AddStopForm
                      slot={slot}
                      onCancel={() => setAdding(null)}
                      onAdd={(stop) => {
                        const pos = Math.max(-1, ...list.map((i) => i.data.position ?? 0)) + 1
                        void itemsM.create({ ...stop, day, slot, position: pos, source: 'manual' })
                        setAdding(null)
                      }}
                      disabled={!writable}
                    />
                  ) : (
                    <button type="button" onClick={() => setAdding(slot)} className="flex items-center gap-2 py-1 text-xs text-muted-foreground hover:text-foreground">
                      <Plus className="h-3.5 w-3.5" /> Add a {slot.toLowerCase()} stop
                    </button>
                  ))}
              </div>
            )}
          </div>
        )
      })}
      <p className="text-xs text-muted-foreground">
        Day {day}: {activeHours(dayItems.map((i) => i.data)).toFixed(1)} active hours across {dayItems.length} stops.
      </p>
    </div>
  )
}

function AddStopForm({
  slot,
  onAdd,
  onCancel,
  disabled,
}: {
  slot: Slot
  onAdd: (stop: Omit<ItineraryItem, 'day' | 'slot' | 'position'>) => void
  onCancel: () => void
  disabled: boolean
}) {
  const [f, setF] = useState({ name: '', time: slot === 'Morning' ? '9:00 AM' : slot === 'Afternoon' ? '1:00 PM' : '7:00 PM', category: 'Sightseeing' as Category, cost: 0, duration: 60, tip: '', indoor: false })
  return (
    <form
      className="activity-card grid gap-3 sm:grid-cols-6"
      onSubmit={(e) => {
        e.preventDefault()
        if (f.name.trim()) onAdd({ ...f, name: f.name.trim() })
      }}
    >
      <input className="form-input sm:col-span-4" placeholder="Place name" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} maxLength={160} autoFocus required />
      <input className="form-input sm:col-span-2" placeholder="9:00 AM" value={f.time} onChange={(e) => setF({ ...f, time: e.target.value })} maxLength={16} />
      <select className="form-input sm:col-span-2" value={f.category} onChange={(e) => setF({ ...f, category: e.target.value as Category })}>
        {CATEGORIES.map((c) => (
          <option key={c}>{c}</option>
        ))}
      </select>
      <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-2">
        $ <input type="number" min={0} max={2000} className="form-input" value={f.cost} onChange={(e) => setF({ ...f, cost: Number(e.target.value) })} aria-label="Cost in USD" />
      </label>
      <label className="flex items-center gap-2 text-xs text-muted-foreground sm:col-span-2">
        min <input type="number" min={15} max={360} step={15} className="form-input" value={f.duration} onChange={(e) => setF({ ...f, duration: Number(e.target.value) })} aria-label="Duration in minutes" />
      </label>
      <input className="form-input sm:col-span-5" placeholder="Insider tip (optional)" value={f.tip} onChange={(e) => setF({ ...f, tip: e.target.value })} maxLength={400} />
      <label className="flex items-center gap-2 text-xs text-muted-foreground">
        <input type="checkbox" checked={f.indoor} onChange={(e) => setF({ ...f, indoor: e.target.checked })} /> Indoor
      </label>
      <div className="flex gap-2 sm:col-span-6">
        <button type="submit" disabled={disabled} className="rounded-md bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-60">
          Add stop
        </button>
        <button type="button" onClick={onCancel} className="rounded-md px-4 py-2 text-sm text-muted-foreground hover:text-foreground">
          Cancel
        </button>
      </div>
    </form>
  )
}

