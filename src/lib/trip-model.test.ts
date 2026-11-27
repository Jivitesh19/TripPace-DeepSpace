import { describe, expect, it } from 'vitest'
import {
  DAY_FOCUS,
  focusForDay,
  MAX_STOPS_PER_DAY,
  MIN_STOPS_PER_DAY,
  parseTripStops,
  tripPrompt,
  withFallbackStops,
} from './trip-model'

describe('tripPrompt (one call for the whole trip)', () => {
  it('puts the user notes first, as mandatory requirements, right after the opening line', () => {
    const p = tripPrompt({ destination: 'Dubai', days: 3, targetDays: [1, 2, 3], tier: 'balanced', notes: 'include skiing and sandboarding, vegetarian' })
    const lines = p.split('\n')
    expect(lines[1]).toBe('MANDATORY USER REQUIREMENTS (highest priority — they override every suggestion below):')
    expect(lines[2]).toBe('"""include skiing and sandboarding, vegetarian"""')
    expect(p).toContain('Include a concrete, real, named stop for EVERY specific activity')
    expect(p).toContain('give each its own stop — on different days of the 3-day trip')
    expect(p).toContain('Anything requested "every day" or "daily" must appear on every day.')
    expect(p).toContain('Dietary rules (e.g. vegetarian, vegan, halal, gluten-free) apply to EVERY Food stop')
    expect(p).toContain('Before answering, check: every user requirement has its own named stop')
    expect(p.indexOf('MANDATORY')).toBeLessThan(p.indexOf('Budget:'))
    expect(p).not.toContain('\n\n')
  })

  it('enforces one Food stop per time block in the prompt', () => {
    const p = tripPrompt({ destination: 'Rome', days: 2, targetDays: [1, 2], tier: 'balanced' })
    expect(p).toContain('DAILY CADENCE (strict): each time block has AT MOST ONE Food stop')
    expect(p).toContain('- Morning: at most 1 breakfast or café')
    expect(p).toContain('- Afternoon: at most 1 lunch')
    expect(p).toContain('- Evening: at most 1 dinner')
    expect(p).toContain('Never put two Food stops back-to-back in the same Morning, Afternoon or Evening.')
    expect(p).not.toContain('MANDATORY')
  })

  it('plans all days together with zero-duplicate rules and day-tagged tuples', () => {
    const p = tripPrompt({ destination: 'Tokyo', days: 3, targetDays: [1, 2, 3], tier: 'balanced', notes: 'skiing and sandboarding' })
    expect(p).toContain('Plan a cohesive 3-day trip to Tokyo, all 3 days together as one connected itinerary.')
    expect(p).toContain('Zero duplicates: every venue appears at most once in the whole trip')
    expect(p).toContain('unless the user explicitly asks for it "every day" or "daily"')
    expect(p).toContain('stops for each of Day 1, Day 2, Day 3')
    expect(p).toContain('Tuple = [day, slot, time, name,')
    expect(p).toContain('day ∈ {1, 2, 3}')
    expect(p).not.toContain('Already planned')
  })

  it('regenerating one day lists the other days as already planned', () => {
    const p = tripPrompt({
      destination: 'Tokyo',
      days: 3,
      targetDays: [2],
      tier: 'budget',
      alreadyPlanned: ['Senso-ji Temple', 'Shibuya Sky'],
    })
    expect(p).toContain('Re-plan only Day 2 of a 3-day trip to Tokyo')
    expect(p).toContain('Already planned — do not repeat: Senso-ji Temple; Shibuya Sky.')
    expect(p).toContain('day ∈ {2}')
    expect(p).not.toContain('MANDATORY')
  })

  it('single-day regeneration with notes only asks for requirements still missing', () => {
    const p = tripPrompt({ destination: 'Tokyo', days: 3, targetDays: [2], tier: 'budget', notes: 'onsen every day', alreadyPlanned: ['Spa LaQua'] })
    expect(p).toContain('must appear on every day being planned (Day 2).')
    expect(p).toContain('Requested items already covered by the "already planned" stops below need not be repeated')
  })

  it('suggests a distinct theme per day', () => {
    const themes = Array.from({ length: 7 }, (_, i) => focusForDay(i + 1, 7))
    expect(new Set(themes).size).toBe(7)
    expect(DAY_FOCUS).toHaveLength(7)
    expect(focusForDay(1, 1)).toMatch(/^a best-of day/)
  })
})

