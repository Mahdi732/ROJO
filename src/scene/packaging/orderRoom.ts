import { MathUtils, Quaternion, Vector3, type Ray } from 'three'
import { FLAVORS } from '../../config/flavors'
import type { Order, SavedScene } from '../../store/orders'
import { CAN, closest, onA, onB } from './canSolver'
import { LYING, SEAT, SLOT_PITCH } from './packing'
import { assignHomes, getBounds, getHomes, isAligned, SLOTS } from './roomLayout'
import { createBox, createCan, HULL, LID, RoomPhysics, type Box, type Can } from './roomPhysics'

const UP = new Vector3(0, 1, 0)
/** Height of a can in the hand: over the floor, over boxes, and over an open lid. */
const CARRY = 0.115
const CARRY_BOX = 0.175
const CARRY_LID = 0.34
/** Where the pointer meets the cans in a box. */
const SLOT_Y = SEAT + CAN.radius
const LID_SECONDS = { open: 1, close: 1.15 }
const NUDGE = 0.5

interface Flight {
  from: Vector3
  fromRotation: Quaternion
  /** Seconds: straight up first, then waiting above, then over and down into the slot. */
  rise: number
  wait: number
  fall: number
  time: number
}

interface RoomCan extends Can {
  state: 'slot' | 'loose' | 'held' | 'flight'
  /** The slot it is in or on its way to. */
  box: number
  slot: number
  flight: Flight | null
}

interface RoomBox extends Box {
  open: boolean
  /** 0 is shut, 1 is open. */
  travel: number
  /** Seconds left of the little bump when something keeps the lid from closing. */
  nudge: number
  slide: { x: number; z: number; yaw: number; home: readonly [number, number] } | null
}

type Drag =
  | { type: 'can'; can: RoomCan; velocity: Vector3; hover: { box: number; slot: number } | null }
  | { type: 'box'; box: RoomBox; grip: { x: number; z: number }; offset: { x: number; z: number } }

export type Pick = { type: 'can'; can: RoomCan } | { type: 'box'; box: RoomBox }

export interface RoomEvents {
  onMessy: (messy: boolean) => void
  /** Everything is back where it belongs. */
  onSpotless: () => void
  onSave: (scene: SavedScene) => void
}

const target = new Vector3()
const from = new Vector3()
const to = new Vector3()
const hit = new Vector3()
const lean = new Quaternion()
const facing = new Quaternion()
const tilt = new Vector3()
const localOrigin = new Vector3()
const localDirection = new Vector3()

const clamp01 = (value: number) => MathUtils.clamp(value, 0, 1)
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)
const round = (value: number, digits: number) => Number(value.toFixed(digits))
/** The same angle, within half a turn of straight. */
const unwind = (yaw: number) => Math.atan2(Math.sin(yaw), Math.cos(yaw))

/** Left untouched unless it was edited, so saving it again gives the same digits. */
function restoreRotation(quaternion: [number, number, number, number]) {
  const rotation = new Quaternion(...quaternion)
  return Math.abs(rotation.length() - 1) > 1e-4 ? rotation.normalize() : rotation
}

/** Share of the lid clip shown at `travel`, with a soft start and landing. */
export const easeLid = (travel: number) => MathUtils.lerp(travel, MathUtils.smoothstep(travel, 0, 1), 0.65)

/** Smallest push that moves box `b` clear of box `a`, or null when they do not overlap. */
function separate(a: Box, b: Box) {
  let least = Infinity
  let push = { x: 0, z: 0 }
  const dx = b.x - a.x
  const dz = b.z - a.z
  for (const yaw of [a.yaw, a.yaw + Math.PI / 2, b.yaw, b.yaw + Math.PI / 2]) {
    const x = Math.cos(yaw)
    const z = -Math.sin(yaw)
    const reach = ({ yaw }: Box) =>
      Math.abs(Math.cos(yaw) * x - Math.sin(yaw) * z) * HULL.x + Math.abs(Math.sin(yaw) * x + Math.cos(yaw) * z) * HULL.z
    const gap = dx * x + dz * z
    const overlap = reach(a) + reach(b) + 0.004 - Math.abs(gap)
    if (overlap <= 0) return null
    if (overlap < least) [least, push] = [overlap, { x: Math.sign(gap || 1) * x * overlap, z: Math.sign(gap || 1) * z * overlap }]
  }
  return push
}

