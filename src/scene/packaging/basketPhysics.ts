import { Quaternion, Vector3 } from 'three'
import { BasketMotion } from './basketMotion'
import { CAN, CanSolver, closest, createBody, normal, onA, onB, STEP, wallSpeed, type Body } from './canSolver'

/**
 * Cans tumbling into, and over the edge of, the shopping basket.
 *
 * The basket itself moves. Its walls are tested in the basket's own frame, and
 * every contact knows how fast the wall under it is travelling, so slosh,
 * centrifugal push and spills follow from the motion instead of being faked.
 */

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

/** Seconds between falling cans. */
const STAGGER = 0.115
/** Cans in the basket from which new ones slide off the pile. */
const FULL = 14
/** Loose cans slow down before they roll out of the picture. */
const MAX_ROLL = 0.7
const REACH = [0.29, 0.26] as const
/** How much harder than real life a jolt of the basket hits the cans in it. */
const JOLT = 0.35

interface BasketCan extends Body {
  key: number
  /** Index into FLAVORS. */
  flavor: number
  /** 1 is solid. Falls to 0 while the can is lifted out. */
  fade: number
  leaving: boolean
  /** Which side of the walls it is on. Only changes above the rim, so nothing passes through. */
  inside: boolean
}

const point = new Vector3()
const cap = new Vector3()
const capLocal = new Vector3()
const a0 = new Vector3()
const a1 = new Vector3()
const local = new Vector3()
const localAxis = new Vector3()
const jolt = new Vector3()

/** What a can's edge can be pressed against. All but the ground move with the basket. */
type Face = 'ground' | 'floor' | 'wallX' | 'wallZ' | 'outerX' | 'outerZ'
const LEAN = Math.hypot(1, SLOPE)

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

export class BasketPhysics extends CanSolver<BasketCan, Face> {
  readonly basket = new BasketMotion()
  bodies: BasketCan[] = []
  /** Cans about to fall, one after another. */
  private queue: number[] = []
  private pause = 0
  private nextKey = 0

  /** Cans lying outside the basket. */
  get spilled() {
    let count = 0
    for (const body of this.bodies) if (!body.leaving && !body.inside) count++
    return count
  }

  /** Anything still waiting, falling, rolling or being shaken. */
  get busy() {
    if (this.queue.length > 0 || this.basket.moving) return true
    for (const body of this.bodies) if (!body.asleep || body.fade < 1) return true
    return false
  }

  drop(flavor: number) {
    this.queue.push(flavor)
  }

