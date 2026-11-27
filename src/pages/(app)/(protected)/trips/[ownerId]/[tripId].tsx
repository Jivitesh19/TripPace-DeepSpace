/**
 * /trips/:ownerId/:tripId — one trip, live.
 *
 * Mounts the trip's own Durable Object room (`trip:<ownerId>:<tripId>`).
 * Opening the link adds the caller to that trip's roster (as a viewer unless
 * they own it); the planner reads roles from the room itself.
 */

import { useParams, Link } from 'react-router-dom'
import { TripRoomScope } from '../../../../../components/trip/TripRoom'
import { TripPlanner } from '../../../../../components/trip/TripPlanner'
import { isValidSegment } from '../../../../../trip-room'

export default function TripPage() {
  const { ownerId = '', tripId = '' } = useParams()
  if (!isValidSegment(ownerId) || !isValidSegment(tripId)) {
    return (
      <div className="page-width py-16 text-center">
        <p className="text-muted-foreground">That trip link isn't valid.</p>
        <Link to="/home" className="mt-4 inline-block text-primary">Back to your trips</Link>
      </div>
    )
  }
  return (
    <TripRoomScope ownerUserId={ownerId} tripId={tripId}>
      <TripPlanner ownerUserId={ownerId} tripId={tripId} />
    </TripRoomScope>
  )
}
