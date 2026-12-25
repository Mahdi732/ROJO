import { Quaternion, Vector3 } from 'three'

/**
 * Cans tumbling into, and over the edge of, the shopping basket. A small
 * position-based rigid-body solver in metres and seconds: every can is a
 * cylinder against the floor and walls, and a capsule against other cans and
 * the basket's rounded rim. Many tiny substeps keep the pile quiet without an
 * engine, and cans that stop moving go to sleep.
 */
export const CAN = { radius: 0.033, half: 0.073 }

/** Inner hull of ROJO_Basket.glb: half extents at the floor, widening up to the throat. */
const FLOOR = 0.006
const BASE = [0.173, 0.103] as const
const SLOPE = 0.023 / 0.17
const THROAT = 0.176
const RIM_TOP = 0.2
/** The rolled rim as a fat rounded bar; everything below it is wall. */
const RIM = 0.013
const RIM_Y = RIM_TOP - RIM
const WALL = 0.005
const RIM_AT = [0.196 + RIM, 0.126 + RIM] as const

const STEP = 1 / 480
/** Seconds between falling cans. */
const STAGGER = 0.115
const MAX_SUBSTEPS = 18
const GRAVITY = -9.81
const FRICTION = 0.6
const BOUNCE = 0.24
/** Capsule half length against other cans: between the inscribed and enclosing shape. */
const CAPSULE = 0.046
/** Cans in the basket from which new ones slide off the pile. */
const FULL = 14
/** Loose cans slow down before they roll out of the picture. */
const MAX_ROLL = 0.55
const REACH = [0.255, 0.19] as const

const INVERSE_AXIAL = 2 / CAN.radius ** 2
const INVERSE_ACROSS = 12 / (3 * CAN.radius ** 2 + (2 * CAN.half) ** 2)

export interface Body {
  key: number
  /** Index into FLAVORS. */
  flavor: number
  position: Vector3
  rotation: Quaternion
  velocity: Vector3
  spin: Vector3
  axis: Vector3
  lastPosition: Vector3
  lastRotation: Quaternion
  asleep: boolean
  calm: number
  /** 1 is solid. Falls to 0 while the can is lifted out. */
  fade: number
  leaving: boolean
}

interface Contact {
  a: Body
  b: Body | null
  /** Contact arms from each center, and the normal pointing towards `a`. */
  armA: Vector3
  armB: Vector3
  normal: Vector3
  push: number
  approach: number
}

const v1 = new Vector3()
const v2 = new Vector3()
const v3 = new Vector3()
const v4 = new Vector3()
const turned = new Vector3()
const cap = new Vector3()
const point = new Vector3()
const normal = new Vector3()
const armA = new Vector3()
const armB = new Vector3()
const onA = new Vector3()
const onB = new Vector3()
const a0 = new Vector3()
const a1 = new Vector3()
const b0 = new Vector3()
const b1 = new Vector3()
const dq = new Quaternion()

const innerX = (y: number) => BASE[0] + SLOPE * (Math.min(y, THROAT) - FLOOR)
const innerZ = (y: number) => BASE[1] + SLOPE * (Math.min(y, THROAT) - FLOOR)

/** Rim bars, then the four corner posts. */
const BARS: readonly (readonly [Vector3, Vector3, number])[] = [
  ...[-1, 1].map((side) => [
    new Vector3(-RIM_AT[0], RIM_Y, side * RIM_AT[1]),
    new Vector3(RIM_AT[0], RIM_Y, side * RIM_AT[1]),
    RIM,
  ] as const),
  ...[-1, 1].map((side) => [
    new Vector3(side * RIM_AT[0], RIM_Y, -RIM_AT[1]),
    new Vector3(side * RIM_AT[0], RIM_Y, RIM_AT[1]),
    RIM,
  ] as const),
  ...[-1, 1].flatMap((x) =>
    [-1, 1].map((z) => [
      new Vector3(x * (innerX(0) + 0.004), 0, z * (innerZ(0) + 0.004)),
      new Vector3(x * (innerX(THROAT) + 0.004), THROAT, z * (innerZ(THROAT) + 0.004)),
      0.008,
    ] as const),
  ),
]

const clamp01 = (value: number) => Math.min(1, Math.max(0, value))