  private release(flavor: number) {
    const crowd = this.bodies.filter((body) => !body.leaving && body.inside).length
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
    // Aimed at the basket wherever it has been turned to.
    const position = new Vector3(x, 0, z).applyQuaternion(this.basket.rotation).add(this.basket.position).setY(0.56)
    const velocity = new Vector3(full ? side * (over ? 0.3 : 0.2) : 0, 0, full ? (over ? 0.3 : 0.2) : 0)
    velocity.applyQuaternion(this.basket.rotation).setY(-0.9)
    const body = createBody(position, rotation)
    body.velocity.copy(velocity)
    body.spin.set((Math.random() - 0.5) * 1.5, (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 1.5)
    this.bodies.push({ ...body, key: this.nextKey++, flavor, fade: 0, leaving: false, inside: true })
  }

  /** Lifts out one can of a flavor: a loose one if possible, else the topmost. */
  take(flavor: number) {
    const waiting = this.queue.lastIndexOf(flavor)
    if (waiting >= 0) {
      this.queue.splice(waiting, 1)
      return
    }
    let pick: BasketCan | undefined
    let best = -Infinity
    for (const body of this.bodies) {
      if (body.leaving || body.flavor !== flavor) continue
      const score = body.position.y + (body.inside ? 0 : 1)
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
    let gone = false
    for (const body of this.bodies) {
      if (body.leaving) {
        body.velocity.y = Math.min(0.7, body.velocity.y + delta * 3)
        body.position.addScaledVector(body.velocity, delta)
        body.fade -= delta * 3
        gone ||= body.fade <= 0
      } else body.fade = Math.min(1, body.fade + delta * 7)
    }
    if (gone) this.bodies = this.bodies.filter((body) => !body.leaving || body.fade > 0)

    this.basket.steer(delta)
    const { active } = this
    active.length = 0
    let awake = this.basket.moving
    for (const body of this.bodies) {
      if (body.leaving) continue
      active.push(body)
      if (this.basket.moving) this.rouse(body)
      if (!body.asleep) awake = true
    }
    this.simulate(delta, awake)
    if (!awake) return
    if (!this.basket.moving) for (const body of active) this.rest(body, delta)
  }

  protected prepare() {
    this.basket.step(STEP)
    jolt.copy(this.basket.acceleration).multiplyScalar(-JOLT * STEP)
  }

  protected urge(body: BasketCan) {
    if (body.inside && this.basket.moving) body.velocity.add(jolt)
  }

  protected dampen(body: BasketCan) {
    // Rolling resistance on the floor, and stronger still near the edge of the picture.
    const { x, y, z } = body.position
    const pace = Math.hypot(body.velocity.x, body.velocity.z)
    if (!body.inside && pace > MAX_ROLL) {
      body.velocity.x *= MAX_ROLL / pace
      body.velocity.z *= MAX_ROLL / pace
    }
    const drag = !body.inside && y < CAN.half ? 3.2 : 0.35
    if (!body.inside) {
      // Cans heading out of the picture run into ever thicker air; the way back is free.
      const strayX = Math.max(0, Math.abs(x) - REACH[0])
      const strayZ = Math.max(0, Math.abs(z) - REACH[1])
      if (x * body.velocity.x > 0) body.velocity.x *= Math.max(0.5, 1 - strayX * 2)
      if (z * body.velocity.z > 0) body.velocity.z *= Math.max(0.5, 1 - strayZ * 2)
    }
    body.velocity.multiplyScalar(1 - Math.min(0.5, drag * STEP))
    body.spin.multiplyScalar(1 - Math.min(0.5, (drag + 0.5) * STEP))
  }

  /** How far a point is behind a face of the basket, or below the ground. */
  protected depthAt(face: Face, side: number, world: Vector3) {
    if (face === 'ground') return -world.y
    const { x, y, z } = this.basket.toLocal(point.copy(world))
    if (face === 'floor') return FLOOR - y
    if (y > RIM_Y) return 0
    if (face === 'wallX') return (side * x - innerX(y)) / LEAN
    if (face === 'wallZ') return (side * z - innerZ(y)) / LEAN
    const behindX = innerX(y) + WALL - Math.abs(x)
    const behindZ = innerZ(y) + WALL - Math.abs(z)
    return behindX > 0 && behindZ > 0 ? Math.min(face === 'outerX' ? behindX : behindZ, 0.01) : 0
  }

  protected surfaceAt(face: Face, world: Vector3) {
    if (face === 'ground') wallSpeed.set(0, 0, 0)
    else this.basket.velocityAt(world, wallSpeed)
  }

  protected meet(body: BasketCan) {
    const { basket } = this
    basket.toLocal(local.copy(body.position))
    const above = local.y > RIM_Y
    if (above) body.inside = Math.abs(local.x) < RIM_AT[0] && Math.abs(local.z) < RIM_AT[1]
    const nearby = Math.hypot(local.x, local.z) < 0.4 && local.y < RIM_TOP + CAN.half + CAN.radius

    for (let end = -1; end <= 1; end += 2) {
      cap.copy(body.position).addScaledVector(body.axis, end * CAN.half)
      if (cap.y < CAN.radius + 0.002) {
        normal.set(0, 1, 0)
        this.pressFlat(body, cap, 'ground')
      }
      if (!nearby) continue
      const { x, y, z } = basket.toLocal(capLocal.copy(cap))
      if (y > RIM_TOP + CAN.radius) continue
      const inside = above ? Math.abs(x) < RIM_AT[0] && Math.abs(z) < RIM_AT[1] : body.inside
      if (inside) {
        if (y < FLOOR + CAN.radius + 0.002) {
          basket.turn(normal.set(0, 1, 0))
          this.pressFlat(body, cap, 'floor')
        }
        if (Math.abs(x) > 0.12) {
          basket.turn(normal.set(-Math.sign(x), SLOPE, 0).divideScalar(LEAN))
          this.pressFlat(body, cap, 'wallX', Math.sign(x))
        }
        if (Math.abs(z) > 0.05) {
          basket.turn(normal.set(0, SLOPE, -Math.sign(z)).divideScalar(LEAN))
          this.pressFlat(body, cap, 'wallZ', Math.sign(z))
        }
      } else {
        const gapX = Math.abs(x) - innerX(y) - WALL
        const gapZ = Math.abs(z) - innerZ(y) - WALL
        if (Math.max(gapX, gapZ) > CAN.radius) continue
        if (gapX > gapZ) basket.turn(normal.set(Math.sign(x), 0, 0))
        else basket.turn(normal.set(0, 0, Math.sign(z)))
        this.pressFlat(body, cap, gapX > gapZ ? 'outerX' : 'outerZ')
      }
    }
    if (!nearby) return
    localAxis.copy(body.axis)
    basket.unturn(localAxis)
    for (let index = 0; index < BARS.length; index++) {
      const bar = BARS[index]
      basket.toLocal(local.copy(body.position))
      a0.copy(local).addScaledVector(localAxis, -0.062)
      a1.copy(local).addScaledVector(localAxis, 0.062)
      closest(a0, a1, bar[0], bar[1])
      const reach = CAN.radius + bar[2]
      if (onA.distanceToSquared(onB) >= reach * reach) continue
      basket.toWorld(onA)
      basket.toWorld(onB)
      basket.velocityAt(onB, wallSpeed)
      this.touch(body, null, CAN.radius, bar[2])
    }
  }
}
