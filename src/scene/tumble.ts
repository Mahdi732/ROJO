import { Euler, Quaternion, Vector2, Vector3 } from 'three'
import { DROPLETS, type Arrangement } from './arrangements'

/**
 * Everything in the Explore view that reacts to being handled: the can, turned
 * freely in every direction, and the ingredients and droplets it knocks aside.
 * All in composition units. No physics engine: the can is three spheres, and
 * every floating thing is a point on a damped spring back to where it belongs.
 */
export const CAN_HEIGHT = 5.85
export const CAN_Y = 0.2
const CAN_RADIUS = CAN_HEIGHT * 0.212
/** Base, middle, lid: the end spheres are wider so they cover the can's corners. */
const RADII = [CAN_RADIUS * 1.3, CAN_RADIUS, CAN_RADIUS * 1.3]
/** Poised pose: a slight lean, with a glimpse of the lid. */
const REST_POSE = new Quaternion().setFromEuler(new Euler(0.1, 0, -0.078, 'ZXY'))

const STEP = 1 / 120
/** Spring frequencies: loose while handled, firmer on the way home. */
const HELD_PULL = 4
const HOME_PULL = 4.6
const CAN_PULL = 5.2
const CONTACT = 260
const MAX_SPIN = 9
const MAX_DRIFT = 2.4
const MAX_TUMBLE = 1.1

export interface Body {
  home: Vector3
  radius: number
  /** Light things are carried further by the moving air. */
  lightness: number
  offset: Vector3
  velocity: Vector3
  /** Rotation vectors: direction is the axis, length the angle. */
  turn: Vector3
  turnVelocity: Vector3
}

export const tumble = {
  held: false,
  /** Drag not yet applied, in radians, eased out over a few frames. */
  owed: new Vector2(),
  /** How far the can has been turned from its poised pose, and how fast it turns now. */
  turned: new Quaternion(),
  spin: new Vector3(),
  /** Four ingredient groups, then the droplets. */
  bodies: [] as Body[],
  /** True once the can and all ingredients are back at rest. */
  settled: true,
}

const axis = new Vector3()
const away = new Vector3()
const surface = new Vector3()
const force = new Vector3()
const torque = new Vector3()
const pose = new Quaternion()
const step = new Quaternion()
const spheres = [new Vector3(), new Vector3(), new Vector3()]

/** The can as a capsule: base, middle and lid. */
function placeSpheres(orientation: Quaternion) {
  axis.set(0, 1, 0).applyQuaternion(orientation)
  spheres.forEach((sphere, index) => {
    sphere.copy(axis).multiplyScalar((index - 1) * (CAN_HEIGHT / 2 - CAN_RADIUS))
    sphere.y += CAN_Y
  })
}

function createBody(home: Vector3, radius: number, lightness: number): Body {
  // Never touching at rest, however large the model or close the droplet.
  const clearance = Math.min(...spheres.map((sphere, index) => sphere.distanceTo(home) - RADII[index])) - 0.08
  return {
    home,
    radius: Math.min(radius, clearance),
    lightness,
    offset: new Vector3(),
    velocity: new Vector3(),
    turn: new Vector3(),
    turnVelocity: new Vector3(),
  }
}

/** Starts over with everything at rest. */
export function resetTumble({ clusters }: Arrangement) {
  tumble.held = false
  tumble.settled = true
  tumble.owed.set(0, 0)
  tumble.turned.identity()
  tumble.spin.set(0, 0, 0)
  placeSpheres(REST_POSE)
  tumble.bodies = [
    ...clusters.map(({ at, items }) => {
      const reach = Math.max(...items.map((item) => Math.hypot(...(item.at ?? [0, 0, 0])) + item.size / 2))
      return createBody(new Vector3(...at), reach * 0.85, 1)
    }),
    ...DROPLETS.map(([x, y, z, radius]) => createBody(new Vector3(x, y, z), radius + 0.05, 1.7)),
  ]
}

/** Applies a rotation vector (radians) in view space, so no axis ever locks. */
function turnCan(vector: Vector3) {
  const angle = vector.length()
  if (angle < 1e-6) return
  step.setFromAxisAngle(axis.copy(vector).divideScalar(angle), angle)
  tumble.turned.premultiply(step).normalize()
}