/**
 * One order laid out on the floor: boxes that open, close and slide, and cans
 * that can be taken out, dropped and packed again. Knows nothing about React
 * or meshes; `advance` moves it on and the component draws what it finds.
 */
export class OrderRoom extends RoomPhysics {
  declare boxes: RoomBox[]
  readonly cans: RoomCan[]
  readonly columns: number
  /** Points at the floor under the pointer while something is dragged. */
  private readonly aim = { origin: new Vector3(0, 1, 1), direction: new Vector3(0, -1, 0) }
  private readonly homes: [number, number][]
  private readonly lidAngle: (share: number) => number
  private readonly pace: number
  private readonly events: RoomEvents
  private drag: Drag | null = null
  private cleaning: { time: number; settled: number } | null = null
  private messy = false
  /** Something was open or lying around since the room was last spotless. */
  private undone: boolean
  private dirty = false
  private wasBusy = false
  private quiet = false
  private readonly loose: Can[] = []
  private readonly seated: Can[] = []

  /** `lidAngle` gives the lid's angle at a share of its opening clip. */
  constructor({ scene, columns }: Order, lidAngle: (share: number) => number, still: boolean, events: RoomEvents) {
    super(getBounds(scene.boxes.length, columns))
    this.columns = columns
    this.lidAngle = lidAngle
    this.pace = still ? 3 : 1
    this.events = events
    this.homes = getHomes(scene.boxes.length, columns)
    this.boxes = scene.boxes.map(({ boxId, position, rotationY, isOpen }) => ({
      ...createBox(boxId, position[0], position[1], rotationY, isOpen ? lidAngle(1) : 0),
      open: isOpen,
      travel: isOpen ? 1 : 0,
      nudge: 0,
      slide: null,
    }))
    this.cans = scene.cans.map(({ canId, flavorId, location }) => {
      const flavor = FLAVORS.findIndex(({ id }) => id === flavorId)
      const loose = location.type === 'loose'
      const position = loose ? new Vector3(...location.position) : new Vector3()
      const rotation = loose ? restoreRotation(location.quaternion) : new Quaternion()
      return {
        ...createCan(canId, flavor, position, rotation),
        // Loose cans were at rest when saved, and stay exactly there.
        asleep: true,
        fixed: !loose,
        state: location.type,
        box: loose ? -1 : scene.boxes.findIndex(({ boxId }) => boxId === location.boxId),
        slot: loose ? -1 : location.slotIndex,
        flight: null,
      }
    })
    for (const can of this.cans) if (can.state === 'slot') this.seat(can)
    this.undone = this.isUntidy()
    this.messy = this.undone || !isAligned(this.boxes, this.homes)
    this.remember()
  }

  get isMessy() {
    return this.messy
  }

  get isCleaning() {
    return this.cleaning !== null
  }

  /** The empty cradle a held can would drop into. */
  get hover() {
    return this.drag?.type === 'can' ? this.drag.hover : null
  }

  get isDragging() {
    return this.drag !== null
  }

  /** Anything held, moving or still rolling. */
  get busy() {
    return (
      this.drag !== null ||
      this.cleaning !== null ||
      this.boxes.some(({ open, travel, nudge }) => travel !== (open ? 1 : 0) || nudge > 0) ||
      this.cans.some(({ state, asleep }) => state === 'flight' || (state === 'loose' && !asleep))
    )
  }

  // ---------- Pointer ----------

  /** What the pointer is on: the nearest can that is not shut away, or a box. */
  pick({ origin, direction }: Ray, reach = CAN.radius): Pick | null {
    let nearest = Infinity
    let found: Pick | null = null
    const consider = (distance: number, pick: Pick) => {
      if (distance < nearest) [nearest, found] = [distance, pick]
    }
    to.copy(origin).addScaledVector(direction, 8)
    for (const can of this.cans) {
      if (can.state === 'slot' ? this.boxes[can.box].travel < 0.5 : can.state !== 'loose') continue
      from.copy(can.position).addScaledVector(can.axis, -0.062)
      hit.copy(can.position).addScaledVector(can.axis, 0.062)
      closest(origin, to, from, hit)
      const miss = onA.distanceTo(onB)
      if (miss < reach) consider(onA.distanceTo(origin) - Math.sqrt(reach ** 2 - miss ** 2), { type: 'can', can })
    }
    for (const box of this.boxes) {
      const distance = this.meetRay(box, origin, direction)
      if (distance !== null) consider(distance, { type: 'box', box })
    }
    return found
  }

