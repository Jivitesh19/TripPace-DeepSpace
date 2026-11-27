import { useState } from 'react'
import { AuthOverlay } from 'deepspace'
import { Compass } from 'lucide-react'

export function SignInButtons() {
  const [open, setOpen] = useState(false)

  return (
    <div className="space-y-2.5">
      <button
        type="button"
        className="oauth-button"
        onClick={() => setOpen(true)}
        data-testid="signin-open"
      >
        Continue with GitHub or Google
      </button>
      {open && <AuthOverlay onClose={() => setOpen(false)} />}
    </div>
  )
}

export function SignInPanel({ title, subtitle }: { title?: string; subtitle?: string }) {
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col justify-center px-6 py-16">
      <span className="brand-mark mb-6">
        <Compass className="h-6 w-6" />
      </span>
      <p className="eyebrow mb-2">The journey starts here</p>
      <h1 className="font-display text-3xl font-medium">
        {title ?? 'Plan the trip together'}
        <span className="text-primary">.</span>
      </h1>
      <p className="mb-8 mt-3 text-sm text-muted-foreground">
        {subtitle ??
          'Sign in to get a ready-made five-day Tokyo plan, invite friends to edit it live, and generate new itineraries in seconds.'}
      </p>
      <SignInButtons />
    </div>
  )
}
