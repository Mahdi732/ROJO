import { Quaternion, Vector3 } from 'three'

/**
 * Rolling, tumbling, piling cans. A small position-based rigid-body solver in
 * metres and seconds: every can is a cylinder against flat faces and a capsule
 * against other cans and rounded edges. Many tiny substeps keep piles quiet
 * without an engine, and cans that stop moving go to sleep.
 *
 * What the cans are in is up to the subclass: it finds the faces and edges a
 * can touches, and tells how fast each of them is moving.
 */
export const CAN = { radius: 0.033, half: 0.073 }

export const STEP = 1 / 480
const MAX_SUBSTEPS = 18
const GRAVITY = -9.81
const FRICTION = 0.6
const BOUNCE = 0.24
/** Capsule half length against other cans: between the inscribed and enclosing shape. */
const CAPSULE = 0.046
const MAX_SPEED = 2.6

const INVERSE_AXIAL = 2 / CAN.radius ** 2
const INVERSE_ACROSS = 12 / (3 * CAN.radius ** 2 + (2 * CAN.half) ** 2)

export interface Body {
  position: Vector3
  rotation: Quaternion
  velocity: Vector3
  spin: Vector3
  axis: Vector3
  lastPosition: Vector3
  lastRotation: Quaternion
  asleep: boolean
  calm: number
  /** Held in place: others bump into it, but it never gives way or wakes. */
  fixed: boolean
}

export function createBody(position: Vector3, rotation: Quaternion): Body {
  return {
    position,
    rotation,
    velocity: new Vector3(),
    spin: new Vector3(),
    axis: new Vector3(0, 1, 0).applyQuaternion(rotation),
    lastPosition: position.clone(),
    lastRotation: rotation.clone(),
    asleep: false,
    calm: 0,
    fixed: false,
  }
}

interface Contact {
  a: Body
  b: Body | null
  /** Contact arms from each center, and the normal pointing towards `a`. */
  armA: Vector3
  armB: Vector3
  normal: Vector3
  /** Velocity of the wall touched; zero for the floor. */
  surface: Vector3
  push: number
  approach: number
}

const v1 = new Vector3()
const v2 = new Vector3()
const v3 = new Vector3()
const v4 = new Vector3()
const turned = new Vector3()
const armA = new Vector3()
const armB = new Vector3()
const a0 = new Vector3()
const a1 = new Vector3()
const b0 = new Vector3()
const b1 = new Vector3()
const dq = new Quaternion()
const edge = new Vector3()
const flat = new Vector3()
const across = new Vector3()

/** The contact being worked on, filled in by the subclass: direction out of the surface, and the surface's velocity. */
export const normal = new Vector3()
export const wallSpeed = new Vector3()
/** Results of `closest`. */
export const onA = new Vector3()
export const onB = new Vector3()

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Closest points between two segments, written to `onA` and `onB`. */
export function closest(p0: Vector3, p1: Vector3, q0: Vector3, q1: Vector3) {
  const d1 = v1.subVectors(p1, p0)
  const d2 = v2.subVectors(q1, q0)
  const r = v3.subVectors(p0, q0)
  const a = d1.lengthSq()
  const e = d2.lengthSq()
  const f = d2.dot(r)
  const c = d1.dot(r)
  const b = d1.dot(d2)
  const denominator = a * e - b * b
  // Parallel cans touch along a line: take the middle of the overlap, or they would seesaw.
  let s: number
  if (denominator > 1e-3 * a * e) s = clamp01((b * f - c * e) / denominator)
  else {
    const from = clamp01(-c / a)
    const to = clamp01((b - c) / a)
    s = (from + to) / 2
  }
  let t = (b * s + f) / e
  if (t < 0 || t > 1) {
    t = clamp01(t)
    s = clamp01((b * t - c) / a)
  }
  onA.copy(p0).addScaledVector(d1, s)
  onB.copy(q0).addScaledVector(d2, t)
}

