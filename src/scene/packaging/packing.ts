import { CubicBezierCurve3, MathUtils, Quaternion, Vector3 } from 'three'

/**
 * The whole packing sequence as a function of time: where every box and can is
 * at second t. Nothing accumulates, so it can pause, skip to the end or run
 * faster for big orders without drifting.
 */
export const PER_BOX = 5
/** Boxes shown at most; the order itself keeps the true count. */
const MAX_BOXES = 10
/** Finished boxes that stay in the picture, two stacks of three. The rest go ahead. */
const MAX_STACKED = 6
const BOX_HEIGHT = 0.087
/** Slot centers across the tray, and the molded seat a can rests on. */
export const SLOT_PITCH = 0.078
export const SEAT = 0.009
/** On its back: lid to the rear, label up and the right way round for the camera. */
export const LYING = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)

/** The clip is 3 s long; this plays it in about 2.2. */
const CLOSE_CLIP = 3
const CLOSE_SPEED = 1.36

interface Spot {
  x: number
  y: number
  z: number
  yaw: number
}

interface BoxPlan {
  cans: number[]
  arrive: number
  /** When each can takes off. */
  launches: number[]
  close: number
  closed: number
  from: Spot
  at: Spot
  /** Where it moves once closed, if it makes room for the next. */
  then: Spot | null
}

export interface Plan {
  boxes: BoxPlan[]
  /** Cans shown being packed. */
  cans: number
  pace: number
  end: number
}

const clamp01 = (value: number) => MathUtils.clamp(value, 0, 1)
const easeOut = (t: number) => 1 - (1 - t) ** 4
const easeInOut = (t: number) => (t < 0.5 ? 4 * t ** 3 : 1 - (2 - 2 * t) ** 3 / 2)

const SPOT_IN = 1
/** Seconds a can is in the air, at normal pace. */
export const FLIGHT = 1
const GAP = 0.36
const MOVE = 1
const DEPART = 1.7
const DEPART_GAP = 0.14

/** Deals the flavors out in turn, so boxes come out mixed. */
export function deal(counts: number[]) {
  const left = [...counts]
  const cans: number[] = []
  while (left.some((count) => count > 0)) {
    left.forEach((count, flavor) => {
      if (count === 0) return
      cans.push(flavor)
      left[flavor]--
    })
  }
  return cans
}

export function planPacking(counts: number[], narrow: boolean): Plan {
  const cans = deal(counts)
  const count = Math.ceil(cans.length / PER_BOX)
  const loads = Array.from({ length: count }, (_, index) => cans.slice(index * PER_BOX, (index + 1) * PER_BOX))
  // Always keep the last box, which may be part full.
  if (count > MAX_BOXES) loads.splice(MAX_BOXES - 1, count - MAX_BOXES)

  const pair = count === 2 && !narrow
  const pace = MathUtils.clamp(1 + (loads.length - 3) * 0.18, 1, 2.2)
  let ready = 0.35
  const boxes = loads.map((load, index): BoxPlan => {
    const last = index === loads.length - 1
    const at: Spot = pair
      ? { x: index === 0 ? -0.3 : 0.3, y: 0, z: 0.01, yaw: index === 0 ? 0.26 : -0.26 }
      : { x: 0, y: 0, z: 0.06, yaw: count === 1 ? 0.24 : 0.12 }
    const side = pair && index === 0 ? -1 : 1
    const arrive = pair ? 0.35 + index * 0.18 : ready
    const first = Math.max(ready, arrive) + (SPOT_IN * (pair && index > 0 ? 0 : 0.85)) / pace
    const launches = load.map((_, can) => first + (can * GAP) / pace)
    const close = launches[launches.length - 1] + (FLIGHT + 0.12) / pace
    const closed = close + CLOSE_CLIP / CLOSE_SPEED / pace
    ready = closed + (pair ? 0 : 0.2) / pace

    let then: Spot | null = null
    if (!last && !pair) {
      const level = Math.floor(index / (narrow ? 1 : 2))
      const stack = narrow ? 0 : index % 2 ? 1 : -1
      then =
        level * (narrow ? 1 : 2) < (narrow ? 3 : MAX_STACKED)
          ? { x: stack * 0.4, y: level * BOX_HEIGHT, z: narrow ? -0.42 : -0.34, yaw: stack * -0.22 - 0.03 * (level % 2) }
          : { x: -2.6, y: 0.12, z: -0.5, yaw: 0.5 }
    }
    return { cans: load, arrive, launches, close, closed, from: { ...at, x: side * 2.2, yaw: at.yaw + side * 0.3 }, at, then }
  })
  return { boxes, cans: loads.reduce((sum, load) => sum + load.length, 0), pace, end: boxes[boxes.length - 1].closed + 0.15 }
}

