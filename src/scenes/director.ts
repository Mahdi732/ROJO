import { useSyncExternalStore } from 'react'
import { findScene, SCENES } from './registry'

export interface Move {
  from: number
  to: number
  /** Skip the choreography, for changes nobody can see. */
  instant: boolean
}

/** Plays a move and calls `settle` once the new scene stands complete. */
type Performer = (move: Move, settle: () => void) => void

let index = Math.max(0, findScene(window.location.hash.slice(1)))
let busy = false
let queued: number | null = null
let performer: Performer | null = null
const listeners = new Set<() => void>()

/** The scene on show, or the one on its way in. There is never anything in between. */
export const useSceneIndex = () =>
  useSyncExternalStore(
    (listener) => {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    () => index,
  )

export const getSceneIndex = () => index
export const isMoving = () => busy

export function setPerformer(next: Performer | null) {
  performer = next
  busy = false
  queued = null
}

function move(to: number, instant: boolean) {
  const from = index
  if (to === from) return
  index = to
  busy = !instant
  const { pathname, search } = window.location
  window.history.replaceState(null, '', pathname + search + (to === 0 ? '' : `#${SCENES[to].id}`))
  listeners.forEach((listener) => listener())
  performer?.({ from, to, instant }, () => {
    // A newer move may already be playing.
    if (index !== to) return
    busy = false
    const next = queued
    queued = null
    if (next !== null) move(next, false)
  })
}

/** Goes straight to a scene. While another move plays, the latest request waits its turn. */
export function goToScene(id: string, { instant = false } = {}) {
  const to = findScene(id)
  if (to < 0) return
  if (busy && !instant) queued = to
  else {
    queued = null
    move(to, instant)
  }
}

/** One scene on or back. Returns false at either end. */
export function stepScene(direction: 1 | -1) {
  const to = index + direction
  if (busy) return true
  if (to < 0 || to >= SCENES.length) return false
  move(to, false)
  return true
}