/** Applies the inverse inertia of a solid cylinder. */
function byInertia(body: Body, vector: Vector3, target: Vector3) {
  const along = body.axis.dot(vector) * (INVERSE_AXIAL - INVERSE_ACROSS)
  return target.copy(vector).multiplyScalar(INVERSE_ACROSS).addScaledVector(body.axis, along)
}

/** How easily `body` gives way to a push at `arm` along `direction`. */
function yielding(body: Body, arm: Vector3, direction: Vector3) {
  if (body.asleep) return 0
  v4.crossVectors(arm, direction)
  return 1 + byInertia(body, v4, turned).dot(v4)
}

function rotate(body: Body, angle: Vector3) {
  const { rotation } = body
  dq.set(angle.x, angle.y, angle.z, 0).multiply(rotation)
  rotation.set(rotation.x + dq.x / 2, rotation.y + dq.y / 2, rotation.z + dq.z / 2, rotation.w + dq.w / 2).normalize()
  body.axis.set(0, 1, 0).applyQuaternion(rotation)
}

function shift(body: Body, arm: Vector3, direction: Vector3, amount: number) {
  if (body.asleep) return
  body.position.addScaledVector(direction, amount)
  v4.crossVectors(arm, direction).multiplyScalar(amount)
  rotate(body, byInertia(body, v4, turned))
}

function kick(body: Body, arm: Vector3, direction: Vector3, amount: number) {
  if (body.asleep) return
  body.velocity.addScaledVector(direction, amount)
  v4.crossVectors(arm, direction).multiplyScalar(amount)
  body.spin.add(byInertia(body, v4, turned))
}

const speedAt = (body: Body, arm: Vector3, target: Vector3) =>
  target.crossVectors(body.spin, arm).add(body.velocity)

export abstract class CanSolver<B extends Body, Face extends string> {
  /** The cans taking part this frame. */
  protected active: B[] = []
  private contacts: Contact[] = []
  private used = 0
  private remainder = 0
  private near: B[] = []

  /** Runs before every substep, to move whatever moves on its own. */
  protected abstract prepare(): void
  /** Extra acceleration for one can, on top of gravity. */
  protected abstract urge(body: B): void
  /** Finds everything but other cans that this one touches, through `pressFlat` and `touch`. */
  protected abstract meet(body: B): void
  /** How far a point is behind a face; 0 or less when it is not. */
  protected abstract depthAt(face: Face, side: number, world: Vector3): number
  /** Writes the velocity of a face at a point to `wallSpeed`. */
  protected abstract surfaceAt(face: Face, world: Vector3): void
  /** Rolling resistance and limits, after every substep. */
  protected abstract dampen(body: B): void

  protected rouse(body: B) {
    if (!body.asleep || body.fixed) return
    body.asleep = false
    body.calm = 0
    body.lastPosition.copy(body.position)
    body.lastRotation.copy(body.rotation)
  }

  /** Moves the active cans on. `awake` is false when there is nothing to do. */
  protected simulate(delta: number, awake: boolean) {
    this.remainder += delta
    if (!awake) {
      this.remainder = 0
      return
    }
    this.findNeighbors()
    let substeps = 0
    while (this.remainder >= STEP) {
      this.remainder -= STEP
      if (substeps++ < MAX_SUBSTEPS) this.substep()
    }
  }

  /** Pairs close enough to touch this frame, flattened to avoid garbage. */
  private findNeighbors() {
    const { active, near } = this
    near.length = 0
    const range = 2 * (CAPSULE + CAN.radius) + 0.05
    for (let i = 0; i < active.length; i++) {
      const a = active[i]
      for (let j = i + 1; j < active.length; j++) {
        const b = active[j]
        if (a.asleep && b.asleep) continue
        if (a.position.distanceToSquared(b.position) < range * range) near.push(a, b)
      }
    }
  }

