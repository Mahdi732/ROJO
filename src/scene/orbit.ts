import { ARC_ORDER } from '../config/flavors'

/**
 * Geometry of the flavor carousel. World units: the viewport is 10 units tall
 * at the active can, so sizes can be read off docs/flavors-ref.png.
 */
export const COUNT = ARC_ORDER.length
export const ORBIT_RADIUS = 8.1
export const CAN_HEIGHT = 3.85
export const PLINTH_RADIUS = 1.16

export const ORBIT_FOV = 33.6
const DISTANCE = 5 / Math.tan((ORBIT_FOV * Math.PI) / 360)
const ELEVATION = 0.17
export const ORBIT_CAMERA = [0, DISTANCE * Math.sin(ELEVATION), DISTANCE * Math.cos(ELEVATION)] as const

/** Live carousel state, shared by the drag handlers and the render loop. */
export const orbit = { turn: 0, target: 0, held: false }

export const wrap = (value: number) => ((value % COUNT) + COUNT) % COUNT

/** The step closest to `from` that shows the can at `slot` in ARC_ORDER. */
export const nearestStep = (from: number, slot: number) => slot + COUNT * Math.round((from - slot) / COUNT)

/** Angles of the five resting places; the last two mirror the first two. */
const NEAR = 0.47
const FAR = 1.27
const FULL = Math.PI * 2
const REST = [0, NEAR, FAR, FULL - FAR, FULL - NEAR]
const restAt = (index: number) => REST[wrap(index)] + FULL * Math.floor(index / COUNT)

/** Angle around the orbit for a (fractional) distance from the active slot. */
export function orbitAngle(offset: number) {
  const index = Math.floor(offset)
  const t = offset - index
  const [a, b, c, d] = [restAt(index - 1), restAt(index), restAt(index + 1), restAt(index + 2)]
  return (
    0.5 *
    (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
  )
}

/** Keeps the active plinth just above the dock, whatever the screen shape. */
export function getOrbitLayout(width: number, height: number) {
  const dock = height < 480 ? 150 : 262
  const plinth = Math.min(0.672, 1 - dock / height)
  const headroom = (plinth - 0.13) / 0.45
  return {
    fit: Math.min(1, Math.max(0.68, width / height / 1.45), Math.max(0.3, headroom)),
    y: (0.5 - plinth) * 10,
  }
}
