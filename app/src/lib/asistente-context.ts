'use client'
import { useEffect, useSyncExternalStore } from 'react'

// Lets any page tell the floating assistant bubble which specific screen/step the user is
// currently looking at (e.g. "Editor VEO S — Paso: Voz/Audio"), beyond what the URL alone says.
// A plain pub/sub singleton instead of React Context so AsistenteBubble (mounted in AppShell,
// a sibling of the routed page content, not an ancestor) can read it without provider plumbing.

export interface AsistenteView {
  label: string
  detail?: string
}

let state: AsistenteView = { label: '' }
const listeners = new Set<() => void>()

function setAsistenteView(next: AsistenteView) {
  state = next
  listeners.forEach(l => l())
}

function getAsistenteView() {
  return state
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

/** Call from a page/step component to publish what the user is currently looking at. Clears
 *  itself on unmount so a stale label doesn't linger after navigating away. */
export function useAsistenteView(label: string, detail?: string) {
  useEffect(() => {
    setAsistenteView({ label, detail })
    return () => setAsistenteView({ label: '' })
  }, [label, detail])
}

export function useAsistenteViewSnapshot(): AsistenteView {
  return useSyncExternalStore(subscribe, getAsistenteView, () => ({ label: '' }))
}
