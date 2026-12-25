import { MathUtils, Vector3, type Quaternion } from 'three'
import { CAN, CanSolver, closest, createBody, normal, onA, onB, STEP, wallSpeed, type Body } from './canSolver'
import type { Bounds } from './roomLayout'

/** Hull of ROJO_Delivery_Box.glb, in metres: half extents outside and inside, rim, closed top, tray. */
export const HULL = { x: 0.208, z: 0.099, innerX: 0.198, innerZ: 0.088, rim: 0.084, top: 0.086, tray: 0.045 }
export const LID = { length: 0.198, y: 0.084, z: -0.099 }
/** Below this angle the lid counts as shut and the box as one solid block. */
const SHUT = 0.06
const EDGE = 0.005
const EDGE_X = HULL.x - EDGE
const EDGE_Z = HULL.z - EDGE
const EDGE_Y = HULL.rim - EDGE
const LID_EDGE = 0.003
/** Distance from a box's center beyond which a can cannot touch it. */
const NEARBY = 0.38
const MAX_ROLL = 1.1

interface Pose {
  x: number
  z: number
  yaw: number
  /** Lid angle: 0 is shut, about 1.94 fully open. */
  lid: number
}

export interface Box extends Pose {
  id: string
  /** Pose at the start of this frame. The solver moves boxes from there to where they are now. */
  before: Pose
  /** Pose and speed during the current substep. */
  now: Pose & { cos: number; sin: number }
  speed: Pose
}

export interface Can extends Body {
  id: string
  /** Index into FLAVORS. */
  flavor: number
  /** Where it last really was somewhere else, and for how long it has hardly left. */
  anchor: Vector3
  lingering: number
}

export const createCan = (id: string, flavor: number, position: Vector3, rotation: Quaternion): Can => ({
  ...createBody(position, rotation),
  id,
  flavor,
  anchor: position.clone(),
  lingering: 0,
})

export function createBox(id: string, x: number, z: number, yaw: number, lid: number): Box {
  const pose = { x, z, yaw, lid }
  return { id, ...pose, before: { ...pose }, now: { ...pose, cos: Math.cos(yaw), sin: Math.sin(yaw) }, speed: { x: 0, z: 0, yaw: 0, lid: 0 } }
}

type Face = 'ground' | 'top' | 'tray' | 'innerX' | 'innerZ' | 'outerX' | 'outerZ' | 'lid'

/** Rim, then upright corners, in the box's own frame. */
const BARS: readonly (readonly [Vector3, Vector3])[] = [
  ...[-1, 1].map((side) => [new Vector3(-EDGE_X, EDGE_Y, side * EDGE_Z), new Vector3(EDGE_X, EDGE_Y, side * EDGE_Z)] as const),
  ...[-1, 1].map((side) => [new Vector3(side * EDGE_X, EDGE_Y, -EDGE_Z), new Vector3(side * EDGE_X, EDGE_Y, EDGE_Z)] as const),
  ...[-1, 1].flatMap((x) =>
    [-1, 1].map((z) => [new Vector3(x * EDGE_X, 0, z * EDGE_Z), new Vector3(x * EDGE_X, EDGE_Y, z * EDGE_Z)] as const),
  ),
]

const cap = new Vector3()
const local = new Vector3()
const center = new Vector3()
const point = new Vector3()
const localAxis = new Vector3()
const a0 = new Vector3()
const a1 = new Vector3()
const b0 = new Vector3()
const b1 = new Vector3()

type Frame = Box['now']

function toLocal({ x, z, cos, sin }: Frame, vector: Vector3) {
  const dx = vector.x - x
  const dz = vector.z - z
  return vector.set(cos * dx - sin * dz, vector.y, sin * dx + cos * dz)
}

const turn = ({ cos, sin }: Frame, vector: Vector3) =>
  vector.set(cos * vector.x + sin * vector.z, vector.y, cos * vector.z - sin * vector.x)

const unturn = ({ cos, sin }: Frame, vector: Vector3) =>
  vector.set(cos * vector.x - sin * vector.z, vector.y, sin * vector.x + cos * vector.z)

function toWorld(frame: Frame, vector: Vector3) {
  turn(frame, vector)
  vector.x += frame.x
  vector.z += frame.z
  return vector
}

/** Loose cans on the floor among boxes that move, open and close. */
export abstract class RoomPhysics extends CanSolver<Can, Face> {
  boxes: Box[] = []
  protected readonly bounds: Bounds
  /** The box being tested; faces are relative to it. */
  private box: Box | null = null
  private share = 0
  private span = 1

  constructor(bounds: Bounds) {
    super()
    this.bounds = bounds
  }

  /** Call once per frame before the boxes are moved. */
  protected remember() {
    for (const { before, x, z, yaw, lid } of this.boxes) Object.assign(before, { x, z, yaw, lid })
  }