  /** Distance along a ray to a box or its open lid. */
  private meetRay(box: RoomBox, origin: Vector3, direction: Vector3) {
    localOrigin.copy(origin).sub(target.set(box.x, 0, box.z)).applyAxisAngle(UP, -box.yaw)
    localDirection.copy(direction).applyAxisAngle(UP, -box.yaw)
    const open = box.travel > 0.5
    let enter = -Infinity
    let leave = Infinity
    let throughTop = false
    const slab = (start: number, speed: number, low: number, high: number, top: boolean) => {
      const near = ((speed > 0 ? low : high) - start) / speed
      if (near > enter) [enter, throughTop] = [near, top]
      leave = Math.min(leave, ((speed > 0 ? high : low) - start) / speed)
    }
    slab(localOrigin.x, localDirection.x || 1e-9, -HULL.x, HULL.x, false)
    slab(localOrigin.z, localDirection.z || 1e-9, -HULL.z, HULL.z, false)
    slab(localOrigin.y, localDirection.y || 1e-9, 0, open ? HULL.rim : HULL.top, true)
    // Looking in from above, the cans come first and the tray behind them last.
    let distance = enter < leave && enter > 0 ? (open && throughTop ? leave : enter) : Infinity
    if (open) {
      const sin = Math.sin(box.lid)
      const cos = Math.cos(box.lid)
      const t = -(cos * (localOrigin.y - LID.y) - sin * (localOrigin.z - LID.z)) / (cos * localDirection.y - sin * localDirection.z)
      hit.copy(localOrigin).addScaledVector(localDirection, t)
      const along = sin * (hit.y - LID.y) + cos * (hit.z - LID.z)
      if (t > 0 && along > 0 && along < LID.length + 0.03 && Math.abs(hit.x) < HULL.x + 0.03) distance = Math.min(distance, t)
    }
    return distance === Infinity ? null : distance
  }

  point({ origin, direction }: Ray) {
    this.aim.origin.copy(origin)
    this.aim.direction.copy(direction)
  }

  /** Where the pointer meets a height, kept inside the picture. */
  private pointAt(height: number, result: Vector3) {
    const { origin, direction } = this.aim
    const distance = direction.y < -0.02 ? (height - origin.y) / direction.y : 6
    result.copy(origin).addScaledVector(direction, distance).setY(height)
    result.x = MathUtils.clamp(result.x, -this.bounds.x, this.bounds.x)
    result.z = MathUtils.clamp(result.z, this.bounds.back, this.bounds.front)
    return result
  }

  grab(pick: Pick) {
    if (this.cleaning) return
    this.dirty = true
    if (pick.type === 'box') {
      const { box } = pick
      this.pointAt(SLOT_Y, hit)
      const cos = Math.cos(box.yaw)
      const sin = Math.sin(box.yaw)
      const x = MathUtils.clamp(hit.x - box.x, -0.25, 0.25)
      const z = MathUtils.clamp(hit.z - box.z, -0.25, 0.25)
      // Held where it was touched, so pulling a corner swings the box around.
      const grip = {
        x: MathUtils.clamp(cos * x - sin * z, -HULL.x, HULL.x),
        z: MathUtils.clamp(sin * x + cos * z, -HULL.z, HULL.z),
      }
      this.drag = {
        type: 'box',
        box,
        grip,
        offset: { x: box.x + cos * grip.x + sin * grip.z - hit.x, z: box.z + cos * grip.z - sin * grip.x - hit.z },
      }
      return
    }
    const { can } = pick
    can.state = 'held'
    can.box = can.slot = -1
    can.fixed = false
    can.asleep = true
    this.drag = { type: 'can', can, velocity: new Vector3(), hover: null }
    this.rouseLoose()
  }