/** Seconds the boxes take to leave once the order is placed. */
export const departureTime = ({ boxes }: Plan) => DEPART + boxes.length * DEPART_GAP

export function isPresent(box: BoxPlan, time: number) {
  return time >= box.arrive && !(box.then && box.then.x < -2 && time > box.closed + MOVE)
}

/** Box position into `position`; returns its yaw. `leaving` is seconds since the order was placed. */
export function placeBox(plan: Plan, index: number, time: number, leaving: number, position: Vector3) {
  const box = plan.boxes[index]
  const arrival = easeOut(clamp01(((time - box.arrive) * plan.pace) / SPOT_IN))
  position.set(MathUtils.lerp(box.from.x, box.at.x, arrival), box.at.y, box.at.z)
  let yaw = MathUtils.lerp(box.from.yaw, box.at.yaw, arrival)

  if (box.then) {
    const share = clamp01(((time - box.closed) * plan.pace) / MOVE)
    const moved = easeInOut(share)
    position.x = MathUtils.lerp(position.x, box.then.x, moved)
    position.z = MathUtils.lerp(position.z, box.then.z, moved)
    // Up and over the boxes already there.
    position.y = box.then.y * easeOut(clamp01(share * 1.5)) + Math.sin(share * Math.PI) * 0.07
    yaw = MathUtils.lerp(yaw, box.then.yaw, moved)
  }

  if (leaving > 0) {
    // Last in, first out: the front box goes first, then the stacks from the top.
    const share = clamp01((leaving - (plan.boxes.length - 1 - index) * DEPART_GAP) / DEPART)
    const away = share ** 2.6
    position.x += away * 3
    position.z += away * 0.9
    position.y += Math.sin(clamp01(share * 1.4) * (Math.PI / 2)) * 0.05
    yaw += easeInOut(share) * -0.35
  }
  return yaw
}

const UP = new Vector3(0, 1, 0)
const turn = new Quaternion()
const upright = new Quaternion()
const path = new CubicBezierCurve3()

/**
 * One can's flight into its slot. Returns 0..1 while it flies, 1 once it lies
 * in the box, and -1 before it appears.
 */
export function placeCan(plan: Plan, boxIndex: number, slot: number, time: number, radius: number, box: { position: Vector3; yaw: number }, position: Vector3, rotation: Quaternion) {
  const share = ((time - plan.boxes[boxIndex].launches[slot]) * plan.pace) / FLIGHT
  if (share <= 0) return -1
  turn.setFromAxisAngle(UP, box.yaw)
  position.set((slot - 2) * SLOT_PITCH, SEAT + radius, 0).applyQuaternion(turn).add(box.position)
  rotation.multiplyQuaternions(turn, LYING)
  if (share >= 1) return 1

  // Up from the front, on the box's own side, over the edge, then straight down into the cradle.
  const side = plan.boxes[boxIndex].at.x < 0 ? -1 : 1
  path.v3.copy(position)
  path.v2.copy(position).setY(position.y + 0.28)
  path.v0.set(box.position.x + side * 0.4, 0.3, box.position.z + 0.2)
  path.v1.set(box.position.x + side * 0.34, 0.5, box.position.z + 0.18)
  path.getPoint(easeInOut(share), position)
  upright.setFromAxisAngle(UP, box.yaw + side * (0.25 - (1 - share) * 1.6))
  rotation.slerp(upright, 1 - MathUtils.smootherstep(share, 0.3, 0.78))
  return share
}