  /** Moves `cans` among the boxes. `fixed` ones are only bumped into. */
  protected tumble(delta: number, cans: Can[], fixed: Can[]) {
    this.active.length = 0
    let awake = false
    for (const can of cans) {
      this.active.push(can)
      awake ||= !can.asleep
    }
    if (awake) for (const can of fixed) this.active.push(can)
    this.share = 0
    this.span = Math.max(delta, STEP)
    for (const { before, speed, x, z, yaw, lid } of this.boxes) {
      speed.x = (x - before.x) / this.span
      speed.z = (z - before.z) / this.span
      speed.yaw = (yaw - before.yaw) / this.span
      speed.lid = (lid - before.lid) / this.span
    }
    this.simulate(delta, awake)
    for (const can of cans) {
      this.rest(can, delta)
      this.calmDown(can, delta)
    }
  }

  /** A can wedged between things can tremble forever without getting anywhere. */
  private calmDown(can: Can, delta: number) {
    can.lingering += delta
    if (can.asleep || can.position.distanceToSquared(can.anchor) > 0.006 ** 2) {
      can.anchor.copy(can.position)
      can.lingering = 0
    }
    if (can.lingering < 1.2) return
    can.lingering = 0
    can.asleep = true
    can.velocity.set(0, 0, 0)
    can.spin.set(0, 0, 0)
  }

  protected prepare() {
    this.share = Math.min(1, this.share + STEP / this.span)
    for (const { before, now, x, z, yaw, lid } of this.boxes) {
      now.x = MathUtils.lerp(before.x, x, this.share)
      now.z = MathUtils.lerp(before.z, z, this.share)
      now.yaw = MathUtils.lerp(before.yaw, yaw, this.share)
      now.lid = MathUtils.lerp(before.lid, lid, this.share)
      now.cos = Math.cos(now.yaw)
      now.sin = Math.sin(now.yaw)
    }
  }

  protected urge() {}

  protected depthAt(face: Face, side: number, world: Vector3) {
    if (face === 'ground') return -world.y
    if (!this.box) return 0
    const { now } = this.box
    const { x, y, z } = toLocal(now, point.copy(world))
    const beyondX = HULL.x - Math.abs(x)
    const beyondZ = HULL.z - Math.abs(z)
    switch (face) {
      case 'top':
        return beyondX > 0 && beyondZ > 0 ? Math.min(HULL.top - y, 0.01) : 0
      case 'tray':
        return Math.abs(x) < HULL.innerX && Math.abs(z) < HULL.innerZ ? HULL.tray - y : 0
      case 'innerX':
        return y < HULL.rim ? side * x - HULL.innerX : 0
      case 'innerZ':
        return y < HULL.rim ? side * z - HULL.innerZ : 0
      case 'lid': {
        const along = Math.sin(now.lid) * (y - LID.y) + Math.cos(now.lid) * (z - LID.z)
        const out = Math.cos(now.lid) * (y - LID.y) - Math.sin(now.lid) * (z - LID.z)
        return along > 0 && along < LID.length && beyondX > 0 ? -side * out : 0
      }
      default:
        return y < HULL.rim && beyondX > 0 && beyondZ > 0 ? Math.min(face === 'outerX' ? beyondX : beyondZ, 0.01) : 0
    }
  }

  protected surfaceAt(face: Face, world: Vector3) {
    wallSpeed.set(0, 0, 0)
    if (face === 'ground' || !this.box) return
    const { now, speed } = this.box
    if (face === 'lid') {
      const { y, z } = toLocal(now, point.copy(world))
      const along = Math.sin(now.lid) * (y - LID.y) + Math.cos(now.lid) * (z - LID.z)
      turn(now, wallSpeed.set(0, Math.cos(now.lid), -Math.sin(now.lid))).multiplyScalar(speed.lid * along)
    }
    this.addSpeed(world)
  }

  /** Adds the box's own sliding and turning at a point. */
  private addSpeed(world: Vector3) {
    if (!this.box) return
    const { now, speed } = this.box
    wallSpeed.x += speed.x + speed.yaw * (world.z - now.z)
    wallSpeed.z += speed.z - speed.yaw * (world.x - now.x)
  }

  protected meet(can: Can) {
    for (let end = -1; end <= 1; end += 2) {
      cap.copy(can.position).addScaledVector(can.axis, end * CAN.half)
      if (cap.y >= CAN.radius + 0.002) continue
      normal.set(0, 1, 0)
      this.pressFlat(can, cap, 'ground')
    }
    if (can.position.y > 0.42) return
    for (const box of this.boxes) {
      if (Math.hypot(can.position.x - box.now.x, can.position.z - box.now.z) > NEARBY) continue
      this.box = box
      this.meetBox(can, box.now)
    }
    this.box = null
  }

