/**
 * Landing page — a STATIC page (no auth fetch, no realtime socket), prerendered
 * at build. Ported TripPace header and hero; the live planner and the Google /
 * GitHub sign-in live at /home under the (app) provider boundary.
 */

import { Link } from 'react-router-dom'
import { ArrowUpRight, CalendarDays, Compass, Sparkles, Users, Wallet } from 'lucide-react'
import { Seo } from '../components/Seo'
import { seo } from '../seo'

const FEATURES = [
  { Icon: Users, title: 'Plan together, live', body: 'Share a link. Friends see every edit, upvote and budget change the moment it happens — and which day you are looking at.' },
  { Icon: Sparkles, title: 'A whole trip, planned at once', body: 'The AI plans every day together, so venues and activities don’t repeat — and the plan lands straight in the shared itinerary.' },
  { Icon: Wallet, title: 'Budgets that scale', body: 'Pick a budget style or drag the daily budget — costs and pacing update for everyone on the trip.' },
]

export default function Landing() {
  return (
    <>
      <Seo {...seo} path="/" />
      <div data-testid="static-landing" className="min-h-screen bg-background text-foreground">
        <header className="border-b border-border">
          <div className="page-width flex h-20 items-center justify-between">
            <span className="flex items-center gap-3">
              <span className="brand-mark">
                <Compass className="h-6 w-6" />
              </span>
              <span className="font-display text-2xl font-semibold">
                TripPace<span className="text-primary">.</span>
              </span>
            </span>
            <span className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" />
              <span className="hidden sm:inline">Less rush. More discovery.</span>
            </span>
          </div>
        </header>

        <main className="page-width py-16">
          <section className="grid items-center gap-12 lg:grid-cols-[1.1fr_1fr]">
            <div>
              <p className="eyebrow mb-3">The journey starts here</p>
              <h1 className="font-display text-4xl font-medium leading-tight sm:text-5xl">
                Your trip, your pace — planned together<span className="text-primary">.</span>
              </h1>
              <p className="mt-5 max-w-lg text-base text-muted-foreground">
                TripPace is a multiplayer itinerary planner. Build paced day plans with live fatigue and budget estimates, invite your travel group, and watch the plan change as they edit.
              </p>
              <div className="mt-8 flex flex-wrap items-center gap-3">
                <Link to="/home" className="flex h-12 items-center gap-3 rounded-md bg-primary px-5 font-semibold text-primary-foreground transition-opacity hover:opacity-90">
                  Sign in with Google or GitHub <ArrowUpRight className="h-4 w-4" />
                </Link>
                <span className="text-sm text-muted-foreground">A five-day Tokyo sample is waiting.</span>
              </div>
            </div>

            <div className="destination-cover">
              <img src="https://picsum.photos/seed/Tokyo%2C%20Japan/1200/600?grayscale" alt="" />
              <div className="cover-content">
                <span className="cover-eyebrow">YOUR DESTINATION</span>
                <p className="font-display text-3xl font-medium">Tokyo, Japan</p>
                <span className="mt-2 flex items-center gap-2 text-sm">
                  <CalendarDays className="h-4 w-4" /> 5 days <span className="cover-dot" /> 24 experiences
                </span>
              </div>
              <span className="cover-stamp">
                <Compass className="h-6 w-6" />
              </span>
            </div>
          </section>

          <section className="mt-20 grid gap-8 border-t border-border pt-10 sm:grid-cols-3" aria-label="Features">
            {FEATURES.map(({ Icon, title, body }) => (
              <div key={title}>
                <Icon className="mb-3 h-5 w-5 text-primary" aria-hidden />
                <h2 className="font-display text-lg font-semibold">{title}</h2>
                <p className="mt-2 text-sm text-muted-foreground">{body}</p>
              </div>
            ))}
          </section>
        </main>

        <footer className="flex items-center justify-center gap-2 border-t border-border py-6 text-xs text-muted-foreground">
          <Compass className="h-4 w-4 text-primary" /> A good trip leaves room to wander.
        </footer>
      </div>
    </>
  )
}