  private substep() {
    const { active, near } = this
    this.used = 0
    this.prepare()
    for (const body of active) {
      if (body.asleep) continue
      const { position, rotation, velocity, spin } = body
      velocity.y += GRAVITY * STEP
      this.urge(body)
      velocity.clampLength(0, MAX_SPEED)
      body.lastPosition.copy(position)
      body.lastRotation.copy(rotation)
      position.addScaledVector(velocity, STEP)
      rotate(body, v3.copy(spin).multiplyScalar(STEP))
    }

    wallSpeed.set(0, 0, 0)
    for (let index = 0; index < near.length; index += 2) {
      const a = near[index]
      const b = near[index + 1]
      if (a.asleep && b.asleep) continue
      a0.copy(a.position).addScaledVector(a.axis, -CAPSULE)
      a1.copy(a.position).addScaledVector(a.axis, CAPSULE)
      b0.copy(b.position).addScaledVector(b.axis, -CAPSULE)
      b1.copy(b.position).addScaledVector(b.axis, CAPSULE)
      closest(a0, a1, b0, b1)
      this.touch(a, b, CAN.radius, CAN.radius)
    }
    for (const body of active) if (!body.asleep) this.meet(body)

    for (const body of active) {
      if (body.asleep) continue
      const { position, rotation, velocity, spin, lastPosition, lastRotation } = body
      velocity.subVectors(position, lastPosition).divideScalar(STEP)
      dq.copy(lastRotation).conjugate().premultiply(rotation)
      spin.set(dq.x, dq.y, dq.z).multiplyScalar((dq.w < 0 ? -2 : 2) / STEP)
    }
    for (let index = 0; index < this.used; index++) this.respond(this.contacts[index])
    for (const body of active) if (!body.asleep) this.dampen(body)
  }

  /** Two round shapes whose closest axis points are in `onA` and `onB`. */
  protected touch(a: Body, b: Body | null, radiusA: number, radiusB: number) {
    normal.subVectors(onA, onB)
    const distance = normal.length()
    const depth = radiusA + radiusB - distance
    if (depth <= 0 || distance < 1e-6) return
    normal.divideScalar(distance)
    armA.copy(onA).addScaledVector(normal, -radiusA).sub(a.position)
    if (b) armB.copy(onB).addScaledVector(normal, radiusB).sub(b.position)
    this.solve(a, b, depth)
  }

  private pressEdge(body: Body, face: Face, side: number) {
    const depth = this.depthAt(face, side, edge)
    if (depth <= 0) return
    this.surfaceAt(face, edge)
    this.solve(body, null, depth, armA.subVectors(edge, body.position))
  }

  /** One end of the can, centered at `center`, against a flat face with `normal`. */
  protected pressFlat(body: Body, center: Vector3, face: Face, side = 1) {
    const facing = normal.dot(body.axis)
    if (Math.abs(facing) > 0.985) {
      // Standing on end: three points around the edge keep it upright.
      flat.set(1, 0, 0).applyQuaternion(body.rotation)
      across.crossVectors(body.axis, flat)
      for (let index = 0; index < 3; index++) {
        const angle = (index * Math.PI * 2) / 3
        edge
          .copy(center)
          .addScaledVector(flat, Math.cos(angle) * CAN.radius)
          .addScaledVector(across, Math.sin(angle) * CAN.radius)
        this.pressEdge(body, face, side)
      }
      return
    }
    v1.copy(normal).addScaledVector(body.axis, -facing).normalize()
    edge.copy(center).addScaledVector(v1, -CAN.radius)
    this.pressEdge(body, face, side)
  }