  private meetBox(can: Can, now: Frame) {
    const shut = now.lid < SHUT
    toLocal(now, center.copy(can.position))
    const within = Math.abs(center.x) < HULL.innerX && Math.abs(center.z) < HULL.innerZ

    for (let end = -1; end <= 1; end += 2) {
      cap.copy(can.position).addScaledVector(can.axis, end * CAN.half)
      const { x, y, z } = toLocal(now, local.copy(cap))
      if (!shut) this.meetLid(can, now, x, y, z)
      if (y > HULL.top + CAN.radius) continue
      const gapX = Math.abs(x) - HULL.x
      const gapZ = Math.abs(z) - HULL.z

      if (shut ? gapX < 0 && gapZ < 0 && HULL.top - y < Math.min(-gapX, -gapZ) : within) {
        normal.set(0, 1, 0)
        if (shut) this.pressFlat(can, cap, 'top')
        else if (y < HULL.tray + CAN.radius) this.pressFlat(can, cap, 'tray')
        if (shut || y > HULL.rim) continue
        if (Math.abs(x) > HULL.innerX - CAN.radius) {
          turn(now, normal.set(-Math.sign(x), 0, 0))
          this.pressFlat(can, cap, 'innerX', Math.sign(x))
        }
        if (Math.abs(z) > HULL.innerZ - CAN.radius) {
          turn(now, normal.set(0, 0, -Math.sign(z)))
          this.pressFlat(can, cap, 'innerZ', Math.sign(z))
        }
      } else if (Math.max(gapX, gapZ) < CAN.radius) {
        if (!shut && Math.abs(x) < HULL.innerX && Math.abs(z) < HULL.innerZ) {
          // Reaching in over the rim from outside.
          normal.set(0, 1, 0)
          this.pressFlat(can, cap, 'tray')
          continue
        }
        if (gapX > gapZ) turn(now, normal.set(Math.sign(x), 0, 0))
        else turn(now, normal.set(0, 0, Math.sign(z)))
        this.pressFlat(can, cap, gapX > gapZ ? 'outerX' : 'outerZ')
      }
    }

    unturn(now, localAxis.copy(can.axis))
    for (const [from, to] of BARS) this.meetBar(can, now, from, to, EDGE)
    if (shut) return
    // The free edges of the open lid.
    const y = LID.y + Math.sin(now.lid) * LID.length
    const z = LID.z + Math.cos(now.lid) * LID.length
    this.meetBar(can, now, b0.set(-HULL.x, y, z), b1.set(HULL.x, y, z), LID_EDGE)
    for (let side = -1; side <= 1; side += 2) {
      this.meetBar(can, now, b0.set(side * HULL.x, LID.y, LID.z), b1.set(side * HULL.x, y, z), LID_EDGE)
    }
  }

  private meetLid(can: Can, now: Frame, x: number, y: number, z: number) {
    const sin = Math.sin(now.lid)
    const cos = Math.cos(now.lid)
    const along = sin * (y - LID.y) + cos * (z - LID.z)
    const out = cos * (y - LID.y) - sin * (z - LID.z)
    if (along < 0 || along > LID.length || Math.abs(x) > HULL.x || Math.abs(out) > CAN.radius) return
    // Judged by the can's middle, so an end that pokes through is pushed back.
    const side = cos * (center.y - LID.y) - sin * (center.z - LID.z) < 0 ? -1 : 1
    turn(now, normal.set(0, side * cos, -side * sin))
    this.pressFlat(can, cap, 'lid', side)
  }

  private meetBar(can: Can, now: Frame, from: Vector3, to: Vector3, radius: number) {
    toLocal(now, local.copy(can.position))
    a0.copy(local).addScaledVector(localAxis, -0.062)
    a1.copy(local).addScaledVector(localAxis, 0.062)
    closest(a0, a1, from, to)
    if (onA.distanceToSquared(onB) >= (CAN.radius + radius) ** 2) return
    toWorld(now, onA)
    toWorld(now, onB)
    wallSpeed.set(0, 0, 0)
    this.addSpeed(onB)
    this.touch(can, null, CAN.radius, radius)
  }

  protected dampen({ position, velocity, spin }: Can) {
    const pace = Math.hypot(velocity.x, velocity.z)
    if (pace > MAX_ROLL) {
      velocity.x *= MAX_ROLL / pace
      velocity.z *= MAX_ROLL / pace
    }
    const drag = position.y < CAN.half ? 2.4 : 0.35
    velocity.multiplyScalar(1 - drag * STEP)
    spin.multiplyScalar(1 - (drag + 0.5) * STEP)
    // The edge of the picture: cans roll back in instead of out of sight.
    const { x, back, front } = this.bounds
    if (Math.abs(position.x) > x) {
      position.x = MathUtils.clamp(position.x, -x, x)
      if (position.x * velocity.x > 0) velocity.x *= -0.3
    }
    if (position.z < back || position.z > front) {
      if ((position.z < back) === velocity.z < 0) velocity.z *= -0.3
      position.z = MathUtils.clamp(position.z, back, front)
    }
  }

  /** A can lying in the way of a closing lid. */
  protected isInTheWay(can: Can, box: Box) {
    for (let part = -1; part <= 1; part++) {
      cap.copy(can.position).addScaledVector(can.axis, part * CAN.half)
      const { x, y, z } = toLocal({ ...box, cos: Math.cos(box.yaw), sin: Math.sin(box.yaw) }, cap)
      const inside = Math.abs(x) < HULL.x + 0.02 && z > -HULL.z && z < HULL.z + 0.02 && y > 0.02
      if (inside && y < HULL.top + CAN.half) return true
    }
    return false
  }
}