/** Closest points between two segments, written to `onA` and `onB`. */
function closest(p0: Vector3, p1: Vector3, q0: Vector3, q1: Vector3) {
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

export class BasketPhysics {
  bodies: Body[] = []
  /** Cans about to fall, one after another. */
  private queue: number[] = []
  private pause = 0
  private contacts: Contact[] = []
  private used = 0
  private remainder = 0
  private nextKey = 0
  private near: [Body, Body][] = []

  /** Cans lying outside the basket. */
  get spilled() {
    return this.bodies.filter((body) => !body.leaving && this.isOutside(body)).length
  }

  /** Cans still waiting, falling or rolling. */
  get busy() {
    return this.queue.length > 0 || this.bodies.some((body) => !body.asleep)
  }

  private isOutside({ position: { x, y, z } }: Body) {
    return y < RIM_TOP && (Math.abs(x) > RIM_AT[0] || Math.abs(z) > RIM_AT[1])
  }

  drop(flavor: number) {
    this.queue.push(flavor)
  }

  private release(flavor: number) {
    const crowd = this.bodies.filter((body) => !body.leaving && !this.isOutside(body)).length
    // Over a full basket cans land off-center, towards the front and sides, and slide off the pile.
    const full = crowd >= FULL
    // The first can too many always goes over; after that, some still find a place on top.
    const over = full && (this.spilled === 0 || Math.random() < 0.15)
    const side = Math.random() < 0.5 ? -1 : 1
    const lean = full ? 0.9 : 0.03 + Math.random() * 0.2
    const heading = Math.random() * Math.PI * 2
    const x = full ? side * ((over ? 0.145 : 0.07) + Math.random() * 0.08) : (Math.random() - 0.5) * 0.28
    const z = full ? 0.03 + Math.random() * 0.06 : (Math.random() - 0.5) * 0.13
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(Math.cos(heading), 0, Math.sin(heading)), lean)
    rotation.multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), (Math.random() - 0.5) * 1.6))
    const position = new Vector3(x, 0.56, z)
    this.bodies.push({
      key: this.nextKey++,
      flavor,
      position,
      rotation,
      velocity: new Vector3(full ? side * (over ? 0.3 : 0.2) : 0, -0.9, full ? (over ? 0.3 : 0.2) : 0),
      spin: new Vector3((Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 1.5),
      axis: new Vector3(0, 1, 0).applyQuaternion(rotation),
      lastPosition: position.clone(),
      lastRotation: rotation.clone(),
      asleep: false,
      calm: 0,
      fade: 0,
      leaving: false,
    })
  }

  /** Lifts out one can of a flavor: a loose one if possible, else the topmost. */
  take(flavor: number) {
    const waiting = this.queue.lastIndexOf(flavor)
    if (waiting >= 0) {
      this.queue.splice(waiting, 1)
      return
    }
    let pick: Body | undefined
    let best = -Infinity
    for (const body of this.bodies) {
      if (body.leaving || body.flavor !== flavor) continue
      const score = body.position.y + (this.isOutside(body) ? 1 : 0)
      if (score > best) [best, pick] = [score, body]
    }
    if (!pick) return
    pick.leaving = true
    pick.asleep = true
    pick.velocity.set(0, 0, 0)
    this.wake()
  }

  count(flavor: number) {
    const standing = this.bodies.filter((body) => !body.leaving && body.flavor === flavor).length
    return standing + this.queue.filter((waiting) => waiting === flavor).length
  }

  private wake() {
    for (const body of this.bodies) {
      if (body.leaving) continue
      body.asleep = false
      body.calm = 0
    }
  }

  /** Runs ahead to the settled pile, for reduced motion. */
  settle() {
    for (let second = 0; second < 14 && this.busy; second += 1 / 30) this.advance(1 / 30)
    for (const body of this.bodies) body.fade = 1
  }

  advance(delta: number) {
    this.pause -= delta
    if (this.pause <= 0) {
      const next = this.queue.shift()
      if (next !== undefined) {
        this.release(next)
        this.pause = STAGGER
      }
    }
    for (const body of this.bodies) {
      if (body.leaving) {
        body.velocity.y = Math.min(0.7, body.velocity.y + delta * 3)
        body.position.addScaledVector(body.velocity, delta)
        body.fade -= delta * 3
      } else body.fade = Math.min(1, body.fade + delta * 7)
    }
    this.bodies = this.bodies.filter((body) => !body.leaving || body.fade > 0)

    this.remainder += delta
    const active = this.bodies.filter((body) => !body.leaving)
    if (active.every((body) => body.asleep)) {
      this.remainder = 0
      return
    }
    this.findNeighbors(active)
    let substeps = 0
    while (this.remainder >= STEP) {
      this.remainder -= STEP
      if (substeps++ < MAX_SUBSTEPS) this.substep(active)
    }
    for (const body of active) this.rest(body, delta)
  }

  private findNeighbors(active: Body[]) {
    this.near.length = 0
    const range = 2 * (CAPSULE + CAN.radius) + 0.05
    for (let i = 0; i < active.length; i++) {
      for (let j = i + 1; j < active.length; j++) {
        const [a, b] = [active[i], active[j]]
        if (a.asleep && b.asleep) continue
        if (a.position.distanceToSquared(b.position) < range * range) this.near.push([a, b])
      }
    }
  }

  private substep(active: Body[]) {
    this.used = 0
    for (const body of active) {
      if (body.asleep) continue
      const { position, rotation, velocity, spin } = body
      velocity.y += GRAVITY * STEP
      body.lastPosition.copy(position)
      body.lastRotation.copy(rotation)
      position.addScaledVector(velocity, STEP)
      rotate(body, v3.copy(spin).multiplyScalar(STEP))
    }

    for (const [a, b] of this.near) {
      if (a.asleep && b.asleep) continue
      a0.copy(a.position).addScaledVector(a.axis, -CAPSULE)
      a1.copy(a.position).addScaledVector(a.axis, CAPSULE)
      b0.copy(b.position).addScaledVector(b.axis, -CAPSULE)
      b1.copy(b.position).addScaledVector(b.axis, CAPSULE)
      closest(a0, a1, b0, b1)
      this.touch(a, b, CAN.radius, CAN.radius)
    }
    for (const body of active) if (!body.asleep) this.meetBasket(body)

    for (const body of active) {
      if (body.asleep) continue
      const { position, rotation, velocity, spin, lastPosition, lastRotation } = body
      velocity.subVectors(position, lastPosition).divideScalar(STEP)
      dq.copy(lastRotation).conjugate().premultiply(rotation)
      spin.set(dq.x, dq.y, dq.z).multiplyScalar((dq.w < 0 ? -2 : 2) / STEP)
    }
    for (let index = 0; index < this.used; index++) this.respond(this.contacts[index])

    for (const body of active) {
      if (body.asleep) continue
      // Rolling resistance on the floor, and stronger still near the edge of the picture.
      const { x, y, z } = body.position
      const outside = this.isOutside(body)
      const loose = outside && y < CAN.half
      const pace = Math.hypot(body.velocity.x, body.velocity.z)
      if (outside && pace > MAX_ROLL) {
        body.velocity.x *= MAX_ROLL / pace
        body.velocity.z *= MAX_ROLL / pace
      }
      const strayed = Math.max(0, Math.abs(x) - REACH[0], z - REACH[1], -z - REACH[1])
      const drag = loose ? 3.2 + strayed * 420 : 0.35
      body.velocity.multiplyScalar(1 - Math.min(0.5, drag * STEP))
      body.spin.multiplyScalar(1 - Math.min(0.5, (drag + 0.5) * STEP))
    }
  }

  /** Two round shapes whose closest axis points are in `onA` and `onB`. */
  private touch(a: Body, b: Body | null, radiusA: number, radiusB: number) {
    normal.subVectors(onA, onB)
    const distance = normal.length()
    const depth = radiusA + radiusB - distance
    if (depth <= 0 || distance < 1e-6) return
    normal.divideScalar(distance)
    armA.copy(onA).addScaledVector(normal, -radiusA).sub(a.position)
    if (b) armB.copy(onB).addScaledVector(normal, radiusB).sub(b.position)
    this.solve(a, b, depth)
  }

  /** The can's edge against a flat surface: `depthAt` says how far a point is behind it. */
  private pressFlat(body: Body, center: Vector3, depthAt: (p: Vector3) => number) {
    const facing = normal.dot(body.axis)
    if (Math.abs(facing) > 0.985) {
      // Standing on end: three points around the edge keep it upright.
      const flat = v1.set(1, 0, 0).applyQuaternion(body.rotation)
      const across = v2.crossVectors(body.axis, flat)
      const points = [0, 1, 2].map((index) => {
        const angle = (index * Math.PI * 2) / 3
        return center
          .clone()
          .addScaledVector(flat, Math.cos(angle) * CAN.radius)
          .addScaledVector(across, Math.sin(angle) * CAN.radius)
      })
      for (const edge of points) {
        const depth = depthAt(edge)
        if (depth > 0) this.solve(body, null, depth, armA.subVectors(edge, body.position))
      }
      return
    }
    v1.copy(normal).addScaledVector(body.axis, -facing).normalize()
    point.copy(center).addScaledVector(v1, -CAN.radius)
    const depth = depthAt(point)
    if (depth > 0) this.solve(body, null, depth, armA.subVectors(point, body.position))
  }

  private meetBasket(body: Body) {
    for (const end of [-1, 1]) {
      cap.copy(body.position).addScaledVector(body.axis, end * CAN.half)
      const inside = Math.abs(cap.x) < RIM_AT[0] && Math.abs(cap.z) < RIM_AT[1]
      const ground = inside ? FLOOR : 0
      if (cap.y < ground + CAN.radius + 0.002) {
        normal.set(0, 1, 0)
        this.pressFlat(body, cap, (p) => ground - p.y)
      }
      if (cap.y > RIM_TOP + CAN.radius) continue
      if (inside) {
        const lean = Math.hypot(1, SLOPE)
        if (Math.abs(cap.x) > 0.12) {
          const side = Math.sign(cap.x)
          normal.set(-side, SLOPE, 0).divideScalar(lean)
          this.pressFlat(body, cap, (p) => (p.y > RIM_Y ? 0 : (side * p.x - innerX(p.y)) / lean))
        }
        if (Math.abs(cap.z) > 0.05) {
          const side = Math.sign(cap.z)
          normal.set(0, SLOPE, -side).divideScalar(lean)
          this.pressFlat(body, cap, (p) => (p.y > RIM_Y ? 0 : (side * p.z - innerZ(p.y)) / lean))
        }
      } else {
        const gapX = Math.abs(cap.x) - innerX(cap.y) - WALL
        const gapZ = Math.abs(cap.z) - innerZ(cap.y) - WALL
        if (Math.max(gapX, gapZ) > CAN.radius) continue
        const [acrossX, side] = gapX > gapZ ? [true, Math.sign(cap.x)] : [false, Math.sign(cap.z)]
        normal.set(acrossX ? side : 0, 0, acrossX ? 0 : side)
        this.pressFlat(body, cap, (p) => {
          if (p.y > RIM_Y) return 0
          const x = innerX(p.y) + WALL - Math.abs(p.x)
          const z = innerZ(p.y) + WALL - Math.abs(p.z)
          return x > 0 && z > 0 ? Math.min(acrossX ? x : z, 0.01) : 0
        })
      }
    }
    if (body.position.y > RIM_TOP + CAN.half + CAN.radius) return
    for (const [from, to, radius] of BARS) {
      a0.copy(body.position).addScaledVector(body.axis, -0.062)
      a1.copy(body.position).addScaledVector(body.axis, 0.062)
      closest(a0, a1, from, to)
      this.touch(body, null, CAN.radius, radius)
    }
  }

  /** Pushes two bodies apart along `normal`, with friction holding the surfaces together. */
  private solve(a: Body, b: Body | null, depth: number, arm = armA) {
    if (a.asleep || b?.asleep) this.stir(a, b)
    const give = yielding(a, arm, normal) + (b ? yielding(b, armB, normal) : 0)
    if (give === 0) return
    let contact = this.contacts[this.used]
    if (!contact) {
      contact = { a, b, armA: new Vector3(), armB: new Vector3(), normal: new Vector3(), push: 0, approach: 0 }
      this.contacts.push(contact)
    }
    this.used++
    contact.a = a
    contact.b = b
    contact.armA.copy(arm)
    contact.armB.copy(armB)
    contact.normal.copy(normal)
    speedAt(a, arm, v3)
    if (b) v3.sub(speedAt(b, armB, v2))
    contact.approach = v3.dot(normal)
    contact.push = Math.min(depth, 0.012) / give
    shift(a, contact.armA, contact.normal, contact.push)
    if (b) shift(b, contact.armB, contact.normal, -contact.push)

    // Static friction: undo any slip since the last substep, if the grip allows it.
    const slip = v3.set(0, 0, 0)
    this.addTravel(a, contact.armA, slip, 1)
    if (b) this.addTravel(b, contact.armB, slip, -1)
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
    if (mover.asleep || mover.velocity.lengthSq() < 0.09 ** 2) return
    sleeper.asleep = false
    sleeper.calm = 0
    sleeper.lastPosition.copy(sleeper.position)
    sleeper.lastRotation.copy(sleeper.rotation)
  }

  /** Velocity pass: sliding friction, bounce, and no speed gained from being pushed apart. */
  private respond({ a, b, armA: arm, armB: other, normal: along, push, approach }: Contact) {
    speedAt(a, arm, v3)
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

  private rest(body: Body, delta: number) {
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