describe('parseTripStops', () => {
  const t = (day: unknown, name: string) => [day, 'Morning', '9:00 AM', name, 'Museum', 0, 90, 'tip', 1]

  it('groups day-tagged tuples by day and ignores days not requested', () => {
    const text = JSON.stringify({ s: [t(1, 'A'), t(2, 'B'), t(1, 'C'), t(9, 'X')] })
    const byDay = parseTripStops(text, [1, 2, 3])
    expect(byDay.get(1)?.map((s) => s.name)).toEqual(['A', 'C'])
    expect(byDay.get(2)?.map((s) => [s.name, s.day])).toEqual([['B', 2]])
    expect(byDay.get(3)).toEqual([])
    expect(byDay.has(9)).toBe(false)
  })

  it('caps each day and keeps positions per day', () => {
    const text = JSON.stringify({ s: Array.from({ length: 8 }, (_, i) => t(1, `S${i}`)) })
    const day1 = parseTripStops(text, [1]).get(1) ?? []
    expect(day1).toHaveLength(MAX_STOPS_PER_DAY)
    expect(day1.map((s) => s.position)).toEqual([0, 1, 2, 3, 4])
  })

  it('accepts objects with a day field, and maps a garbled day to the only target day', () => {
    const text = JSON.stringify({ s: [{ day: 2, name: 'Obj', slot: 'Evening' }, t('two', 'Garbled')] })
    expect(parseTripStops(text, [2]).get(2)?.map((s) => s.name)).toEqual(['Obj', 'Garbled'])
  })

  it('drops a second Food stop in the same time block, keeping the first', () => {
    const f = (slot: string, name: string, cat = 'Food') => [1, slot, '9:00 AM', name, cat, 10, 60, '', 1]
    const text = JSON.stringify({
      s: [f('Morning', 'Café A'), f('Morning', 'Café B'), f('Morning', 'Temple', 'Sightseeing'), f('Afternoon', 'Lunch'), f('Evening', 'Dinner'), f('Evening', 'Bar')],
    })
    const day = parseTripStops(text, [1]).get(1) ?? []
    expect(day.map((s) => s.name)).toEqual(['Café A', 'Temple', 'Lunch', 'Dinner'])
    expect(day.map((s) => s.position)).toEqual([0, 1, 2, 3])
  })

  it('never drops extra meals below the daily minimum', () => {
    const text = JSON.stringify({ s: [0, 1, 2].map((i) => [1, 'Morning', '9:00 AM', `Café ${i}`, 'Food', 5, 30, '', 1]) })
    expect(parseTripStops(text, [1]).get(1)).toHaveLength(MIN_STOPS_PER_DAY)
  })

  it('returns empty days for unparseable output', () => {
    const byDay = parseTripStops('Sorry, I cannot help.', [1, 2])
    expect([...byDay.values()].every((l) => l.length === 0)).toBe(true)
  })
})

describe('withFallbackStops', () => {
  it('tops a short day up to the minimum with labelled placeholders across slots', () => {
    const stops = withFallbackStops([], 1, 'Tokyo, Japan')
    expect(stops).toHaveLength(MIN_STOPS_PER_DAY)
    expect(new Set(stops.map((s) => s.slot))).toEqual(new Set(['Morning', 'Afternoon', 'Evening']))
    expect(stops.every((s) => s.name.endsWith(', Tokyo') && s.day === 1)).toBe(true)
  })

  it('varies placeholders by day and leaves full days alone', () => {
    expect(withFallbackStops([], 1, 'Rome').map((s) => s.name)).not.toEqual(withFallbackStops([], 2, 'Rome').map((s) => s.name))
    const full = parseTripStops(
      JSON.stringify({ s: [0, 1, 2].map((i) => [4, 'Evening', '7:00 PM', `S${i}`, 'Food', 10, 60, '', 0]) }),
      [4],
    ).get(4)!
    expect(withFallbackStops(full, 4, 'Rome')).toBe(full)
  })
})