  release() {
    const { drag } = this
    this.drag = null
    if (drag?.type !== 'can') return
    const { can, hover, velocity } = drag
    if (hover) {
      this.launch(can, hover.box, hover.slot, 0, 0, 0.42)
      return
    }
    can.state = 'loose'
    this.rouse(can)
    can.velocity.copy(velocity).multiplyScalar(0.7).clampLength(0, 0.9)
    can.velocity.y = Math.min(0, can.velocity.y)
    can.spin.set(can.velocity.z, 0, -can.velocity.x).multiplyScalar(4)
  }

  /** Opens or closes a box; a can in the way only gets a gentle bump. */
  toggle(box: RoomBox) {
    if (this.cleaning || box.nudge > 0) return
    this.dirty = true
    if (!box.open) box.open = true
    else if (this.isBlocked(box)) box.nudge = NUDGE
    else box.open = false
  }

  private isBlocked(box: RoomBox) {
    const index = this.boxes.indexOf(box)
    return this.cans.some((can) => (can.state === 'flight' ? can.box === index : can.state === 'loose' && this.isInTheWay(can, box)))
  }

  // ---------- Auto Clean ----------

  clean() {
    if (this.cleaning) return
    this.release()
    this.dirty = true
    this.undone = true
    this.cleaning = { time: 0, settled: 0 }

    const stray = this.cans.filter(({ state }) => state === 'loose')
    const lift = stray.length > 0 ? 0.38 : 0
    const receiving = new Set<number>()
    const plan = stray.map((can) => {
      const slot = this.findNearestSlot(can.position)
      if (!slot) return null
      // Reserved right away, so the next can looks elsewhere.
      can.state = 'flight'
      can.box = slot.box
      can.slot = slot.slot
      receiving.add(slot.box)
      return can
    })
    const at = assignHomes(this.boxes, this.homes)
    let moved = false
    let opened = false
    this.boxes.forEach((box, index) => {
      const home = this.homes[at[index]]
      box.yaw = unwind(box.yaw)
      box.before.yaw = box.yaw
      if (Math.hypot(box.x - home[0], box.z - home[1]) > 1e-4 || Math.abs(box.yaw) > 1e-4) {
        box.slide = { x: box.x, z: box.z, yaw: box.yaw, home }
        moved = true
      }
      if (receiving.has(index) && !box.open) opened = true
    })
    // Cans go up first, then boxes line up and open beneath them, then the cans come down.
    const ready = Math.max(lift, moved ? lift + 0.75 : 0, opened ? lift + 0.8 : 0)
    this.cleaning.settled = moved ? lift + 0.8 : lift
    let order = 0
    for (const can of plan) if (can) this.launch(can, can.box, can.slot, lift, ready - lift + order++ * 0.07, 0.85)
  }

  private findNearestSlot({ x, z }: Vector3) {
    let best = Infinity
    let found: { box: number; slot: number } | null = null
    this.boxes.forEach((box, index) => {
      for (let slot = 0; slot < SLOTS; slot++) {
        if (this.isTaken(index, slot)) continue
        this.getSlot(box, slot, target)
        const distance = Math.hypot(target.x - x, target.z - z)
        if (distance < best) [best, found] = [distance, { box: index, slot }]
      }
    })
    return found as { box: number; slot: number } | null
  }

  private isTaken(box: number, slot: number) {
    return this.cans.some((can) => can.box === box && can.slot === slot)
  }

  private advanceCleaning(delta: number) {
    const { cleaning } = this
    if (!cleaning) return
    cleaning.time += delta
    const start = cleaning.settled - 0.8
    let shut = true
    this.boxes.forEach((box, index) => {
      const expecting = this.cans.some((can) => can.state === 'flight' && can.box === index)
      if (box.slide) {
        const { x, z, yaw, home } = box.slide
        const share = easeInOut(clamp01((cleaning.time - start) / 0.8))
        box.x = MathUtils.lerp(x, home[0], share)
        box.z = MathUtils.lerp(z, home[1], share)
        box.yaw = yaw * (1 - share)
        if (share === 1) box.slide = null
      }
      if (expecting) box.open ||= cleaning.time >= Math.max(0, start)
      else if (box.open && !box.slide && cleaning.time > cleaning.settled + index * 0.1) box.open = false
      if (box.open || box.travel > 0 || box.slide || expecting) shut = false
    })
    if (shut) this.cleaning = null
  }

  // ---------- Motion ----------

