import type { SavedBox, SavedScene } from '../../store/orders'

/** Boxes kept in the room at most; the order itself keeps the true count. */
export const MAX_BOXES = 9
export const SLOTS = 5

/** Room for an open lid and its wings, center to center. */
const PITCH_X = 0.54
const PITCH_Z = 0.43
/** Free floor around the boxes. */
const MARGIN_X = 0.42
/** Boxes one behind the other are for tall screens, where width is short. */
const MARGIN_X_TALL = 0.35
const MARGIN_BACK = 0.33
const MARGIN_FRONT = 0.38

/** How many boxes stand side by side: one after the other on tall screens. */
export function getColumns(boxes: number, tall: boolean) {
  if (tall) return boxes <= 3 ? 1 : 2
  return boxes === 4 ? 2 : Math.min(boxes, 3)
}

/** Neat resting places, rows from back to front, each row centered. */
export function getHomes(boxes: number, columns: number): [number, number][] {
  const rows = Math.ceil(boxes / columns)
  return Array.from({ length: boxes }, (_, index) => {
    const row = Math.floor(index / columns)
    const inRow = Math.min(columns, boxes - row * columns)
    return [((index % columns) - (inRow - 1) / 2) * PITCH_X, (row - (rows - 1) / 2) * PITCH_Z]
  })
}

export interface Bounds {
  x: number
  back: number
  front: number
}

/** The floor cans and boxes stay on, all of it in view. */
export function getBounds(boxes: number, columns: number): Bounds {
  const homes = getHomes(boxes, columns)
  const x = Math.max(...homes.map(([x]) => x))
  const z = Math.max(...homes.map(([, z]) => z))
  return { x: x + (columns === 1 && boxes > 1 ? MARGIN_X_TALL : MARGIN_X), back: -z - MARGIN_BACK, front: z + MARGIN_FRONT }
}

/** Yaw that brings a box back to straight. Boxes only read the right way round one way. */
const askew = (yaw: number) => Math.abs(Math.atan2(Math.sin(yaw), Math.cos(yaw)))

/** The nearest free home for every box, as indexes into `homes`: boxes may have swapped places. */
export function assignHomes(boxes: readonly { x: number; z: number }[], homes: readonly [number, number][]) {
  const result = boxes.map(() => -1)
  const free = new Set(homes.keys())
  for (let round = 0; round < boxes.length; round++) {
    let best = Infinity
    let pick = [0, 0]
    boxes.forEach((box, index) => {
      if (result[index] >= 0) return
      for (const home of free) {
        const distance = Math.hypot(box.x - homes[home][0], box.z - homes[home][1])
        if (distance < best) [best, pick] = [distance, [index, home]]
      }
    })
    result[pick[0]] = pick[1]
    free.delete(pick[1])
  }
  return result
}

/** Every box close enough to a place of its own in the row. */
export function isAligned(boxes: readonly { x: number; z: number; yaw: number }[], homes: readonly [number, number][]) {
  const at = assignHomes(boxes, homes)
  return boxes.every(
    ({ x, z, yaw }, index) => Math.hypot(x - homes[at[index]][0], z - homes[at[index]][1]) < 0.05 && askew(yaw) < 0.16,
  )
}

const toPlace = ({ position, rotationY }: SavedBox) => ({ x: position[0], z: position[1], yaw: rotationY })

/** A can outside its slot, an open box, or a box out of line. */
export const isMessy = ({ boxes, cans }: SavedScene, columns: number) =>
  boxes.some((box) => box.isOpen) ||
  cans.some((can) => can.location.type === 'loose') ||
  !isAligned(boxes.map(toPlace), getHomes(boxes.length, columns))
