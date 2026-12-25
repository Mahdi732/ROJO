import { MathUtils, Vector3 } from 'three'
import { ARC_ORDER } from '../config/flavors'

/**
 * Geometry of the flavor carousel. World units: the viewport is 10 units tall
 * at the active can, so sizes can be read off docs/flavors-ref.jpeg.
 */
export const COUNT = ARC_ORDER.length
export const ORBIT_RADIUS = 8.15
export const CAN_HEIGHT = 3.85
export const PLINTH_RADIUS = 1.17
export const PLINTH_DEPTH = 0.2
export const TRACK_TUBE = 0.062
/** How far the floor lies below the plinths. */
export const FLOOR_DROP = 0.95

export const ORBIT_FOV = 33.6
export const ORBIT_ELEVATION = 0.17
const DISTANCE = 5 / Math.tan((ORBIT_FOV * Math.PI) / 360)
export const ORBIT_CAMERA = [
  0,
  DISTANCE * Math.sin(ORBIT_ELEVATION),
  DISTANCE * Math.cos(ORBIT_ELEVATION),
] as const

/** Live carousel state, shared by the drag handlers and the render loop. */
export const orbit = { turn: 0, target: 0, held: false }

export const wrap = (value: number) => ((value % COUNT) + COUNT) % COUNT

/** The step closest to `from` that shows the can at `slot` in ARC_ORDER. */
export const nearestStep = (from: number, slot: number) => slot + COUNT * Math.round((from - slot) / COUNT)

/** Angles of the five resting places; the last two mirror the first two. */
const NEAR = 0.475
const FAR = 1.27
const FULL = Math.PI * 2
const REST = [0, NEAR, FAR, FULL - FAR, FULL - NEAR]
const restAt = (index: number) => REST[wrap(index)] + FULL * Math.floor(index / COUNT)

/** Angle around the orbit for a (fractional) distance from the active slot. */
function orbitAngle(offset: number) {
  const index = Math.floor(offset)
  const t = offset - index
  const [a, b, c, d] = [restAt(index - 1), restAt(index), restAt(index + 1), restAt(index + 2)]
  return (
    0.5 *
    (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t)
  )
}

/** The orbit sinks away from the camera, which flattens it as in the reference. */
export const DIP = { depth: 1.1, from: 0.42, to: 1.35 }

/** Values at the active, mid and far slots, then directly behind. */
const SCALE = [1, 0.92, 0.87, 0.8]
const LIGHT = [1.04, 0.41, 0.16, 0.04]
const BLUR = [0, 0.4, 2, 2.6]
const RIM = [1, 0.55, 0.3, 0]
const LEAN = [0.065, 0.125, 0.125, 0]

function sample(table: number[], distance: number) {
  if (distance >= 2) return MathUtils.lerp(table[2], table[3], (distance - 2) * 2)
  const index = Math.floor(distance)
  return MathUtils.lerp(table[index], table[index + 1], distance - index)
}

/** Where a slot sits right now, how big it reads and how much light reaches it. */
export function getSlot(slot: number) {
  const offset = wrap(slot - orbit.turn)
  const distance = Math.min(offset, COUNT - offset)
  const angle = orbitAngle(offset)
  const spread = Math.abs(MathUtils.euclideanModulo(angle + Math.PI, FULL) - Math.PI)
  const x = Math.sin(angle) * ORBIT_RADIUS
  const z = (Math.cos(angle) - 1) * ORBIT_RADIUS
  const side = MathUtils.clamp(Math.sin(angle) / Math.sin(NEAR), -1, 1)
  return {
    x,
    y: -DIP.depth * MathUtils.smoothstep(spread, DIP.from, DIP.to),
    z,
    side,
    scale: sample(SCALE, distance),
    light: sample(LIGHT, distance),
    blur: sample(BLUR, distance),
    rim: sample(RIM, distance),
    // Side cans turn in to face the viewer and lean along the arc.
    yaw: -Math.atan2(x, DISTANCE - z) * 0.9,
    roll: distance < 1 ? -MathUtils.lerp(LEAN[0], LEAN[1] * side, distance) : -sample(LEAN, distance) * side,
    distance,
  }
}

/** Plinth footprints in orbit space (x, z, radius), read by the track shader. */
export const footprints = Array.from({ length: COUNT }, () => new Vector3())

/** Keeps the active plinth just above the dock, whatever the screen shape. */
export function getOrbitLayout(width: number, height: number) {
  const dock = height < 480 ? 150 : 262
  const plinth = Math.min(0.676, 1 - dock / height)
  const headroom = (plinth - 0.13) / 0.45
  return {
    fit: Math.min(1, Math.max(0.68, width / height / 1.45), Math.max(0.3, headroom)),
    y: (0.5 - plinth) * 10,
  }
}