  private launch(can: RoomCan, box: number, slot: number, rise: number, wait: number, fall: number) {
    can.state = 'flight'
    can.box = box
    can.slot = slot
    can.asleep = true
    can.velocity.set(0, 0, 0)
    can.spin.set(0, 0, 0)
    can.flight = { from: can.position.clone(), fromRotation: can.rotation.clone(), rise, wait, fall, time: 0 }
  }

  private getSlot({ x, z, yaw }: Box, slot: number, result: Vector3) {
    const across = (slot - 2) * SLOT_PITCH
    return result.set(x + Math.cos(yaw) * across, SLOT_Y, z - Math.sin(yaw) * across)
  }

  private seat(can: RoomCan) {
    const box = this.boxes[can.box]
    this.getSlot(box, can.slot, can.position)
    can.rotation.setFromAxisAngle(UP, box.yaw).multiply(LYING)
    can.axis.copy(UP).applyQuaternion(can.rotation)
    can.velocity.set(0, 0, 0)
  }

  private fly(can: RoomCan, delta: number) {
    const { flight } = can
    if (!flight) return
    flight.time += delta
    const { from: start, fromRotation, rise, wait, fall, time } = flight
    const height = rise > 0 ? CARRY_LID + 0.03 : start.y
    const box = this.boxes[can.box]
    facing.setFromAxisAngle(UP, box.yaw).multiply(LYING)
    if (time < rise + wait) {
      const share = rise > 0 ? easeInOut(clamp01(time / rise)) : 1
      can.position.set(start.x, MathUtils.lerp(start.y, height, share), start.z)
      can.rotation.slerpQuaternions(fromRotation, facing, share * 0.4)
    } else {
      const share = clamp01((time - rise - wait) / fall)
      this.getSlot(box, can.slot, target)
      const over = easeInOut(clamp01(share * 1.4))
      const down = MathUtils.smoothstep(share, 0.3, 1)
      can.position.set(
        MathUtils.lerp(start.x, target.x, over),
        MathUtils.lerp(height, target.y, down),
        MathUtils.lerp(start.z, target.z, over),
      )
      can.rotation.slerpQuaternions(fromRotation, facing, rise > 0 ? 0.4 + 0.6 * over : over)
      if (share === 1) {
        can.state = 'slot'
        can.flight = null
        can.fixed = true
        this.seat(can)
      }
    }
    can.axis.copy(UP).applyQuaternion(can.rotation)
  }

  /** The empty slot of an open box at a point on the floor. */
  private findSlotAt({ x, z }: Vector3) {
    for (const [index, box] of this.boxes.entries()) {
      if (!box.open || box.travel < 0.6) continue
      const cos = Math.cos(box.yaw)
      const sin = Math.sin(box.yaw)
      const across = cos * (x - box.x) - sin * (z - box.z)
      const along = sin * (x - box.x) + cos * (z - box.z)
      if (Math.abs(across) > HULL.x || Math.abs(along) > HULL.z + 0.02) continue
      let best = SLOT_PITCH * 1.6
      let found = -1
      for (let slot = 0; slot < SLOTS; slot++) {
        const distance = Math.abs(across - (slot - 2) * SLOT_PITCH)
        if (distance < best && !this.isTaken(index, slot)) [best, found] = [distance, slot]
      }
      if (found >= 0) return { box: index, slot: found }
    }
    return null
  }

  /** How high to carry a can so it clears whatever is under it. */
  private getClearance(x: number, z: number, held: RoomCan) {
    let height = CARRY
    for (const box of this.boxes) {
      const cos = Math.cos(box.yaw)
      const sin = Math.sin(box.yaw)
      const across = Math.abs(cos * (x - box.x) - sin * (z - box.z))
      const along = sin * (x - box.x) + cos * (z - box.z)
      if (across > HULL.x + 0.09) continue
      if (box.travel > 0 && along < -0.03 && along > -0.27) height = CARRY_LID
      else if (Math.abs(along) < HULL.z + 0.09) height = Math.max(height, CARRY_BOX)
    }
    for (const can of this.loose) {
      if (can === held || Math.hypot(can.position.x - x, can.position.z - z) > 0.14) continue
      height = Math.max(height, can.position.y + 0.115)
    }
    return height
  }

