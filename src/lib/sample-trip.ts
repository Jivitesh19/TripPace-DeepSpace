/**
 * The sample trip every person gets on first sign-in: five days in Tokyo.
 * Seeded client-side into the person's own trip room, so it costs nothing
 * (no integration calls) and the app is useful before anyone spends credits.
 */

import type { ItineraryItem, Trip } from './trip-model'
import { todayIso } from './trip-model'

type Stop = Omit<ItineraryItem, 'day' | 'position' | 'source'>

const s = (
  slot: Stop['slot'],
  time: string,
  name: string,
  category: Stop['category'],
  cost: number,
  duration: number,
  tip: string,
  indoor = false,
): Stop => ({ slot, time, name, category, cost, duration, tip, indoor })

export function sampleTrip(): Trip {
  return {
    title: 'Tokyo in Five Days',
    destination: 'Tokyo, Japan',
    days: 5,
    startDate: todayIso(),
    budgetTier: 'balanced',
    dailyBudget: 110,
    notes: 'Tsukiji breakfast, teamLab, a proper ramen counter, one onsen evening',
    summary:
      'Tokyo is the capital of Japan and one of the most populous metropolitan areas in the world — a dense patchwork of neighbourhoods, from the old-town lanes of Asakusa to the neon of Shinjuku.',
    summaryUrl: 'https://en.wikipedia.org/wiki/Tokyo',
    isSample: true,
  }
}

const DAYS: Stop[][] = [
  [
    s('Morning', '7:30 AM', 'Tsukiji Outer Market', 'Food', 18, 90, 'Go before 9 AM — tamagoyaki stalls sell out and the lanes jam by mid-morning.'),
    s('Morning', '10:00 AM', 'Hama-rikyu Gardens', 'Outdoor', 2, 60, 'Matcha at the Nakajima teahouse sits right on the tidal pond.'),
    s('Afternoon', '12:30 PM', 'Ginza Six & Itoya Stationery', 'Chill', 15, 90, 'The rooftop garden at Ginza Six is free and rarely crowded.', true),
    s('Afternoon', '3:00 PM', 'Imperial Palace East Gardens', 'Outdoor', 0, 75, 'Closed Mondays and Fridays — check before you walk over.'),
    s('Evening', '6:30 PM', 'Yurakucho Gado-shita Izakaya', 'Food', 30, 90, 'Yakitori under the train tracks; point at what the next table ordered.', true),
  ],
  [
    s('Morning', '8:00 AM', 'Senso-ji Temple', 'Sightseeing', 0, 75, 'Arrive before the Nakamise shops open for an empty Kaminarimon gate.'),
    s('Morning', '10:00 AM', 'Asakusa Culture Tourist Center', 'Sightseeing', 0, 30, 'Free 8th-floor terrace with a straight view down to the temple.', true),
    s('Afternoon', '12:00 PM', 'Ueno Park & Ameyoko Market', 'Food', 14, 90, 'Grab fruit skewers and karaage as you walk the market arcade.'),
    s('Afternoon', '2:30 PM', 'Tokyo National Museum', 'Museum', 7, 120, 'The Honkan ground floor holds the samurai armour — start there.', true),
    s('Evening', '7:00 PM', 'Kappabashi Kitchen Street & Hoppy Street', 'Food', 25, 90, 'Hoppy Street stews (nikomi) are the classic order.'),
  ],
  [
    s('Morning', '9:00 AM', 'Meiji Jingu Shrine', 'Outdoor', 0, 75, 'Enter from the Harajuku torii and exit via the quieter Yoyogi side.'),
    s('Morning', '10:45 AM', 'Takeshita Street & Cat Street', 'Chill', 10, 75, 'Cat Street is the calmer, better half for vintage shops.'),
    s('Afternoon', '12:30 PM', 'Afuri Ramen Harajuku', 'Food', 12, 45, 'Yuzu shio ramen — order at the ticket machine by the door.', true),
    s('Afternoon', '2:30 PM', 'Shibuya Sky', 'Sightseeing', 15, 75, 'Book the slot 30 minutes before sunset weeks ahead.'),
    s('Evening', '7:00 PM', 'Nonbei Yokocho', 'Food', 28, 90, 'Tiny six-seat bars — a cover charge is normal, ask first.', true),
  ],
  [
    s('Morning', '9:30 AM', 'teamLab Planets Toyosu', 'Museum', 28, 120, 'You wade through water — wear shorts or trousers you can roll up.', true),
    s('Afternoon', '12:30 PM', 'Toyosu Market Food Halls', 'Food', 22, 60, 'The tuna-auction viewing deck is free; sushi lines move fast.', true),
    s('Afternoon', '2:30 PM', 'Odaiba Seaside Park', 'Outdoor', 0, 75, 'Walk the Rainbow Bridge promenade for the skyline view.'),
    s('Evening', '6:00 PM', 'Shinjuku Omoide Yokocho', 'Food', 26, 75, 'Smoky yakitori alleys — cash only at most counters.'),
    s('Evening', '8:30 PM', 'Golden Gai', 'Chill', 20, 75, 'Look for bars with English menus posted outside if it’s your first visit.', true),
  ],
  [
    s('Morning', '9:00 AM', 'Shinjuku Gyoen National Garden', 'Outdoor', 4, 90, 'The greenhouse is a perfect rain backup inside the garden.'),
    s('Afternoon', '12:00 PM', 'Fuunji Tsukemen', 'Food', 11, 45, 'Expect a queue; it moves — the dipping broth is worth it.', true),
    s('Afternoon', '2:00 PM', 'Ghibli Museum, Mitaka', 'Museum', 7, 120, 'Tickets go on sale on the 10th of the prior month.', true),
    s('Evening', '6:30 PM', 'Spa LaQua Onsen', 'Chill', 28, 120, 'Tattoo policy is strict — check before going.', true),
  ],
]

export function sampleItems(): ItineraryItem[] {
  return DAYS.flatMap((stops, d) =>
    stops.map((stop, i) => ({ ...stop, day: d + 1, position: i, source: 'sample' as const })),
  )
}