  /** Pushes two bodies apart along `normal`, with friction holding the surfaces together. */
  private solve(a: Body, b: Body | null, depth: number, arm = armA) {
    if (a.asleep || b?.asleep) this.stir(a, b)
    const give = yielding(a, arm, normal) + (b ? yielding(b, armB, normal) : 0)
    if (give === 0) return
    let contact = this.contacts[this.used]
    if (!contact) {
      contact = { a, b, armA: new Vector3(), armB: new Vector3(), normal: new Vector3(), surface: new Vector3(), push: 0, approach: 0 }
      this.contacts.push(contact)
    }
    this.used++
    contact.a = a
    contact.b = b
    contact.armA.copy(arm)
    contact.armB.copy(armB)
    contact.normal.copy(normal)
    contact.surface.copy(wallSpeed)
    speedAt(a, arm, v3).sub(wallSpeed)
    if (b) v3.sub(speedAt(b, armB, v2))
    contact.approach = v3.dot(normal)
    contact.push = Math.min(depth, 0.012) / give
    shift(a, contact.armA, contact.normal, contact.push)
    if (b) shift(b, contact.armB, contact.normal, -contact.push)

    // Static friction: undo any slip since the last substep, if the grip allows it.
    const slip = v3.set(0, 0, 0)
    this.addTravel(a, contact.armA, slip, 1)
    if (b) this.addTravel(b, contact.armB, slip, -1)
    else slip.addScaledVector(contact.surface, -STEP)
    slip.addScaledVector(contact.normal, -slip.dot(contact.normal))
    const length = slip.length()
    if (length < 1e-9) return
    slip.divideScalar(-length)
    const direction = onB.copy(slip)
    const hold = length / (yielding(a, contact.armA, direction) + (b ? yielding(b, contact.armB, direction) : 0))
    if (hold > FRICTION * contact.push) return
    shift(a, contact.armA, direction, hold)
    if (b) shift(b, contact.armB, direction, -hold)
  }

  private addTravel(body: Body, arm: Vector3, target: Vector3, sign: number) {
    if (body.asleep) return
    dq.copy(body.rotation).conjugate()
    const before = v2.copy(arm).applyQuaternion(dq).applyQuaternion(body.lastRotation).add(body.lastPosition)
    target.addScaledVector(body.position, sign).addScaledVector(arm, sign).addScaledVector(before, -sign)
  }

  /** A moving can wakes a sleeping one it runs into. */
  private stir(a: Body, b: Body | null) {
    if (!b) return
    const [sleeper, mover] = a.asleep ? [a, b] : [b, a]
    if (sleeper.fixed || mover.asleep || mover.velocity.lengthSq() < 0.09 ** 2) return
    sleeper.asleep = false
    sleeper.calm = 0
    sleeper.lastPosition.copy(sleeper.position)
    sleeper.lastRotation.copy(sleeper.rotation)
  }

  /** Velocity pass: sliding friction, bounce, and no speed gained from being pushed apart. */
  private respond({ a, b, armA: arm, armB: other, normal: along, surface, push, approach }: Contact) {
    speedAt(a, arm, v3).sub(surface)
    if (b) v3.sub(speedAt(b, other, v2))
    const speed = v3.dot(along)
    const slide = onA.copy(v3).addScaledVector(along, -speed)
    const sliding = slide.length()
    if (sliding > 1e-6) {
      slide.divideScalar(-sliding)
      const give = yielding(a, arm, slide) + (b ? yielding(b, other, slide) : 0)
      const amount = Math.min((FRICTION * push) / STEP, sliding / give)
      kick(a, arm, slide, amount)
      if (b) kick(b, other, slide, -amount)
    }
    const target = approach < -0.3 ? -BOUNCE * approach : 0
    const give = yielding(a, arm, along) + (b ? yielding(b, other, along) : 0)
    if (give === 0) return
    const amount = (target - speed) / give
    kick(a, arm, along, amount)
    if (b) kick(b, other, along, -amount)
  }

  protected rest(body: B, delta: number) {
    if (body.asleep) return
    const still = body.velocity.lengthSq() < 0.03 ** 2 && body.spin.lengthSq() < 0.6 ** 2
    // A can that only trembles in place gets there too, just later.
    const slow = body.velocity.lengthSq() < 0.09 ** 2 && body.spin.lengthSq() < 2 ** 2
    body.calm = still ? body.calm + delta : slow ? body.calm + delta * 0.2 : 0
    if (body.calm < 0.3) return
    body.asleep = true
    body.velocity.set(0, 0, 0)
    body.spin.set(0, 0, 0)
  }
}
