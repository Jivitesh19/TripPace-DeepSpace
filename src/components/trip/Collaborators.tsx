/**
 * Who's here and who can do what, for one trip room.
 *
 * - Live presence (usePresenceRoom on the trip's room id): avatars of everyone
 *   with the trip open, and which day they're looking at.
 * - The trip roster (useUsers in the trip scope) with per-trip roles. Admins
 *   promote viewers to editors (member) or admins; the room refuses setRole
 *   from anyone else.
 * - The share link: anyone signed in who opens it joins as a viewer.
 */

import { useState } from 'react'
import { getUserColor, useUsers } from 'deepspace'
import { Check, Link2, ShieldCheck, Users } from 'lucide-react'
import type { PeerView } from './DayPlan'
import type { TripRole } from './TripPlanner'

const ROLE_LABEL: Record<TripRole, string> = { admin: 'Admin', member: 'Editor', viewer: 'Viewer' }

function initials(name: string) {
  return (
    name
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((p) => p[0]?.toUpperCase())
      .join('') || '?'
  )
}

export function PresenceStack({ peers, connected }: { peers: PeerView[]; connected: boolean }) {
  return (
    <div className="flex items-center gap-3" aria-live="polite">
      <span className={`h-2 w-2 rounded-full ${connected ? 'bg-primary' : 'bg-muted-foreground'}`} title={connected ? 'Live' : 'Reconnecting…'} />
      {peers.length === 0 ? (
        <span className="text-xs text-muted-foreground">Only you here</span>
      ) : (
        <div className="peer-stack" data-testid="presence-stack">
          {peers.slice(0, 5).map((p) => (
            <span key={p.userId} className="peer-avatar" style={{ background: getUserColor(p.userId) }} title={`${p.userName}${p.day ? ` · viewing day ${p.day}` : ''}`}>
              {initials(p.userName)}
              {p.day ? <span className="peer-day">D{p.day}</span> : null}
            </span>
          ))}
          {peers.length > 5 && <span className="peer-avatar bg-muted text-foreground">+{peers.length - 5}</span>}
        </div>
      )}
    </div>
  )
}

export function CollaboratorsPanel({
  me,
  myRole,
  ownerUserId,
  onlineIds,
}: {
  me: string
  myRole: TripRole
  ownerUserId: string
  onlineIds: Set<string>
}) {
  const { users, usersLoaded, setRole } = useUsers()
  const [copied, setCopied] = useState(false)
  const isAdmin = myRole === 'admin'

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* clipboard blocked — the URL bar still has it */
    }
  }

  const sorted = [...users].sort((a, b) => {
    const rank = { admin: 0, member: 1, viewer: 2 } as Record<string, number>
    return (rank[a.role] ?? 3) - (rank[b.role] ?? 3) || a.name.localeCompare(b.name)
  })

  return (
    <div className="space-y-3 border-t border-border pt-5">
      <div className="flex items-center gap-2">
        <Users className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">Collaborators</h2>
        <span className={`role-chip ml-auto ${myRole}`}>You: {ROLE_LABEL[myRole]}</span>
      </div>
      <button type="button" onClick={copyLink} className="flex h-10 w-full items-center justify-center gap-2 rounded-md border border-border text-sm hover:bg-accent">
        {copied ? <Check className="h-4 w-4 text-primary" /> : <Link2 className="h-4 w-4" />}
        {copied ? 'Link copied' : 'Copy trip link'}
      </button>
      <p className="text-xs text-muted-foreground">
        Anyone signed in with the link joins as a viewer (can see and upvote).{' '}
        {isAdmin ? 'Promote them to editor to let them change the plan.' : 'Ask an admin for edit access.'}
      </p>
      {!usersLoaded ? (
        <div className="h-10 animate-pulse rounded-md bg-muted" />
      ) : (
        <ul className="space-y-1.5" data-testid="collaborators">
          {sorted.map((u) => {
            const role = (['admin', 'member', 'viewer'].includes(u.role) ? u.role : 'viewer') as TripRole
            const isOwner = u.id === ownerUserId
            return (
              <li key={u.id} className="flex items-center gap-2 text-sm">
                <span className="relative">
                  <span className="peer-avatar" style={{ background: getUserColor(u.id) }}>
                    {initials(u.name)}
                  </span>
                  {onlineIds.has(u.id) && <span className="absolute -bottom-0.5 -right-0.5 h-2.5 w-2.5 rounded-full border-2 border-background bg-primary" />}
                </span>
                <span className="min-w-0 flex-1 truncate">
                  {u.name || 'Traveller'}
                  {u.id === me && <span className="text-muted-foreground"> (you)</span>}
                </span>
                {isOwner ? (
                  <span className="role-chip admin flex items-center gap-1">
                    <ShieldCheck className="h-3 w-3" /> Owner
                  </span>
                ) : isAdmin && u.id !== me ? (
                  <select
                    className="h-8 rounded-md border border-border bg-card px-1.5 text-xs"
                    value={role}
                    onChange={(e) => setRole(u.id, e.target.value)}
                    aria-label={`Role for ${u.name}`}
                  >
                    <option value="viewer">Viewer</option>
                    <option value="member">Editor</option>
                    <option value="admin">Admin</option>
                  </select>
                ) : (
                  <span className={`role-chip ${role}`}>{ROLE_LABEL[role]}</span>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </div>
  )
}