/** The shortest way back to rest, as a rotation vector. Returns its angle. */
function readTurned(target: Vector3) {
  const { x, y, z, w } = tumble.turned
  const sign = w < 0 ? -1 : 1
  target.set(x * sign, y * sign, z * sign)
  const sine = target.length()
  const angle = 2 * Math.atan2(sine, Math.abs(w))
  target.multiplyScalar(sine > 1e-6 ? angle / sine : 2)
  return angle
}

function moveBody(body: Body, breeze: number) {
  const { home, offset, velocity, turn, turnVelocity } = body
  const pull = tumble.held ? HELD_PULL : HOME_PULL
  force.copy(offset).multiplyScalar(-pull * pull).addScaledVector(velocity, -2 * pull)
  torque.copy(turn).multiplyScalar(-pull * pull).addScaledVector(turnVelocity, -2 * pull)

  // Air dragged around by the spinning can: mostly outward, a little along with it.
  if (breeze > 0) {
    away.copy(home).setY(home.y - CAN_Y)
    const gust = (breeze * body.lightness) / (1 + away.length() * 0.12)
    surface.crossVectors(tumble.spin, away)
    force.addScaledVector(away.normalize(), tumble.spin.length() * gust)
    force.addScaledVector(surface, gust * 0.13)
    torque.addScaledVector(tumble.spin, gust * 0.55)
  }

  for (let index = 0; index < spheres.length; index++) {
    const sphere = spheres[index]
    away.copy(home).add(offset).sub(sphere)
    const distance = away.length()
    const depth = RADII[index] + body.radius - distance
    if (depth <= 0 || distance < 1e-4) continue
    away.divideScalar(distance)
    force.addScaledVector(away, depth * CONTACT)
    // The metal's own movement at the contact drags the ingredient along and rolls it.
    surface.copy(sphere).setY(sphere.y - CAN_Y).addScaledVector(away, CAN_RADIUS)
    surface.crossVectors(tumble.spin, surface)
    force.addScaledVector(surface, 5)
    torque.addScaledVector(surface.cross(away), -4.5)
  }

  velocity.addScaledVector(force, STEP)
  offset.addScaledVector(velocity, STEP).clampLength(0, MAX_DRIFT)
  turnVelocity.addScaledVector(torque, STEP)
  turn.addScaledVector(turnVelocity, STEP).clampLength(0, MAX_TUMBLE)
}

let remainder = 0
const vector = new Vector3()

/** Advances the whole scene. `calm` leaves out the air, for reduced motion. */
export function stepTumble(delta: number, calm: boolean) {
  const { owed, spin, bodies } = tumble

  if (tumble.held) {
    const share = 1 - Math.exp(-delta * 24)
    vector.set(owed.y * share, owed.x * share, 0)
    owed.multiplyScalar(1 - share)
    turnCan(vector)
    spin.lerp(vector.divideScalar(Math.max(delta, 1e-3)), 1 - Math.exp(-delta * 18)).clampLength(0, MAX_SPIN)
  }

  remainder = Math.min(remainder + delta, 0.05)
  const breeze = calm ? 0 : tumble.held ? 1.15 : 0.4
  while (remainder >= STEP) {
    remainder -= STEP
    if (!tumble.held) {
      // Critically damped: it carries the throw, then eases home without a wobble.
      readTurned(vector)
      spin.multiplyScalar(1 - 2 * CAN_PULL * STEP).addScaledVector(vector, -CAN_PULL * CAN_PULL * STEP)
      turnCan(vector.copy(spin).multiplyScalar(STEP))
    }
    placeSpheres(pose.multiplyQuaternions(tumble.turned, REST_POSE))
    for (const body of bodies) moveBody(body, breeze)
  }

  tumble.settled =
    !tumble.held && readTurned(vector) < 0.09 && bodies.slice(0, 4).every(({ offset, turn }) => offset.length() < 0.05 && turn.length() < 0.07)
}

/** The can's current orientation, before its idle sway. */
export const getCanPose = (target: Quaternion) => target.multiplyQuaternions(tumble.turned, REST_POSE)

/** Turns a rotation vector into a quaternion. */
export function toQuaternion(turn: Vector3, target: Quaternion) {
  const angle = turn.length()
  return angle < 1e-5 ? target.identity() : target.setFromAxisAngle(axis.copy(turn).divideScalar(angle), angle)
}
