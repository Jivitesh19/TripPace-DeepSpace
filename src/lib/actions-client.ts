/** Call a server action from src/actions/index.ts with the caller's JWT. */

import { getAuthToken } from 'deepspace'

export type ActionResponse<T> = { success: true; data: T } | { success: false; error: string }

export async function callAction<T>(name: string, params: Record<string, unknown>): Promise<ActionResponse<T>> {
  const token = await getAuthToken()
  if (!token) return { success: false, error: 'Sign in first' }
  try {
    const res = await fetch(`/api/actions/${name}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify(params),
    })
    const body = (await res.json().catch(() => null)) as ActionResponse<T> | { error?: string } | null
    if (body && 'success' in body) return body
    return { success: false, error: (body as { error?: string } | null)?.error ?? `Request failed (${res.status})` }
  } catch (e) {
    return { success: false, error: e instanceof Error ? e.message : 'Network error' }
  }
}

/** A stable cover photo per destination (grayscale, like the original TripPace header). */
export function coverUrl(destination: string, w = 1536, h = 512): string {
  return `https://picsum.photos/seed/${encodeURIComponent(destination || 'travel')}/${w}/${h}?grayscale`
}