  private carry(drag: Extract<Drag, { type: 'can' }>, delta: number) {
    const { can, velocity } = drag
    // Aiming at a cradle counts, and so does holding the can over one.
    drag.hover = this.findSlotAt(this.pointAt(SLOT_Y, hit)) ?? this.findSlotAt(this.pointAt(CARRY, hit))
    if (drag.hover) {
      const box = this.boxes[drag.hover.box]
      this.getSlot(box, drag.hover.slot, target).setY(CARRY_BOX - 0.015)
      facing.setFromAxisAngle(UP, box.yaw)
    } else {
      this.pointAt(CARRY, target)
      target.y = this.getClearance(target.x, target.z, can)
      facing.identity()
    }
    // Up faster than across, so it clears the edge of a box it is lifted from.
    const follow = 1 - Math.exp(-delta * 15)
    from.copy(can.position)
    const clear = clamp01(1 - (target.y - can.position.y) / 0.09)
    can.position.x += (target.x - can.position.x) * follow * (0.25 + 0.75 * clear)
    can.position.z += (target.z - can.position.z) * follow * (0.25 + 0.75 * clear)
    can.position.y += (target.y - can.position.y) * (1 - Math.exp(-delta * 20))
    velocity.lerp(from.subVectors(can.position, from).divideScalar(delta), 1 - Math.exp(-delta * 18))

    // Leans into the motion like something with a weight.
    tilt.set(velocity.z, 0, -velocity.x).multiplyScalar(0.3).clampLength(0, 0.42)
    const angle = tilt.length()
    lean.setFromAxisAngle(angle > 1e-4 ? tilt.divideScalar(angle) : UP, angle > 1e-4 ? angle : 0)
    can.rotation.slerp(lean.multiply(facing).multiply(LYING), 1 - Math.exp(-delta * 11))
    can.axis.copy(UP).applyQuaternion(can.rotation)
  }

  private slideBox({ box, grip, offset }: Extract<Drag, { type: 'box' }>, delta: number) {
    this.pointAt(SLOT_Y, hit)
    const armX = Math.cos(box.yaw) * grip.x + Math.sin(box.yaw) * grip.z
    const armZ = Math.cos(box.yaw) * grip.z - Math.sin(box.yaw) * grip.x
    let dx = hit.x + offset.x - (box.x + armX)
    let dz = hit.z + offset.z - (box.z + armZ)
    const follow = Math.min(1 - Math.exp(-delta * 14), (1.7 * delta) / Math.max(1e-6, Math.hypot(dx, dz)))
    dx *= follow
    dz *= follow
    // Friction holds the middle back, so a box pulled by its side turns into the pull.
    const turn = (dx * armZ - dz * armX) / (armX ** 2 + armZ ** 2 + 0.03)
    box.yaw += turn
    box.x += dx - turn * armZ
    box.z += dz + turn * armX
    this.untangle(box)
  }

  private keepIn(box: RoomBox) {
    const { x, back, front } = this.bounds
    const cos = Math.abs(Math.cos(box.yaw))
    const sin = Math.abs(Math.sin(box.yaw))
    // Leaves a can's width at the edge, so none gets squeezed.
    const reachX = cos * HULL.x + sin * HULL.z + 0.04
    const reachZ = sin * HULL.x + cos * HULL.z + 0.04
    box.x = MathUtils.clamp(box.x, -x + reachX, x - reachX)
    box.z = MathUtils.clamp(box.z, back + reachZ, front - reachZ)
  }

  /** Boxes push each other along and never overlap. */
  private untangle(held: RoomBox) {
    this.keepIn(held)
    for (let round = 0; round < 6; round++) {
      let clear = true
      for (let i = 0; i < this.boxes.length; i++) {
        for (let j = i + 1; j < this.boxes.length; j++) {
          const a = this.boxes[i]
          const b = this.boxes[j]
          const push = separate(a, b)
          if (!push) continue
          clear = false
          // The held box gives way only when the other one cannot.
          const last = round > 3
          const share = a === held ? (last ? 0 : 1) : b === held ? (last ? 1 : 0) : 0.5
          b.x += push.x * share
          b.z += push.z * share
          a.x -= push.x * (1 - share)
          a.z -= push.z * (1 - share)
          this.keepIn(a)
          this.keepIn(b)
        }
      }
      if (clear) return
    }
  }

  private advanceLid(box: RoomBox, delta: number) {
    const goal = box.open ? 1 : 0
    if (box.travel !== goal) {
      // Something rolled in while it was closing.
      if (!box.open && !this.cleaning && this.isBlocked(box)) box.open = true
      const step = delta / (box.open ? LID_SECONDS.open : LID_SECONDS.close)
      box.travel = box.open ? Math.min(1, box.travel + step) : Math.max(0, box.travel - step)
    }
    box.nudge = Math.max(0, box.nudge - delta)
    box.lid = this.lidAngle(this.getLidShare(box))
  }

  /** How far the opening clip has played, bump included. */
  getLidShare({ travel, nudge }: RoomBox) {
    return easeLid(travel) - 0.14 * Math.sin((nudge / NUDGE) * Math.PI)
  }

  private rouseLoose() {
    for (const can of this.cans) if (can.state === 'loose') this.rouse(can)
  }

  private isUntidy() {
    return this.boxes.some(({ open }) => open) || this.cans.some(({ state }) => state !== 'slot')
  }

  advance(rawDelta: number) {
    const delta = rawDelta * this.pace
    if (rawDelta <= 0) return
    this.remember()
    this.advanceCleaning(delta)
    if (this.drag?.type === 'box') this.slideBox(this.drag, rawDelta)
    let stirring = false
    for (const box of this.boxes) {
      this.advanceLid(box, delta)
      const { before, x, z, yaw, lid } = box
      stirring ||= Math.abs(x - before.x) + Math.abs(z - before.z) + Math.abs(yaw - before.yaw) + Math.abs(lid - before.lid) > 1e-6
    }
    if (stirring) this.rouseLoose()

    this.loose.length = 0
    this.seated.length = 0
    for (const can of this.cans) {
      if (can.state === 'flight') this.fly(can, delta)
      if (can.state === 'slot') {
        const box = this.boxes[can.box]
        if (stirring) this.seat(can)
        can.velocity.set((box.x - box.before.x) / rawDelta, 0, (box.z - box.before.z) / rawDelta)
        if (box.travel > 0) this.seated.push(can)
      } else if (can.state === 'loose') this.loose.push(can)
    }
    if (this.drag?.type === 'can') this.carry(this.drag, rawDelta)
    this.tumble(rawDelta, this.loose, this.seated)

    const messy = this.cleaning !== null || this.isUntidy() || !isAligned(this.boxes, this.homes)
    if (messy !== this.messy) {
      this.messy = messy
      if (!this.quiet) this.events.onMessy(messy)
    }
    const { busy } = this
    if (this.wasBusy && !busy) this.comeToRest()
    this.wasBusy = this.busy
  }

  private comeToRest() {
    if (this.isUntidy()) this.undone = true
    else if (this.undone) {
      // The last can is back and the last lid is down: only the row may need straightening.
      if (!isAligned(this.boxes, this.homes)) return this.clean()
      this.undone = false
      if (!this.quiet) this.events.onSpotless()
    }
    this.save()
  }

  private save() {
    if (!this.dirty) return
    this.dirty = false
    this.events.onSave({
      boxes: this.boxes.map(({ id, x, z, yaw, open }) => ({
        boxId: id,
        position: [round(x, 5), round(z, 5)],
        rotationY: round(unwind(yaw), 5),
        isOpen: open,
      })),
      cans: this.cans.map(({ id, flavor, state, box, slot, position, rotation }) => ({
        canId: id,
        flavorId: FLAVORS[flavor].id,
        location:
          state === 'slot'
            ? { type: 'slot', boxId: this.boxes[box].id, slotIndex: slot }
            : {
                type: 'loose',
                position: [round(position.x, 5), round(position.y, 5), round(position.z, 5)],
                quaternion: [round(rotation.x, 6), round(rotation.y, 6), round(rotation.z, 6), round(rotation.w, 6)],
              },
      })),
    })
  }

  /** Lets go, runs ahead until everything lies still, and saves. For leaving in the middle of something; `quietly` when nobody is left to tell. */
  settle(quietly = false) {
    this.quiet = quietly
    this.release()
    for (let step = 0; step < 360 && this.busy; step++) this.advance(1 / 30)
    this.save()
    this.quiet = false
  }
}
